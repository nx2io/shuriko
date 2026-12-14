import { createHash, randomBytes } from 'node:crypto'

import type { WireGuard } from '../../infra/wireguard'
import {
  closeSessionSchema,
  hysteriaAuthSchema,
  resumeSessionSchema,
  sessionSchema,
} from './session.schema'
import {
  authenticateHysteria,
  closeSessionBySecret,
  type RedeemDeps,
  redeemSession,
  resumeSession,
  type SessionStore,
} from './session.service'

type Status = { status?: number | string }

const RATE_WINDOW_MS = 60_000
const RATE_MAX_REQUESTS = 30
const MAX_RATE_BUCKETS = 4096

export function sessionController(
  deps: RedeemDeps & { driver: WireGuard; idleMs: number },
  store: SessionStore,
) {
  // Ephemeral in-memory salt rotated per process boot; raw IPs are never stored or logged.
  const rateSalt = randomBytes(16).toString('hex')
  const rateBuckets = new Map<string, { count: number; resetAt: number }>()

  function isRateLimited(request?: Request): boolean {
    if (!request) return false
    const forwarded = request.headers.get('x-forwarded-for')
    const hops = forwarded
      ? forwarded
          .split(',')
          .map((part) => part.trim())
          .filter((part) => part.length > 0)
      : []
    const rawIp =
      (hops.length > 0 ? hops[hops.length - 1] : undefined) ||
      request.headers.get('x-real-ip')?.trim()
    if (!rawIp) {
      return false
    }
    const now = deps.clock.now()
    const key = createHash('sha256').update(`${rateSalt}:${rawIp}`).digest('hex').slice(0, 16)

    if (rateBuckets.size >= MAX_RATE_BUCKETS) {
      for (const [k, bucket] of rateBuckets) {
        if (bucket.resetAt <= now) {
          rateBuckets.delete(k)
        }
      }
    }
    const current = rateBuckets.get(key)
    if (!current || current.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS })
      return false
    }
    current.count += 1
    return current.count > RATE_MAX_REQUESTS
  }

  return {
    async open({ body, request, set }: { body: unknown; request?: Request; set: Status }) {
      if (isRateLimited(request)) {
        set.status = 429
        return { error: 'rate_limited' }
      }
      const parsed = sessionSchema.safeParse(body)
      if (!parsed.success) {
        set.status = 400
        return { error: 'invalid_request' }
      }
      const result = await redeemSession(deps, parsed.data, store, deps.driver)
      if (result.status !== 200) {
        set.status = result.status
      }
      return result.body
    },

    async resume({ body, request, set }: { body: unknown; request?: Request; set: Status }) {
      if (isRateLimited(request)) {
        set.status = 429
        return { error: 'rate_limited' }
      }
      const parsed = resumeSessionSchema.safeParse(body)
      if (!parsed.success) {
        set.status = 400
        return { error: 'invalid_request' }
      }
      const result = await resumeSession(deps, parsed.data, store, deps.driver, deps.idleMs)
      if (result.status !== 200) {
        set.status = result.status
      }
      return result.body
    },

    async close({ body, set }: { body: unknown; set: Status }) {
      const parsed = closeSessionSchema.safeParse(body)
      if (!parsed.success) {
        set.status = 400
        return { error: 'invalid_request' }
      }
      await closeSessionBySecret(
        parsed.data.sessionSecret,
        store,
        deps.driver,
        deps.xray,
        deps.hysteria,
        deps.clock.now(),
      )
      return { ok: true }
    },

    /**
     * Localhost-only Hysteria 2 HTTP auth callback (`POST /internal/hysteria/auth`).
     * Always returns HTTP 200 with `{ ok: boolean, id: string }` per Hysteria 2 HTTP auth spec.
     * Client IP (`addr`) is never logged or retained.
     */
    async hysteriaAuth({ body }: { body: unknown }) {
      const parsed = hysteriaAuthSchema.safeParse(body)
      if (!parsed.success) {
        return { ok: false, id: '' }
      }
      return authenticateHysteria(parsed.data.auth, store, deps, deps.driver, deps.idleMs)
    },
  }
}
