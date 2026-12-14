import { describe, expect, test } from 'bun:test'

import { generateWireGuardKeyPair, MemoryDriver } from '../../infra/wireguard'
import { clockAt, issuedToken, jsonRequest, testHysteriaConfig, tokenBody } from '../../testing'
import { hysteriaAuthRouter, sessionRouter } from './session.router'
import { createSessionStore } from './session.service'

describe('session routers', () => {
  test('sessionRouter mounts public session routes and does not expose /internal/hysteria/auth', async () => {
    const now = Date.parse('2026-10-16T00:00:00Z')
    const clock = clockAt(now)
    const token = await issuedToken(Math.floor(now / 1000) + 3600)
    const store = createSessionStore()
    const deps = {
      publicKey: token.publicKey,
      driver: new MemoryDriver(),
      clock,
      serverPublicKey: 'srv',
      endpoint: '203.0.113.5:51820',
      idleMs: 180_000,
      hysteriaConfig: testHysteriaConfig(),
    }

    const publicRouter = sessionRouter(deps, store)
    const authRouter = hysteriaAuthRouter(deps, store)

    // Public router rejects /internal/hysteria/auth with 404
    const leaked = await publicRouter.handle(
      jsonRequest('/internal/hysteria/auth', { addr: '198.51.100.1:1234', auth: 'x:y' }),
    )
    expect(leaked.status).toBe(404)

    // Loopback auth router does not expose /v1/session
    const wrongApp = await authRouter.handle(jsonRequest('/v1/session', {}))
    expect(wrongApp.status).toBe(404)

    // Full flow across the two routers sharing the same SessionStore
    const keys = await generateWireGuardKeyPair()
    const openRes = await publicRouter.handle(
      jsonRequest('/v1/session', tokenBody(token, { wgPublicKey: keys.publicKey })),
    )
    expect(openRes.status).toBe(200)
    const opened = (await openRes.json()) as { sessionSecret: string }

    const resumeRes = await publicRouter.handle(
      jsonRequest('/v1/session/resume', {
        sessionSecret: opened.sessionSecret,
        protocol: 'hysteria2',
      }),
    )
    expect(resumeRes.status).toBe(200)
    const resumed = (await resumeRes.json()) as { auth: string }

    const hy2Auth = await authRouter.handle(
      jsonRequest('/internal/hysteria/auth', { addr: '198.51.100.2:9999', auth: resumed.auth }),
    )
    expect(hy2Auth.status).toBe(200)
    expect(await hy2Auth.json()).toMatchObject({ ok: true })

    const closeRes = await publicRouter.handle(
      jsonRequest('/v1/session', { sessionSecret: opened.sessionSecret }, 'DELETE'),
    )
    expect(closeRes.status).toBe(200)
    expect(store.sessions.size).toBe(0)
  })
})
