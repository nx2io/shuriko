import { Elysia } from 'elysia'

import type { WireGuard } from '../../infra/wireguard'
import { sessionController } from './session.controller'
import type { RedeemDeps, SessionStore } from './session.service'

export function sessionRouter(
  deps: RedeemDeps & { driver: WireGuard; idleMs: number },
  store: SessionStore,
) {
  const session = sessionController(deps, store)
  return new Elysia()
    .post('/v1/session', (context) => session.open(context))
    .post('/v1/session/resume', (context) => session.resume(context))
    .delete('/v1/session', (context) => session.close(context))
}

/**
 * Dedicated localhost-only Elysia router for Hysteria 2 HTTP auth (`127.0.0.1:3003`).
 * Mounted on a separate loopback-only listener so Caddy's public `:3001 -> 127.0.0.1:3002`
 * reverse proxy can never expose `/internal/hysteria/auth` to external callers.
 */
export function hysteriaAuthRouter(
  deps: RedeemDeps & { driver: WireGuard; idleMs: number },
  store: SessionStore,
) {
  const session = sessionController(deps, store)
  return new Elysia().post('/internal/hysteria/auth', (context) => session.hysteriaAuth(context))
}
