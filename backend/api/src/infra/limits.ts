export type Limits = {
  rewardSeconds: number
  paidTokenCapSeconds: number
  freeMonthlyQuotaBytes: number
}

export interface LimitSource {
  get(): Promise<Limits>
}

export class StaticLimits implements LimitSource {
  constructor(private readonly limits: Limits) {}

  async get(): Promise<Limits> {
    return this.limits
  }
}

export function parseRemoteConfig(body: unknown, fallback: Limits): Limits {
  const parameters = (
    body as {
      parameters?: Record<string, { defaultValue?: { value?: string } }>
    } | null
  )?.parameters
  return {
    rewardSeconds: positive(
      parameters?.reward_seconds?.defaultValue?.value,
      fallback.rewardSeconds,
    ),
    paidTokenCapSeconds: positive(
      parameters?.paid_token_cap_seconds?.defaultValue?.value,
      fallback.paidTokenCapSeconds,
    ),
    freeMonthlyQuotaBytes: positive(
      parameters?.free_monthly_quota_bytes?.defaultValue?.value,
      fallback.freeMonthlyQuotaBytes,
    ),
  }
}

function positive(value: string | undefined, fallback: number): number {
  if (!value) {
    return fallback
  }
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback
}

export class CachingLimits implements LimitSource {
  private cached: { at: number; limits: Limits } | null = null

  constructor(
    private readonly fallback: Limits,
    private readonly fetchLimits: () => Promise<Limits | null>,
    private readonly now: () => number,
  ) {}

  async get(): Promise<Limits> {
    if (this.cached && this.now() - this.cached.at < 300_000) {
      return this.cached.limits
    }
    try {
      const remote = await this.fetchLimits()
      const limits = remote ?? this.fallback
      this.cached = { at: this.now(), limits }
      return limits
    } catch {
      return this.fallback
    }
  }
}
