import { describe, expect, test } from 'bun:test'

import { generateWireGuardKeyPair, MemoryDriver } from '../../infra/wireguard'
import { clockAt, issuedToken, tokenBody } from '../../testing'
import { sessionController } from './session.controller'
import { createSessionStore } from './session.service'

describe('sessionController', () => {
  test('validates open/resume/close/hysteriaAuth payloads and never throws on malformed inputs', async () => {
    const now = Date.parse('2026-10-16T00:00:00Z')
    const clock = clockAt(now)
    const token = await issuedToken(Math.floor(now / 1000) + 3600)
    const store = createSessionStore()
    const driver = new MemoryDriver()
    const ctrl = sessionController(
      {
        publicKey: token.publicKey,
        driver,
        clock,
        serverPublicKey: 'srv',
        endpoint: '203.0.113.5:51820',
        idleMs: 180_000,
      },
      store,
    )

    const setOpen: { status?: number | string } = {}
    expect(await ctrl.open({ body: {}, set: setOpen })).toEqual({ error: 'invalid_request' })
    expect(setOpen.status).toBe(400)

    const setResume: { status?: number | string } = {}
    expect(await ctrl.resume({ body: {}, set: setResume })).toEqual({ error: 'invalid_request' })
    expect(setResume.status).toBe(400)

    const setClose: { status?: number | string } = {}
    expect(await ctrl.close({ body: {}, set: setClose })).toEqual({ error: 'invalid_request' })
    expect(setClose.status).toBe(400)

    // Unknown secret close still returns ok: true (no existence leak)
    const setCloseUnknown: { status?: number | string } = {}
    expect(
      await ctrl.close({ body: { sessionSecret: 'x'.repeat(32) }, set: setCloseUnknown }),
    ).toEqual({ ok: true })
    expect(setCloseUnknown.status).toBeUndefined()

    // Invalid Hysteria auth payload fails closed with { ok: false, id: '' }
    expect(await ctrl.hysteriaAuth({ body: { auth: '' } })).toEqual({ ok: false, id: '' })

    // Valid open -> close roundtrip via controller
    const keys = await generateWireGuardKeyPair()
    const setOk: { status?: number | string } = {}
    const opened = (await ctrl.open({
      body: tokenBody(token, { wgPublicKey: keys.publicKey }),
      set: setOk,
    })) as { sessionSecret: string }
    expect(setOk.status).toBeUndefined()
    expect(store.sessions.size).toBe(1)

    const setClosed: { status?: number | string } = {}
    expect(
      await ctrl.close({ body: { sessionSecret: opened.sessionSecret }, set: setClosed }),
    ).toEqual({ ok: true })
    expect(store.sessions.size).toBe(0)
  })

  test('rate-limits by rightmost X-Forwarded-For hop across open & resume and resets after window', async () => {
    const now = Date.parse('2026-10-16T00:00:00Z')
    const clock = clockAt(now)
    const token = await issuedToken(Math.floor(now / 1000) + 3600)
    const ctrl = sessionController(
      {
        publicKey: token.publicKey,
        driver: new MemoryDriver(),
        clock,
        serverPublicKey: 'srv',
        endpoint: '203.0.113.5:51820',
        idleMs: 180_000,
      },
      createSessionStore(),
    )

    // Spoofing leftmost XFF entries cannot bypass rate limit because rightmost hop is hashed
    let got429At = -1
    for (let i = 1; i <= 32; i++) {
      const set: { status?: number | string } = {}
      const req = new Request('http://node.local/v1/session', {
        method: 'POST',
        headers: {
          'x-forwarded-for': `198.51.100.${i}, 203.0.113.77`,
        },
      })
      const body = await ctrl.open({ body: {}, request: req, set })
      if (set.status === 429) {
        got429At = i
        expect(body).toEqual({ error: 'rate_limited' })
        break
      }
    }
    expect(got429At).toBe(31)

    // Resume shares the same per-IP bucket
    const setResume429: { status?: number | string } = {}
    const resumeLimited = await ctrl.resume({
      body: {},
      request: new Request('http://node.local/v1/session/resume', {
        method: 'POST',
        headers: { 'x-real-ip': '203.0.113.77' },
      }),
      set: setResume429,
    })
    expect(setResume429.status).toBe(429)
    expect(resumeLimited).toEqual({ error: 'rate_limited' })

    // Advancing past the 60s window resets the bucket
    clock.advance(60_001)
    const setAfterReset: { status?: number | string } = {}
    await ctrl.open({
      body: {},
      request: new Request('http://node.local/v1/session', {
        method: 'POST',
        headers: { 'x-forwarded-for': '203.0.113.77' },
      }),
      set: setAfterReset,
    })
    expect(setAfterReset.status).toBe(400)
  })
})
