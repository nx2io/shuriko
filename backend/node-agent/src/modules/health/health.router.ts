import { timingSafeEqual } from 'node:crypto'

import { Elysia } from 'elysia'

import type { PeerSession } from '../session/session.service'

export type ProtocolHealthSnapshot = {
  wireguard: { enabled: boolean; healthy: boolean; port: number }
  vless?: {
    enabled: boolean
    healthy: boolean
    port: number
    flow: 'xtls-rprx-vision'
    realityPublicKey: string
    shortIds: string[]
    sni: string
    fingerprint: 'chrome' | 'firefox' | 'safari' | 'ios' | 'android' | 'random'
  }
  hysteria2?: {
    enabled: boolean
    healthy: boolean
    port: number
    sni: string
    obfs: 'none' | 'salamander'
    certMode: 'acme' | 'self-signed'
    certPinSha256?: string
  }
}

export type NodeRedeemMetrics = {
  outcomes: Map<string, number>
  count: number
  sumMs: number
}

export function healthRouter(
  sessions: Map<string, PeerSession>,
  nodeId: string,
  region: string,
  metricsToken?: string,
  protocolProbe?: () => Promise<ProtocolHealthSnapshot>,
  redeemMetrics?: NodeRedeemMetrics,
) {
  const id = label(nodeId)
  const place = label(region)
  return new Elysia()
    .get('/healthz', async () => {
      if (!protocolProbe) {
        return { ok: true }
      }
      const protocols = await protocolProbe()
      const anyHealthy =
        (protocols.wireguard.enabled && protocols.wireguard.healthy) ||
        Boolean(protocols.vless?.enabled && protocols.vless.healthy) ||
        Boolean(protocols.hysteria2?.enabled && protocols.hysteria2.healthy)
      return {
        ok: anyHealthy,
        protocols: {
          wireguard: protocols.wireguard.healthy,
          ...(protocols.vless ? { vless: protocols.vless.healthy } : {}),
          ...(protocols.hysteria2 ? { hysteria2: protocols.hysteria2.healthy } : {}),
        },
      }
    })
    .get('/metrics', ({ request, set }) => {
      if (!isAuthorized(request.headers.get('authorization'), metricsToken)) {
        set.status = 401
        return { error: 'unauthorized' }
      }
      let wgCount = 0
      let vlessCount = 0
      let hy2Count = 0
      for (const session of sessions.values()) {
        if (session.publicKey) wgCount += 1
        if (session.vlessUuid) vlessCount += 1
        if (session.hysteriaActive) hy2Count += 1
      }
      let body =
        `# HELP wireguard_peers Active WireGuard peers in memory\n# TYPE wireguard_peers gauge\n` +
        `wireguard_peers{node_id="${id}",region="${place}"} ${wgCount}\n` +
        `# HELP vless_users Active VLESS+REALITY users in memory\n# TYPE vless_users gauge\n` +
        `vless_users{node_id="${id}",region="${place}"} ${vlessCount}\n` +
        `# HELP hysteria2_sessions Active Hysteria 2 sessions in memory\n# TYPE hysteria2_sessions gauge\n` +
        `hysteria2_sessions{node_id="${id}",region="${place}"} ${hy2Count}\n` +
        `# HELP node_sessions_total Total active multi-protocol sessions in memory\n# TYPE node_sessions_total gauge\n` +
        `node_sessions_total{node_id="${id}",region="${place}"} ${sessions.size}\n`

      if (redeemMetrics && redeemMetrics.count > 0) {
        body +=
          '# HELP node_central_redeem_outcomes_total Central token redemption outcomes\n# TYPE node_central_redeem_outcomes_total counter\n'
        for (const [outcome, value] of redeemMetrics.outcomes) {
          body += `node_central_redeem_outcomes_total{node_id="${id}",outcome="${label(outcome)}"} ${value}\n`
        }
        body +=
          `# HELP node_central_redeem_duration_ms_sum Total central redemption latency in ms\n# TYPE node_central_redeem_duration_ms_sum counter\n` +
          `node_central_redeem_duration_ms_sum{node_id="${id}"} ${redeemMetrics.sumMs.toFixed(3)}\n` +
          `# HELP node_central_redeem_duration_ms_count Total central redemptions observed\n# TYPE node_central_redeem_duration_ms_count counter\n` +
          `node_central_redeem_duration_ms_count{node_id="${id}"} ${redeemMetrics.count}\n`
      }
      return new Response(body, {
        headers: { 'content-type': 'text/plain; version=0.0.4' },
      })
    })
}

function isAuthorized(authHeader: string | null, expected?: string): boolean {
  if (!expected || !authHeader?.startsWith('Bearer ')) {
    return false
  }
  const supplied = authHeader.slice('Bearer '.length).trim()
  const a = Buffer.from(supplied)
  const b = Buffer.from(expected)
  if (a.length !== b.length) {
    timingSafeEqual(a, a)
    return false
  }
  return timingSafeEqual(a, b)
}

function label(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')
}
