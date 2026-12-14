export type HysteriaUserTraffic = {
  rx: number
  tx: number
}

export interface HysteriaDriver {
  queryTraffic(): Promise<Map<string, HysteriaUserTraffic>>
  kickUsers(ids: string[]): Promise<void>
  isHealthy(): Promise<boolean>
}

/**
 * In-memory Hysteria 2 driver for unit/integration tests and WireGuard-only dev nodes.
 */
export class MemoryHysteriaDriver implements HysteriaDriver {
  readonly traffic = new Map<string, HysteriaUserTraffic>()
  readonly kicked: string[] = []
  healthy = true

  async queryTraffic(): Promise<Map<string, HysteriaUserTraffic>> {
    if (!this.healthy) {
      throw new Error('hysteria_unavailable')
    }
    const copy = new Map<string, HysteriaUserTraffic>()
    for (const [id, stat] of this.traffic) {
      copy.set(id, { ...stat })
    }
    return copy
  }

  async kickUsers(ids: string[]): Promise<void> {
    for (const id of ids) {
      this.kicked.push(id)
      this.traffic.delete(id)
    }
  }

  async isHealthy(): Promise<boolean> {
    return this.healthy
  }

  setTraffic(id: string, rx: number, tx: number) {
    this.traffic.set(id, { rx, tx })
  }
}

function assertLoopbackStatsUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl.trim())
  const host = parsed.hostname.replace(/^\[|\]$/g, '')
  if (parsed.protocol !== 'http:') {
    throw new Error('Hysteria trafficStats URL must use loopback http://')
  }
  if (host !== '127.0.0.1' && host !== '::1' && host !== 'localhost') {
    throw new Error('Hysteria trafficStats endpoint must be loopback-only')
  }
  return parsed.origin
}

/**
 * Loopback-only HTTP client for Hysteria 2's Traffic Stats API (`GET /traffic`, `POST /kick`,
 * `GET /online`) used to enforce per-session free-tier byte caps and immediately disconnect
 * expired/revoked sessions without restarting the Hysteria 2 server.
 */
export class HysteriaHttpDriver implements HysteriaDriver {
  private readonly origin: string
  private readonly secret: string
  private readonly timeoutMs: number

  constructor(options: { statsUrl: string; secret: string; timeoutMs?: number }) {
    this.origin = assertLoopbackStatsUrl(options.statsUrl)
    this.secret = options.secret
    this.timeoutMs = options.timeoutMs ?? 4_000
  }

  private headers(): Record<string, string> {
    return this.secret ? { authorization: this.secret } : {}
  }

  async queryTraffic(): Promise<Map<string, HysteriaUserTraffic>> {
    const res = await fetch(`${this.origin}/traffic`, {
      method: 'GET',
      headers: this.headers(),
      signal: AbortSignal.timeout(this.timeoutMs),
    })
    if (!res.ok) {
      throw new Error(`hysteria traffic stats failed (${res.status})`)
    }
    const raw = (await res.json()) as Record<string, { rx?: number; tx?: number }>
    const map = new Map<string, HysteriaUserTraffic>()
    for (const [id, entry] of Object.entries(raw ?? {})) {
      const rx = Number(entry?.rx ?? 0)
      const tx = Number(entry?.tx ?? 0)
      map.set(id, {
        rx: Number.isFinite(rx) && rx >= 0 ? rx : 0,
        tx: Number.isFinite(tx) && tx >= 0 ? tx : 0,
      })
    }
    return map
  }

  async kickUsers(ids: string[]): Promise<void> {
    if (ids.length === 0) {
      return
    }
    const res = await fetch(`${this.origin}/kick`, {
      method: 'POST',
      headers: {
        ...this.headers(),
        'content-type': 'application/json',
      },
      body: JSON.stringify(ids),
      signal: AbortSignal.timeout(this.timeoutMs),
    })
    if (!res.ok) {
      throw new Error(`hysteria kick failed (${res.status})`)
    }
  }

  async isHealthy(): Promise<boolean> {
    try {
      const res = await fetch(`${this.origin}/online`, {
        method: 'GET',
        headers: this.headers(),
        signal: AbortSignal.timeout(this.timeoutMs),
      })
      return res.ok
    } catch {
      return false
    }
  }
}
