// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { MemoryKv } from '../../infra/store'
import { SESSION_PREFIX } from '../../shared/access'
import { createTestApi, manualClock } from '../../testing'
import { createSession, revokeAllSessions, revokeSession } from './sessions.service'

describe('sessions.service', () => {
  test('createSession stores session key and membership set with configured TTL', async () => {
    const api = await createTestApi()
    const deps = {
      kv: api.kv,
      config: api.config,
    } as never

    const token = await createSession(deps, 'acct-1')
    expect(token.length).toBeGreaterThan(20)
    expect(await api.kv.get(`${SESSION_PREFIX}${token}`)).toBe('acct-1')
    expect(await api.kv.smembers('sessions:acct-1')).toEqual([token])
  })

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
})
