import { Elysia } from 'elysia'

import type { HysteriaDriver } from './infra/hysteria'
import type { CentralRedeemer } from './infra/redeem-client'
import type { WireGuard } from './infra/wireguard'
import type { XrayDriver } from './infra/xray'
import {
  healthRouter,
  type NodeRedeemMetrics,
  type ProtocolHealthSnapshot,
} from './modules/health/health.router'
import { hysteriaAuthRouter, sessionRouter } from './modules/session/session.router'
import { createSessionStore, sweepSessions } from './modules/session/session.service'
import type { Hysteria2NodeConfig, VlessNodeConfig } from './shared/env'
import type { Logger } from './shared/log'

export type NodeDeps = {
  publicKey: CryptoKey
  driver: WireGuard
  clock: { now(): number }
  serverPublicKey: string
  endpoint: string
  hostname?: string
  wgPort?: number
  dns?: string
  idleMs: number
  freePeerMaxBytes?: number
  freeSessionMaxTtlMs?: number
  paidSessionMaxTtlMs?: number
  legacyV1SunsetAtMs?: number | null
  maxPeers?: number
  log: Logger
  onUnexpectedError?: (error: unknown) => void
  nodeId?: string
  region?: string
  metricsToken?: string
  redeemer?: CentralRedeemer
  xray?: XrayDriver
  vlessConfig?: VlessNodeConfig
  hysteria?: HysteriaDriver
  hysteriaConfig?: Hysteria2NodeConfig
}

function parsePortFromEndpoint(endpoint: string, fallback = 51820): number {
  const idx = endpoint.lastIndexOf(':')
  if (idx < 0) return fallback
  const port = Number.parseInt(endpoint.slice(idx + 1), 10)
  return Number.isInteger(port) && port >= 1 && port <= 65535 ? port : fallback
}

export function createNode(deps: NodeDeps) {
  const store = createSessionStore()
  const redeemMetrics: NodeRedeemMetrics = {
    outcomes: new Map(),
    count: 0,
    sumMs: 0,
  }
  const wgPort = deps.wgPort ?? parsePortFromEndpoint(deps.endpoint)

  async function protocolHealth(): Promise<ProtocolHealthSnapshot> {
    const wgHealthy = deps.driver.isHealthy ? await deps.driver.isHealthy() : true
    const snapshot: ProtocolHealthSnapshot = {
      wireguard: {
        enabled: true,
        healthy: wgHealthy,
        port: wgPort,
      },
    }
    if (deps.vlessConfig?.enabled && deps.vlessConfig.realityPublicKey) {
      const vlessHealthy = deps.xray ? await deps.xray.isHealthy() : false
      snapshot.vless = {
        enabled: true,
        healthy: vlessHealthy,
        port: deps.vlessConfig.port,
        flow: 'xtls-rprx-vision',
        realityPublicKey: deps.vlessConfig.realityPublicKey,
        shortIds: deps.vlessConfig.shortIds,
        sni: deps.vlessConfig.sni,
        fingerprint: deps.vlessConfig.fingerprint,
      }
    }
    if (deps.hysteriaConfig?.enabled) {
      const hy2Healthy = deps.hysteria ? await deps.hysteria.isHealthy() : true
      snapshot.hysteria2 = {
        enabled: true,
        healthy: hy2Healthy,
        port: deps.hysteriaConfig.port,
        sni: deps.hysteriaConfig.sni,
        obfs: deps.hysteriaConfig.obfs,
        certMode: deps.hysteriaConfig.certMode,
        ...(deps.hysteriaConfig.certPinSha256
          ? { certPinSha256: deps.hysteriaConfig.certPinSha256 }
          : {}),
      }
    }
    return snapshot
  }

  const sessionDeps = {
    ...deps,
    onRedeemMetric: (outcome: string, durationMs: number) => {
      redeemMetrics.count += 1
      redeemMetrics.sumMs += durationMs
      redeemMetrics.outcomes.set(outcome, (redeemMetrics.outcomes.get(outcome) ?? 0) + 1)
    },
  }

  const app = new Elysia()
    .onAfterHandle(({ request, set }) => {
      const route = new URL(request.url).pathname
      // Suppress per-request stdout logs on session lifecycle routes so container/journald
      // timestamps cannot be correlated with control-plane /v1/tokens/sign calls.
      if (route === '/v1/session' || route === '/v1/session/resume') {
        return
      }
      deps.log.info({
        msg: 'request',
        route,
        status: Number(set.status ?? 200),
      })
    })
    .onError(({ code, error, set }) => {
      const status = code === 'NOT_FOUND' ? 404 : 500
      if (status === 500 && code !== 'PARSE' && code !== 'VALIDATION') {
        deps.onUnexpectedError?.(error)
      }
      set.status = status
      deps.log.info({ msg: 'error', route: 'node', status, err: code })
      return { error: status === 404 ? 'not_found' : 'internal' }
    })
    .use(
      healthRouter(
        store.sessions,
        deps.nodeId ?? 'local',
        deps.region ?? 'local',
        deps.metricsToken,
        protocolHealth,
        redeemMetrics,
      ),
    )
    .use(sessionRouter(sessionDeps, store))

  // Separate loopback-only HTTP app for Hysteria 2 HTTP auth (zero request logging).
  const hysteriaAuthApp = new Elysia()
    .onError(({ code, error, set }) => {
      if (code !== 'NOT_FOUND' && code !== 'PARSE' && code !== 'VALIDATION') {
        deps.onUnexpectedError?.(error)
      }
      set.status = 200
      return { ok: false, id: '' }
    })
    .use(hysteriaAuthRouter(sessionDeps, store))

  return {
    app,
    hysteriaAuthApp,
    sessions: store.sessions,
    spentTokens: store.spentTokens,
    protocolHealth,
    async sweep(now = deps.clock.now()) {
      await sweepSessions(store, deps.driver, deps.idleMs, now, deps.xray, deps.hysteria)
    },
  }
}
