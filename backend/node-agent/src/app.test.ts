import { describe, expect, test } from 'bun:test'

import { MemoryDriver } from './infra/wireguard'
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
} from './testing'

describe('node-agent app wiring', () => {
  test('isolates public app from hysteriaAuthApp, handles 404/errors, and suppresses session lifecycle logs', async () => {
    const now = Date.parse('2026-10-16T00:00:00Z')
    const clock = clockAt(now)
    const token = await issuedToken(Math.floor(now / 1000) + 3600, 'free_16m', 2)
    const xray = new FakeXrayDriver()
    const hysteria = new FakeHysteriaDriver()

    const { node, log } = await createTestNode({
      clock,
      xray,
      hysteria,
      vlessConfig: testVlessConfig(),
      hysteriaConfig: testHysteriaConfig(),
    })

    // Public app returns 404 on /internal/hysteria/auth and unknown routes
    const leakedAuth = await node.app.handle(
      jsonRequest('/internal/hysteria/auth', { addr: '198.51.100.9:5555', auth: 'x:y', tx: 0 }),
    )
    expect(leakedAuth.status).toBe(404)
    expect(await leakedAuth.json()).toEqual({ error: 'not_found' })

    // hysteriaAuthApp fails closed with 200 { ok: false, id: '' } even on malformed JSON
    const malformedHy2 = await node.hysteriaAuthApp.handle(
      new Request('http://127.0.0.1/internal/hysteria/auth', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{not-json',
      }),
    )
    expect(malformedHy2.status).toBe(200)
    expect(await malformedHy2.json()).toEqual({ ok: false, id: '' })

    // /v1/session and /v1/session/resume suppress per-request logs, while /healthz and DELETE /v1/session log normally
    const body = tokenBody(token, { protocol: 'vless' })
    const openRes = await node.app.handle(jsonRequest('/v1/session', body))
    expect(openRes.status).toBe(200)
    const opened = (await openRes.json()) as { uuid: string; sessionSecret: string }

    const resumeRes = await node.app.handle(
      jsonRequest('/v1/session/resume', {
        sessionSecret: opened.sessionSecret,
        protocol: 'hysteria2',
      }),
    )
    expect(resumeRes.status).toBe(200)
    const resumed = (await resumeRes.json()) as { auth: string }

    await node.hysteriaAuthApp.handle(
      jsonRequest('/internal/hysteria/auth', {
        addr: '198.51.100.88:44321',
        auth: resumed.auth,
      }),
    )

    expect(log.records.some((r) => r.route === '/v1/session')).toBe(false)
    expect(log.records.some((r) => r.route === '/v1/session/resume')).toBe(false)

    await node.app.handle(new Request('http://node.local/healthz'))
    expect(log.records.some((r) => r.route === '/healthz' && r.status === 200)).toBe(true)

    await node.app.handle(
      jsonRequest('/v1/session', { sessionSecret: opened.sessionSecret }, 'DELETE'),
    )
    expect(log.records.some((r) => r.route === '/v1/session')).toBe(false)

    expect(log.text()).not.toContain('198.51.100.88')
    expect(log.text()).not.toContain(opened.uuid)
    expect(log.text()).not.toContain(opened.sessionSecret)
    expect(log.text()).not.toContain(body.message)
  }, 20_000)

  test('protocolHealth reports enabled protocols, degraded driver health, and wgPort fallback', async () => {
    const degradedXray = new FakeXrayDriver()
    degradedXray.healthy = false
    const hy2 = new FakeHysteriaDriver()
    const wg = new MemoryDriver()

    const { node: healthNode } = await createTestNode({
      driver: wg,
      endpoint: '203.0.113.10:51821',
      xray: degradedXray,
      vlessConfig: testVlessConfig(),
      hysteria: hy2,
      hysteriaConfig: testHysteriaConfig({ certPinSha256: 'PIN256' }),
    })

    const protoHealth = await healthNode.protocolHealth()
    expect(protoHealth.wireguard).toEqual({ enabled: true, healthy: true, port: 51821 })
    expect(protoHealth.vless?.healthy).toBe(false)
    expect(protoHealth.vless?.flow).toBe('xtls-rprx-vision')
    expect(protoHealth.hysteria2?.healthy).toBe(true)
    expect(protoHealth.hysteria2?.certPinSha256).toBe('PIN256')

    // Missing xray driver with enabled vlessConfig reports vless healthy: false; unparseable endpoint falls back to 51820
    const { node: noXrayNode } = await createTestNode({
      endpoint: '203.0.113.10',
      vlessConfig: testVlessConfig(),
    })
    const noXrayHealth = await noXrayNode.protocolHealth()
    expect(noXrayHealth.wireguard.port).toBe(51820)
    expect(noXrayHealth.vless?.healthy).toBe(false)
    expect(noXrayHealth.hysteria2).toBeUndefined()
  })
})
