import { describe, expect, test } from 'bun:test'

import { generateWireGuardKeyPair } from '../../infra/wireguard'
import {
  DEFAULT_FREE_SESSION_MAX_TTL_MS,
  DEFAULT_PAID_SESSION_MAX_TTL_MS,
  DEFAULT_PEER_IDLE_MS,
} from '../../shared/env'
import {
  clockAt,
  createTestNode,
  FakeHysteriaDriver,
  FakeXrayDriver,
  issuedToken,
  jsonRequest,
  testHysteriaConfig,
  testVlessConfig,
  tokenBody,
} from '../../testing'

describe('session.service resume, hard TTL caps, and eviction/teardown', () => {
  test('enforces 30m idle resume window and refreshes activity on handshake or traffic', async () => {
    const now = Date.parse('2026-10-16T00:00:00Z')
    const clock = clockAt(now)
    const exp = Math.floor(now / 1000) + 12 * 3600
    const token = await issuedToken(exp, 'free_16m', 2)
    const xrayDriver = new FakeXrayDriver()
    const hy2Driver = new FakeHysteriaDriver()

    const { node, driver } = await createTestNode({
      clock,
      xray: xrayDriver,
      hysteria: hy2Driver,
      idleMs: DEFAULT_PEER_IDLE_MS,
      freeSessionMaxTtlMs: DEFAULT_FREE_SESSION_MAX_TTL_MS,
      vlessConfig: testVlessConfig(),
      hysteriaConfig: testHysteriaConfig(),
    })

    const wgKeys = await generateWireGuardKeyPair()
    const openRes = await node.app.handle(
      jsonRequest('/v1/session', tokenBody(token, { wgPublicKey: wgKeys.publicKey })),
    )
    expect(openRes.status).toBe(200)
    const { sessionSecret } = (await openRes.json()) as { sessionSecret: string }

    // 29 minutes idle (< 30m): survives sweep and resumes cleanly
    clock.set(now + 29 * 60 * 1000)
    await node.sweep()
    expect(node.sessions.size).toBe(1)

    // WireGuard handshake at 29m refreshes lastActivityAt; 20m later (total 49m) still alive
    driver.setHandshake(wgKeys.publicKey, clock.now())
    clock.advance(20 * 60 * 1000)
    await node.sweep()
    expect(node.sessions.size).toBe(1)

    // Idle past 30m without handshake/traffic -> resume detects idle and returns 401 session_expired
    clock.advance(DEFAULT_PEER_IDLE_MS + 1000)
    const expiredResume = await node.app.handle(
      jsonRequest('/v1/session/resume', {
        sessionSecret,
        protocol: 'vless',
      }),
    )
    expect(expiredResume.status).toBe(401)
    expect(await expiredResume.json()).toEqual({ error: 'session_expired' })
    expect(node.sessions.size).toBe(0)
    expect(driver.installed.size).toBe(0)

    // Unknown sessionSecret -> 401 session_not_found
    const unknownResume = await node.app.handle(
      jsonRequest('/v1/session/resume', {
        sessionSecret: 'unknown-secret-value-at-least-24-chars',
        protocol: 'vless',
      }),
    )
    expect(unknownResume.status).toBe(401)
    expect(await unknownResume.json()).toEqual({ error: 'session_not_found' })
  }, 20_000)

  test('enforces 6h free and 24h paid hard TTL caps even with active traffic', async () => {
    const now = Date.parse('2026-10-16T00:00:00Z')
    const clock = clockAt(now)
    // Token exp is 48 hours out
    const exp = Math.floor(now / 1000) + 48 * 3600
    const freeToken = await issuedToken(exp, 'free_16m', 2)
    const paidToken = await issuedToken(exp, 'paid', 2)
    const xrayDriver = new FakeXrayDriver()

    const { node } = await createTestNode({
      clock,
      xray: xrayDriver,
      idleMs: DEFAULT_PEER_IDLE_MS,
      freeSessionMaxTtlMs: DEFAULT_FREE_SESSION_MAX_TTL_MS,
      paidSessionMaxTtlMs: DEFAULT_PAID_SESSION_MAX_TTL_MS,
      vlessConfig: testVlessConfig(),
    })

    await node.app.handle(
      jsonRequest('/v1/session', tokenBody(freeToken, { protocol: 'vless' })),
    )
    await node.app.handle(
      jsonRequest('/v1/session', tokenBody(paidToken, { protocol: 'vless' })),
    )
    expect(node.sessions.size).toBe(2)
    const [freeSess, paidSess] = [...node.sessions.values()]

    // Just before 6h with active traffic: both alive
    clock.set(freeSess.addedAt + DEFAULT_FREE_SESSION_MAX_TTL_MS - 60_000)
    xrayDriver.setTraffic(freeSess.vlessEmail ?? '', 1024, 1024)
    xrayDriver.setTraffic(paidSess.vlessEmail ?? '', 1024, 1024)
    await node.sweep()
    expect(node.sessions.size).toBe(2)

    // Cross 6h: free evicted, paid still alive
    clock.set(freeSess.addedAt + DEFAULT_FREE_SESSION_MAX_TTL_MS + 1_000)
    await node.sweep()
    expect(node.sessions.size).toBe(1)
    expect(node.sessions.has(paidSess.sessionId)).toBe(true)

    // Keep paid active up to 23h59m, then cross 24h -> paid evicted
    clock.set(paidSess.addedAt + DEFAULT_PAID_SESSION_MAX_TTL_MS - 60_000)
    xrayDriver.setTraffic(paidSess.vlessEmail ?? '', 2048, 2048)
    await node.sweep()
    expect(node.sessions.size).toBe(1)

    clock.set(paidSess.addedAt + DEFAULT_PAID_SESSION_MAX_TTL_MS + 1_000)
    await node.sweep()
    expect(node.sessions.size).toBe(0)
    expect(xrayDriver.users.size).toBe(0)
  }, 20_000)

  test('DELETE /v1/session immediately purges session and tolerates driver cleanup failures', async () => {
    const now = Date.parse('2026-10-16T00:00:00Z')
    const clock = clockAt(now)
    const token = await issuedToken(Math.floor(now / 1000) + 12 * 3600, 'paid', 2)
    const xrayDriver = new FakeXrayDriver()
    const hy2Driver = new FakeHysteriaDriver()

    const { node } = await createTestNode({
      clock,
      xray: xrayDriver,
      hysteria: hy2Driver,
      vlessConfig: testVlessConfig(),
      hysteriaConfig: testHysteriaConfig(),
    })

    const openRes = await node.app.handle(
      jsonRequest('/v1/session', tokenBody(token, { protocol: 'vless' })),
    )
    const { sessionSecret } = (await openRes.json()) as { sessionSecret: string }
    const hy2Res = await node.app.handle(
      jsonRequest('/v1/session/resume', { sessionSecret, protocol: 'hysteria2' }),
    )
    const { auth } = (await hy2Res.json()) as { auth: string }
    await node.hysteriaAuthApp.handle(
      jsonRequest('/internal/hysteria/auth', { addr: '198.51.100.1:1111', auth }),
    )

    // Even if Xray remove and Hysteria kick throw during teardown, DELETE completes and clears store
    xrayDriver.failOnRemove = true
    hy2Driver.failOnKick = true

    const delRes = await node.app.handle(
      jsonRequest('/v1/session', { sessionSecret }, 'DELETE'),
    )
    expect(delRes.status).toBe(200)
    expect(await delRes.json()).toEqual({ ok: true })
    expect(node.sessions.size).toBe(0)
    expect(xrayDriver.removeCalls).toHaveLength(1)
    expect(hy2Driver.kickCalls).toHaveLength(1)
  }, 20_000)
})
