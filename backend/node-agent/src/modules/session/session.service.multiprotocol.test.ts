import { describe, expect, test } from 'bun:test'

import { generateWireGuardKeyPair } from '../../infra/wireguard'
import {
  clockAt,
  createTestNode,
  FakeCentralRedeemer,
  FakeHysteriaDriver,
  FakeXrayDriver,
  issuedToken,
  jsonRequest,
  testHysteriaConfig,
  testVlessConfig,
  tokenBody,
} from '../../testing'
import { DEFAULT_FREE_SESSION_MAX_TTL_MS, DEFAULT_PEER_IDLE_MS } from '../../shared/env'

describe('session.service multi-protocol (VLESS, Hysteria 2, fallback, shared byte caps)', () => {
  test('provisions VLESS and Hysteria 2, enforces availability checks, and switches protocols with 0 extra tokens', async () => {
    const now = Date.parse('2026-10-16T00:00:00Z')
    const clock = clockAt(now)
    const token = await issuedToken(Math.floor(now / 1000) + 12 * 3600, 'free_16m', 2)
    const xrayDriver = new FakeXrayDriver()
    const hy2Driver = new FakeHysteriaDriver()
    const redeemer = new FakeCentralRedeemer(clock)

    const { node, driver } = await createTestNode({
      clock,
      xray: xrayDriver,
      hysteria: hy2Driver,
      redeemer,
      hostname: '203.0.113.5',
      idleMs: DEFAULT_PEER_IDLE_MS,
      freeSessionMaxTtlMs: DEFAULT_FREE_SESSION_MAX_TTL_MS,
      vlessConfig: testVlessConfig(),
      hysteriaConfig: testHysteriaConfig({ certPinSha256: 'sha256-pin-value' }),
    })

    // 1. Open VLESS + REALITY session
    const openRes = await node.app.handle(
      jsonRequest('/v1/session', tokenBody(token, { protocol: 'vless' })),
    )
    expect(openRes.status).toBe(200)
    const vlessBody = (await openRes.json()) as {
      protocol: string
      uuid: string
      flow: string
      endpoint: string
      sni: string
      realityPublicKey: string
      shortId: string
      fingerprint: string
      expiresAt: number
      sessionSecret: string
    }
    expect(vlessBody.protocol).toBe('vless')
    expect(vlessBody.flow).toBe('xtls-rprx-vision')
    expect(vlessBody.endpoint).toBe('203.0.113.5:443')
    expect(vlessBody.sni).toBe('www.cloudflare.com')
    expect(vlessBody.shortId).toBe('a1b2c3d4')
    expect(vlessBody.fingerprint).toBe('chrome')
    expect(vlessBody.expiresAt).toBe(Math.floor((now + DEFAULT_FREE_SESSION_MAX_TTL_MS) / 1000))
    expect(xrayDriver.users.size).toBe(1)
    expect(xrayDriver.addCalls).toHaveLength(1)
    expect(redeemer.spent.size).toBe(1)

    // 2. Fallback to Hysteria 2 via /v1/session/resume with 0 extra central tokens
    const resumeHy2 = await node.app.handle(
      jsonRequest('/v1/session/resume', {
        sessionSecret: vlessBody.sessionSecret,
        protocol: 'hysteria2',
      }),
    )
    expect(resumeHy2.status).toBe(200)
    const hy2Body = (await resumeHy2.json()) as {
      protocol: string
      endpoint: string
      auth: string
      certPinSha256: string
    }
    expect(hy2Body.protocol).toBe('hysteria2')
    expect(hy2Body.endpoint).toBe('203.0.113.5:443')
    expect(hy2Body.certPinSha256).toBe('sha256-pin-value')
    expect(redeemer.calls).toHaveLength(1)

    // 3. Fallback to WireGuard on the same session still spends 0 extra central tokens
    const wgKeys = await generateWireGuardKeyPair()
    const resumeWg = await node.app.handle(
      jsonRequest('/v1/session/resume', {
        sessionSecret: vlessBody.sessionSecret,
        protocol: 'wireguard',
        wgPublicKey: wgKeys.publicKey,
      }),
    )
    expect(resumeWg.status).toBe(200)
    expect(((await resumeWg.json()) as { protocol: string }).protocol).toBe('wireguard')
    expect(driver.installed.has(wgKeys.publicKey)).toBe(true)
    expect(redeemer.calls).toHaveLength(1)

    // 4. Hysteria loopback auth validates sessionId:sessionSecret
    expect(
      await (
        await node.hysteriaAuthApp.handle(
          jsonRequest('/internal/hysteria/auth', { addr: '198.51.100.88:44321', auth: 'bad' }),
        )
      ).json(),
    ).toEqual({ ok: false, id: '' })
    expect(
      await (
        await node.hysteriaAuthApp.handle(
          jsonRequest('/internal/hysteria/auth', {
            addr: '198.51.100.88:44321',
            auth: 's_missing:wrong',
          }),
        )
      ).json(),
    ).toEqual({ ok: false, id: '' })

    const hy2AuthOk = await node.hysteriaAuthApp.handle(
      jsonRequest('/internal/hysteria/auth', {
        addr: '198.51.100.88:44321',
        auth: hy2Body.auth,
        tx: 12_500_000,
      }),
    )
    const hy2AuthJson = (await hy2AuthOk.json()) as { ok: boolean; id: string }
    expect(hy2AuthJson.ok).toBe(true)
    expect(hy2AuthJson.id.startsWith('s_')).toBe(true)

    // 5. Shared 16 MiB cap summed across WG (4 MiB) + VLESS (6 MiB) + Hysteria 2 (6 MiB) -> evicts & cleans up all 3!
    const activeSession = [...node.sessions.values()][0]
    driver.setTransfer(wgKeys.publicKey, 2 * 1024 * 1024, 2 * 1024 * 1024)
    xrayDriver.setTraffic(activeSession.vlessEmail ?? '', 3 * 1024 * 1024, 3 * 1024 * 1024)
    hy2Driver.setTraffic(activeSession.sessionId, 3 * 1024 * 1024, 3 * 1024 * 1024)
    await node.sweep(clock.now() + 5_000)

    expect(node.sessions.size).toBe(0)
    expect(driver.installed.size).toBe(0)
    expect(xrayDriver.users.size).toBe(0)
    expect(hy2Driver.kicked).toEqual([activeSession.sessionId])

    // Hysteria auth rejects reconnects after eviction
    const hy2AuthAfter = await node.hysteriaAuthApp.handle(
      jsonRequest('/internal/hysteria/auth', {
        addr: '198.51.100.88:44322',
        auth: hy2Body.auth,
      }),
    )
    expect(await hy2AuthAfter.json()).toEqual({ ok: false, id: '' })
  }, 20_000)

  test('returns 503 protocol_unavailable when VLESS/Hysteria disabled or Xray add fails, and tolerates stats query errors', async () => {
    const now = Date.parse('2026-10-16T00:00:00Z')
    const clock = clockAt(now)
    const exp = Math.floor(now / 1000) + 3600
    const token1 = await issuedToken(exp, 'free_256m', 2)
    const token2 = await issuedToken(exp, 'paid', 2)

    // Disabled node returns 503 protocol_unavailable
    const { node: wgOnlyNode } = await createTestNode({ clock })
    expect(
      (
        await wgOnlyNode.app.handle(
          jsonRequest('/v1/session', tokenBody(token1, { protocol: 'vless' })),
        )
      ).status,
    ).toBe(503)
    expect(
      (
        await wgOnlyNode.app.handle(
          jsonRequest('/v1/session', tokenBody(token1, { protocol: 'hysteria2' })),
        )
      ).status,
    ).toBe(503)

    // Xray failure during activation returns 503 protocol_unavailable
    const xray = new FakeXrayDriver()
    const hy2 = new FakeHysteriaDriver()
    xray.failOnAdd = true
    const { node } = await createTestNode({
      clock,
      xray,
      hysteria: hy2,
      vlessConfig: testVlessConfig(),
      hysteriaConfig: testHysteriaConfig(),
    })
    const addFailRes = await node.app.handle(
      jsonRequest('/v1/session', tokenBody(token1, { protocol: 'vless' })),
    )
    expect(addFailRes.status).toBe(503)
    expect(await addFailRes.json()).toEqual({ error: 'protocol_unavailable' })
    expect(node.sessions.size).toBe(0)

    // Open paid VLESS session, then simulate transient stats query outage during sweep -> session preserved
    xray.failOnAdd = false
    const openPaid = await node.app.handle(
      jsonRequest('/v1/session', tokenBody(token2, { protocol: 'vless' })),
    )
    expect(openPaid.status).toBe(200)
    xray.failOnQuery = true
    hy2.failOnQuery = true
    await expect(node.sweep(now + 1000)).resolves.toBeUndefined()
    expect(node.sessions.size).toBe(1)
  }, 20_000)
})
