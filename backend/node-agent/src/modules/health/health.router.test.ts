import { describe, expect, test } from 'bun:test'

import type { PeerSession } from '../session/session.service'
import { healthRouter, type NodeRedeemMetrics, type ProtocolHealthSnapshot } from './health.router'

function fakeSession(overrides: Partial<PeerSession> = {}): PeerSession {
  return {
    sessionId: 's_1',
    sessionSecret: 'secret-1',
    tokenHash: 'hash-1',
    tier: 'paid',
    maxBytes: null,
    expiresAt: 2_000_000_000_000,
    tokenExpiresAt: 2_000_000_000_000,
    addedAt: 1_700_000_000_000,
    lastActivityAt: 1_700_000_000_000,
    hysteriaActive: false,
    wgBytes: 0,
    vlessBytes: 0,
    hysteriaBytes: 0,
    ...overrides,
  }
}

describe('healthRouter', () => {
  test('reports /healthz without probe and aggregates multi-protocol health', async () => {
    const simpleApp = healthRouter(new Map(), 'node-1', 'eu-central')
    const simpleRes = await simpleApp.handle(new Request('http://node.local/healthz'))
    expect(simpleRes.status).toBe(200)
    expect(await simpleRes.json()).toEqual({ ok: true })

    let snapshot: ProtocolHealthSnapshot = {
      wireguard: { enabled: true, healthy: false, port: 51820 },
      vless: {
        enabled: true,
        healthy: true,
        port: 443,
        flow: 'xtls-rprx-vision',
        realityPublicKey: 'pk',
        shortIds: ['a1'],
        sni: 'www.cloudflare.com',
        fingerprint: 'chrome',
      },
      hysteria2: {
        enabled: true,
        healthy: false,
        port: 443,
        sni: 'node.example',
        obfs: 'none',
        certMode: 'acme',
      },
    }

    const probedApp = healthRouter(new Map(), 'node-1', 'eu-central', undefined, async () => snapshot)
    const partialHealthy = await probedApp.handle(new Request('http://node.local/healthz'))
    expect(partialHealthy.status).toBe(200)
    expect(await partialHealthy.json()).toEqual({
      ok: true,
      protocols: {
        wireguard: false,
        vless: true,
        hysteria2: false,
      },
    })

    const vlessCfg = snapshot.vless
    if (!vlessCfg) throw new Error('expected vless snapshot')
    snapshot = {
      wireguard: { enabled: true, healthy: false, port: 51820 },
      vless: { ...vlessCfg, healthy: false },
    }
    const allDown = await probedApp.handle(new Request('http://node.local/healthz'))
    expect(await allDown.json()).toEqual({
      ok: false,
      protocols: {
        wireguard: false,
        vless: false,
      },
    })
  })

  test('enforces Bearer timing-safe auth on /metrics and formats Prometheus counters', async () => {
    const sessions = new Map<string, PeerSession>([
      ['s_wg', fakeSession({ sessionId: 's_wg', publicKey: 'wg-pk-1' })],
      [
        's_multi',
        fakeSession({
          sessionId: 's_multi',
          publicKey: 'wg-pk-2',
          vlessUuid: 'uuid-1',
          hysteriaActive: true,
        }),
      ],
    ])
    const redeemMetrics: NodeRedeemMetrics = {
      outcomes: new Map([
        ['admitted', 3],
        ['replayed', 1],
      ]),
      count: 4,
      sumMs: 12.5,
    }
    const app = healthRouter(
      sessions,
      'test-"1"\\a',
      'us-"central"',
      'super-secret-metrics-token-32-bytes',
      undefined,
      redeemMetrics,
    )

    // Missing / malformed / wrong-length / wrong-value tokens -> 401
    expect((await app.handle(new Request('http://node.local/metrics'))).status).toBe(401)
    expect(
      (
        await app.handle(
          new Request('http://node.local/metrics', {
            headers: { authorization: 'Basic abc' },
          }),
        )
      ).status,
    ).toBe(401)
    expect(
      (
        await app.handle(
          new Request('http://node.local/metrics', {
            headers: { authorization: 'Bearer short' },
          }),
        )
      ).status,
    ).toBe(401)
    expect(
      (
        await app.handle(
          new Request('http://node.local/metrics', {
            headers: { authorization: 'Bearer wrong-secret-metrics-token-32-byte' },
          }),
        )
      ).status,
    ).toBe(401)

    // Undefined metricsToken -> always 401
    const noTokenApp = healthRouter(sessions, 'n1', 'r1', undefined)
    expect(
      (
        await noTokenApp.handle(
          new Request('http://node.local/metrics', {
            headers: { authorization: 'Bearer anything' },
          }),
        )
      ).status,
    ).toBe(401)

    const ok = await app.handle(
      new Request('http://node.local/metrics', {
        headers: { authorization: 'Bearer super-secret-metrics-token-32-bytes' },
      }),
    )
    expect(ok.status).toBe(200)
    expect(ok.headers.get('content-type')).toBe('text/plain; version=0.0.4')
    const text = await ok.text()
    expect(text).toContain('wireguard_peers{node_id="test-\\"1\\"\\\\a",region="us-\\"central\\""} 2')
    expect(text).toContain('vless_users{node_id="test-\\"1\\"\\\\a",region="us-\\"central\\""} 1')
    expect(text).toContain(
      'hysteria2_sessions{node_id="test-\\"1\\"\\\\a",region="us-\\"central\\""} 1',
    )
    expect(text).toContain(
      'node_sessions_total{node_id="test-\\"1\\"\\\\a",region="us-\\"central\\""} 2',
    )
    expect(text).toContain(
      'node_central_redeem_outcomes_total{node_id="test-\\"1\\"\\\\a",outcome="admitted"} 3',
    )
    expect(text).toContain(
      'node_central_redeem_outcomes_total{node_id="test-\\"1\\"\\\\a",outcome="replayed"} 1',
    )
    expect(text).toContain('node_central_redeem_duration_ms_sum{node_id="test-\\"1\\"\\\\a"} 12.500')
    expect(text).toContain('node_central_redeem_duration_ms_count{node_id="test-\\"1\\"\\\\a"} 4')
  })

  test('/metrics omits central redeem metrics when count is 0', async () => {
    const app = healthRouter(new Map(), 'n1', 'r1', 'tok', undefined, {
      outcomes: new Map(),
      count: 0,
      sumMs: 0,
    })
    const res = await app.handle(
      new Request('http://node.local/metrics', { headers: { authorization: 'Bearer tok' } }),
    )
    const text = await res.text()
    expect(text).not.toContain('node_central_redeem_')
  })
})
