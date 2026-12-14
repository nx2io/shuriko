import { describe, expect, test } from 'bun:test'

import { generateWireGuardKeyPair } from '../../infra/wireguard'
import { DEFAULT_PEER_IDLE_MS } from '../../shared/env'
import {
  clockAt,
  createTestNode,
  FakeCentralRedeemer,
  FakeXrayDriver,
  issuedToken,
  jsonRequest,
  testVlessConfig,
  tokenBody,
} from '../../testing'

describe('session.service token replay, tombstones, central redemption, and v1 sunset', () => {
  test('retains spent tokenHash tombstones after idle eviction and prunes them after expiresAt', async () => {
    const now = Date.parse('2026-10-16T00:00:00Z')
    const clock = clockAt(now)
    const exp = Math.floor(now / 1000) + 3600
    const token = await issuedToken(exp, 'paid')
    const keys = await generateWireGuardKeyPair()
    const otherKeys = await generateWireGuardKeyPair()

    const { node, driver } = await createTestNode({
      clock,
      idleMs: 180_000,
    })

    const body = tokenBody(token, { wgPublicKey: keys.publicKey })
    const ok = await node.app.handle(jsonRequest('/v1/session', body))
    expect(ok.status).toBe(200)
    expect(node.spentTokens.size).toBe(1)

    // Evict peer for being idle well before token expiresAt
    clock.set(now + 200_000)
    await node.sweep()
    expect(driver.installed.size).toBe(0)
    expect(node.sessions.size).toBe(0)
    expect(node.spentTokens.size).toBe(1)

    // Re-redeeming evicted token fails with 409 token_in_use
    expect((await node.app.handle(jsonRequest('/v1/session', body))).status).toBe(409)
    expect(
      (await node.app.handle(jsonRequest('/v1/session', { ...body, wgPublicKey: otherKeys.publicKey })))
        .status,
    ).toBe(409)

    // Once token expiresAt passes, sweep prunes the tombstone from memory
    clock.set(exp * 1000 + 1000)
    await node.sweep()
    expect(node.spentTokens.size).toBe(0)

    const expired = await node.app.handle(jsonRequest('/v1/session', body))
    expect(expired.status).toBe(403)
    expect(await expired.json()).toEqual({ error: 'token_expired' })
  }, 20_000)

  test('blocks cross-node and cross-protocol replay and fails closed on central outage', async () => {
    const now = Date.parse('2026-10-16T00:00:00Z')
    const clock = clockAt(now)
    const exp = Math.floor(now / 1000) + 3600
    const token = await issuedToken(exp, 'free_16m', 2)
    const token2 = await issuedToken(exp, 'free_16m', 2)
    const sharedRedeemer = new FakeCentralRedeemer(clock)
    const vlessCfg = testVlessConfig()

    const { node: nodeA } = await createTestNode({
      clock,
      xray: new FakeXrayDriver(),
      vlessConfig: vlessCfg,
      redeemer: sharedRedeemer,
      serverPublicKey: 'server-a',
      endpoint: '203.0.113.10:51820',
      idleMs: DEFAULT_PEER_IDLE_MS,
    })
    const { node: nodeB } = await createTestNode({
      clock,
      xray: new FakeXrayDriver(),
      vlessConfig: vlessCfg,
      redeemer: sharedRedeemer,
      serverPublicKey: 'server-b',
      endpoint: '203.0.113.20:51820',
      idleMs: DEFAULT_PEER_IDLE_MS,
      metricsToken: 'metrics-tok',
    })

    // Redeem token on Node A via VLESS
    const resA = await nodeA.app.handle(
      jsonRequest('/v1/session', tokenBody(token, { protocol: 'vless' })),
    )
    expect(resA.status).toBe(200)

    // Replay same token on Node B via WireGuard -> 409 token_in_use
    const wgKeys = await generateWireGuardKeyPair()
    const resB = await nodeB.app.handle(
      jsonRequest('/v1/session', tokenBody(token, { protocol: 'wireguard', wgPublicKey: wgKeys.publicKey })),
    )
    expect(resB.status).toBe(409)
    expect(await resB.json()).toEqual({ error: 'token_in_use' })
    expect(nodeB.sessions.size).toBe(0)
    expect(nodeB.spentTokens.size).toBe(1)

    // Outage: central redeemer unavailable -> FAIL CLOSED (503), zero peers admitted
    sharedRedeemer.unavailable = true
    const outageRes = await nodeB.app.handle(
      jsonRequest(
        '/v1/session',
        tokenBody(token2, { protocol: 'wireguard', wgPublicKey: wgKeys.publicKey }),
      ),
    )
    expect(outageRes.status).toBe(503)
    expect(await outageRes.json()).toEqual({ error: 'redemption_unavailable' })
    expect(nodeB.sessions.size).toBe(0)

    // Central metrics recorded on Node B /metrics
    const metricsRes = await nodeB.app.handle(
      new Request('http://node.local/metrics', {
        headers: { authorization: 'Bearer metrics-tok' },
      }),
    )
    const metricsText = await metricsRes.text()
    expect(metricsText).toContain('outcome="replayed"')
    expect(metricsText).toContain('outcome="unavailable"')
    expect(metricsText).toContain('node_central_redeem_duration_ms_count')
  }, 20_000)

  test('enforces central sunset/expired outcomes and local legacyV1SunsetAtMs', async () => {
    const now = Date.parse('2026-10-16T00:00:00Z')
    const clock = clockAt(now)
    const exp = Math.floor(now / 1000) + 3600
    const v1Token = await issuedToken(exp, 'paid', 1)
    const v2Token = await issuedToken(exp, 'paid', 2)
    const keys = await generateWireGuardKeyPair()

    // Local legacyV1SunsetAtMs rejects v1 once sunset time arrives, while v2 still succeeds
    const { node } = await createTestNode({
      clock,
      legacyV1SunsetAtMs: now + 10_000,
    })

    clock.set(now + 10_000)
    const v1Res = await node.app.handle(
      jsonRequest('/v1/session', tokenBody(v1Token, { wgPublicKey: keys.publicKey })),
    )
    expect(v1Res.status).toBe(403)
    expect(await v1Res.json()).toEqual({ error: 'legacy_token_sunset' })

    const v2Res = await node.app.handle(
      jsonRequest('/v1/session', tokenBody(v2Token, { wgPublicKey: keys.publicKey })),
    )
    expect(v2Res.status).toBe(200)

    // Central redeemer forced 'sunset' and 'expired' outcomes propagate accurately
    const redeemer = new FakeCentralRedeemer(clock)
    const { node: centralNode } = await createTestNode({ clock, redeemer })
    const freshTokenA = await issuedToken(exp, 'paid', 2)
    const freshTokenB = await issuedToken(exp, 'paid', 2)

    redeemer.forcedOutcome = 'sunset'
    const centralSunset = await centralNode.app.handle(
      jsonRequest('/v1/session', tokenBody(freshTokenA, { wgPublicKey: keys.publicKey })),
    )
    expect(centralSunset.status).toBe(403)
    expect(await centralSunset.json()).toEqual({ error: 'legacy_token_sunset' })

    redeemer.forcedOutcome = 'expired'
    const centralExpired = await centralNode.app.handle(
      jsonRequest('/v1/session', tokenBody(freshTokenB, { wgPublicKey: keys.publicKey })),
    )
    expect(centralExpired.status).toBe(403)
    expect(await centralExpired.json()).toEqual({ error: 'token_expired' })
  }, 20_000)
})
