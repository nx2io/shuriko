// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { MemoryKv } from '../../infra/store'
import { SESSION_PREFIX } from '../../shared/access'
import { call, createTestApi, manualClock } from '../../testing'
import { revokeAllSessions, revokeSession } from './sessions.service'

describe('sessions module', () => {
  test('revokeSession and revokeAllSessions clean up KV session keys and membership sets', async () => {
    const kv = new MemoryKv(manualClock(Date.parse('2026-10-16T00:00:00Z')))
    await kv.set(`${SESSION_PREFIX}tok-1`, 'acct-1', 3600)
    await kv.sadd('sessions:acct-1', 'tok-1', 3600)
    await kv.set(`${SESSION_PREFIX}tok-2`, 'acct-1', 3600)
    await kv.sadd('sessions:acct-1', 'tok-2', 3600)

    await revokeSession(kv, 'acct-1', 'tok-1')
    expect(await kv.get(`${SESSION_PREFIX}tok-1`)).toBeNull()
    expect(await kv.get(`${SESSION_PREFIX}tok-2`)).toBe('acct-1')
    expect(await kv.smembers('sessions:acct-1')).toEqual(['tok-2'])

    await revokeAllSessions(kv, 'acct-1')
    expect(await kv.get(`${SESSION_PREFIX}tok-2`)).toBeNull()
    expect(await kv.smembers('sessions:acct-1')).toEqual([])
  })

  test('POST /v1/sessions logs in with valid credentials, rejects bad passwords, and DELETE /v1/sessions logs out', async () => {
    const { app } = await createTestApi()

    await call(app, 'POST', '/v1/accounts', {
      body: { email: 'sess@example.com', password: 'strong-password-123' },
    })

    const badLogin = await call(app, 'POST', '/v1/sessions', {
      body: { email: 'sess@example.com', password: 'wrong-password' },
    })
    expect(badLogin.status).toBe(401)

    const login1 = await call(app, 'POST', '/v1/sessions', {
      body: { email: 'sess@example.com', password: 'strong-password-123' },
    })
    expect(login1.status).toBe(200)
    const { token: token1 } = (await login1.json()) as { token: string }

    const login2 = await call(app, 'POST', '/v1/sessions', {
      body: { email: 'sess@example.com', password: 'strong-password-123' },
    })
    expect(login2.status).toBe(200)
    const { token: token2 } = (await login2.json()) as { token: string }

    // Revoking token1 leaves token2 active
    const logout = await call(app, 'DELETE', '/v1/sessions', { token: token1 })
    expect(logout.status).toBe(200)
    expect((await call(app, 'GET', '/v1/billing/status', { token: token1 })).status).toBe(401)
    expect((await call(app, 'GET', '/v1/billing/status', { token: token2 })).status).toBe(200)
  })
})
