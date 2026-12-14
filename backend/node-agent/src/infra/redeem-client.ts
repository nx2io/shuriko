export type CentralRedeemInput = {
  tokenHash: string
  exp: number
  tokenVersion: 1 | 2
  redemptionId: string
}

export type CentralRedeemResult =
  | { outcome: 'admitted'; idempotentRetry: boolean; durationMs: number }
  | { outcome: 'replayed'; durationMs: number }
  | { outcome: 'expired'; durationMs: number }
  | { outcome: 'sunset'; durationMs: number }
  | { outcome: 'unavailable'; durationMs: number }

export interface CentralRedeemer {
  redeem(input: CentralRedeemInput): Promise<CentralRedeemResult>
}

/**
 * In-memory central redeemer for tests simulating the control-plane `/v1/internal/tokens/redeem`
 * endpoint (including 15-second idempotent retry and fail-closed outage toggles).
 */
export class MemoryCentralRedeemer implements CentralRedeemer {
  readonly spent = new Map<string, { redemptionId: string; retryUntilMs: number; expMs: number }>()
  unavailable = false
  sunsetV1AtMs: number | null = null

  constructor(private readonly clock: { now(): number } = { now: () => Date.now() }) {}

  async redeem(input: CentralRedeemInput): Promise<CentralRedeemResult> {
    const t0 = performance.now()
    const now = this.clock.now()
    if (this.unavailable) {
      return { outcome: 'unavailable', durationMs: performance.now() - t0 }
    }
    if (input.tokenVersion === 1 && this.sunsetV1AtMs !== null && now >= this.sunsetV1AtMs) {
      return { outcome: 'sunset', durationMs: performance.now() - t0 }
    }
    if (input.exp * 1000 <= now) {
      return { outcome: 'expired', durationMs: performance.now() - t0 }
    }
    const existing = this.spent.get(input.tokenHash)
    if (existing && existing.expMs > now) {
      if (existing.redemptionId === input.redemptionId && now <= existing.retryUntilMs) {
        return { outcome: 'admitted', idempotentRetry: true, durationMs: performance.now() - t0 }
      }
      return { outcome: 'replayed', durationMs: performance.now() - t0 }
    }
    this.spent.set(input.tokenHash, {
      redemptionId: input.redemptionId,
      retryUntilMs: now + 15_000,
      expMs: input.exp * 1000,
    })
    return { outcome: 'admitted', idempotentRetry: false, durationMs: performance.now() - t0 }
  }
}

/**
 * Fail-closed HTTP client for the control plane's atomic `POST /v1/internal/tokens/redeem`
 * endpoint. Transmits ONLY `(tokenHash, exp, tokenVersion, redemptionId)` — zero user data,
 * client IPs, or preimages. Retries once on transient transport/5xx failure with the exact same
 * `redemptionId` so dropped HTTP 200 responses recover safely without permitting replay.
 */
export class HttpCentralRedeemer implements CentralRedeemer {
  private readonly endpointUrl: string
  private readonly nodeSecret: string
  private readonly timeoutMs: number
  private readonly retryDelayMs: number
  private readonly fetchImpl: typeof fetch

  constructor(options: {
    apiBase: string
    nodeSecret: string
    timeoutMs?: number
    retryDelayMs?: number
    fetchImpl?: typeof fetch
  }) {
    this.endpointUrl = `${options.apiBase.replace(/\/+$/, '')}/v1/internal/tokens/redeem`
    this.nodeSecret = options.nodeSecret
    this.timeoutMs = options.timeoutMs ?? 4_000
    this.retryDelayMs = options.retryDelayMs ?? 150
    this.fetchImpl = options.fetchImpl ?? fetch
  }

  async redeem(input: CentralRedeemInput): Promise<CentralRedeemResult> {
    const t0 = performance.now()
    const body = JSON.stringify({
      tokenHash: input.tokenHash,
      exp: input.exp,
      tokenVersion: input.tokenVersion,
      redemptionId: input.redemptionId,
    })

    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await this.fetchImpl(this.endpointUrl, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${this.nodeSecret}`,
            'content-type': 'application/json',
          },
          body,
          signal: AbortSignal.timeout(this.timeoutMs),
        })
        const durationMs = performance.now() - t0
        if (res.status === 200) {
          const parsed = (await res.json().catch(() => ({}))) as { idempotentRetry?: boolean }
          return {
            outcome: 'admitted',
            idempotentRetry: parsed.idempotentRetry === true,
            durationMs,
          }
        }
        if (res.status === 409) {
          return { outcome: 'replayed', durationMs }
        }
        if (res.status === 403) {
          const parsed = (await res.json().catch(() => ({}))) as { error?: string }
          if (parsed.error === 'legacy_token_sunset') {
            return { outcome: 'sunset', durationMs }
          }
          return { outcome: 'expired', durationMs }
        }
        // Transient 5xx -> retry once with the SAME redemptionId
        if (res.status >= 500 && attempt === 1) {
          await new Promise((resolve) => setTimeout(resolve, this.retryDelayMs))
          continue
        }
        return { outcome: 'unavailable', durationMs }
      } catch {
        if (attempt === 1) {
          await new Promise((resolve) => setTimeout(resolve, this.retryDelayMs))
          continue
        }
        return { outcome: 'unavailable', durationMs: performance.now() - t0 }
      }
    }
    return { outcome: 'unavailable', durationMs: performance.now() - t0 }
  }
}
