import { Elysia } from 'elysia'

import type { WireGuard } from './infra/wireguard'
import { healthRouter } from './modules/health/health.router'
import { sessionRouter } from './modules/session/session.router'
import { type PeerSession, sweepPeers } from './modules/session/session.service'
import type { Logger } from './shared/log'

export type NodeDeps = {
  publicKey: CryptoKey
  driver: WireGuard
  clock: { now(): number }
  serverPublicKey: string
  endpoint: string
  dns?: string
  idleMs: number
  freePeerMaxBytes?: number
  maxPeers?: number
  log: Logger
  nodeId?: string
  region?: string
  metricsToken?: string
}

export function createNode(deps: NodeDeps) {
  const sessions = new Map<string, PeerSession>()
  const byToken = new Map<string, string>()
  const used = new Set<string>()
  const spentTokens = new Map<string, number>()

  const app = new Elysia()
    .onAfterHandle(({ request, set }) => {
      const route = new URL(request.url).pathname
      // Suppress per-request stdout logs on /v1/session so container/journald
      // log timestamps cannot be correlated with control-plane /v1/tokens/sign calls.
      if (route === '/v1/session') {
        return
      }
      deps.log.info({
        msg: 'request',
        route,
        status: Number(set.status ?? 200),
      })
    })
    .onError(({ code, set }) => {
      const status = code === 'NOT_FOUND' ? 404 : 500
      set.status = status
      deps.log.info({ msg: 'error', route: 'node', status, err: code })
      return { error: status === 404 ? 'not_found' : 'internal' }
    })
    .use(healthRouter(sessions, deps.nodeId ?? 'local', deps.region ?? 'local', deps.metricsToken))
    .use(sessionRouter(deps, sessions, byToken, used, spentTokens))

  return {
    app,
    sessions,
    spentTokens,
    async sweep(now = deps.clock.now()) {
      await sweepPeers(
        sessions,
        byToken,
        used,
        deps.driver,
        deps.idleMs,
        now,
        deps.freePeerMaxBytes,
        spentTokens,
      )
    },
  }
}
