// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { manualClock } from '../testing'
import { DuplicateEmail, isBillingAccountToken, MemoryAccounts, MemoryKv } from './store'

describe('infra/store', () => {
  test('isBillingAccountToken validates UUID format', () => {
    expect(isBillingAccountToken('11111111-1111-4111-8111-111111111111')).toBe(true)
    expect(isBillingAccountToken('not-a-uuid')).toBe(false)
  })

  test('MemoryKv handles TTL expiry, getDelIfFieldEquals, redeemOnce, incrBy, and sets', async () => {
    const clock = manualClock(1_000_000)
    const kv = new MemoryKv(clock)

    await kv.set('k1', 'v1', 10)
    expect(await kv.get('k1')).toBe('v1')
    expect(await kv.setIfAbsent('k1', 'v2', 10)).toBe(false)
    clock.set(1_010_000)
    expect(await kv.get('k1')).toBeNull()
    expect(await kv.setIfAbsent('k1', 'v2', 10)).toBe(true)

    await kv.set('grant:1', JSON.stringify({ accountId: 'acc-1' }), 60)
    expect(await kv.getDelIfFieldEquals('grant:1', 'accountId', 'wrong')).toBeNull()
    expect(await kv.get('grant:1')).not.toBeNull()
    expect(await kv.getDelIfFieldEquals('grant:1', 'accountId', 'acc-1')).toBe(
      JSON.stringify({ accountId: 'acc-1' }),
    )
    expect(await kv.get('grant:1')).toBeNull()

    expect(await kv.redeemOnce('spent:h', 'r1', 60, clock.now(), 15_000)).toBe('admitted')
    expect(await kv.redeemOnce('spent:h', 'r1', 60, clock.now() + 5_000, 15_000)).toBe(
      'idempotent_retry',
    )
    expect(await kv.redeemOnce('spent:h', 'r2', 60, clock.now() + 5_000, 15_000)).toBe(
      'replayed',
    )
    expect(await kv.redeemOnce('spent:h', 'r1', 60, clock.now() + 16_000, 15_000)).toBe(
      'replayed',
    )

    expect(await kv.incr('c', 30)).toBe(1)
    expect(await kv.incrBy('c', 4, 30)).toBe(5)

    await kv.sadd('set:1', 'a', 60)
    await kv.sadd('set:1', 'b', 60)
    expect(await kv.smembers('set:1')).toEqual(['a', 'b'])
    await kv.srem('set:1', 'a')
    expect(await kv.smembers('set:1')).toEqual(['b'])
    expect(await kv.keys('set:')).toEqual(['set:1'])
  })

  test('MemoryAccounts enforces email uniqueness, quota monotonicity, and device quota ledger', async () => {
    const accounts = new MemoryAccounts()
    const base = {
      id: 'acc-1',
      email: 'Alice@Example.com',
      passwordHash: 'hash',
      plan: 'free' as const,
      accessExpiresAt: null,
      billingAccountToken: '11111111-1111-4111-8111-111111111111',
      providerExpiresAt: {},
      createdAt: 1000,
    }
    await accounts.create(base)
    expect((await accounts.findByEmail('alice@example.com'))?.id).toBe('acc-1')
    expect((await accounts.findByBillingToken(base.billingAccountToken))?.id).toBe('acc-1')

    await expect(accounts.create({ ...base, id: 'acc-2' })).rejects.toBeInstanceOf(DuplicateEmail)

    const inc = await accounts.incrementFreeQuota('acc-1', '2026-10', 100)
    expect(inc?.freeQuotaUsedBytes).toBe(100)
    const rolledOver = await accounts.incrementFreeQuota('acc-1', '2026-11', 50)
    expect(rolledOver?.freeQuotaUsedBytes).toBe(50)
    expect((await accounts.setFreeQuotaAtLeast('acc-1', '2026-11', 20))?.freeQuotaUsedBytes).toBe(
      50,
    )
    expect((await accounts.setFreeQuotaAtLeast('acc-1', '2026-11', 90))?.freeQuotaUsedBytes).toBe(
      90,
    )

    await accounts.incrementDeviceQuota('DEV-1', '2026-10', 500, 1000)
    await accounts.setDeviceQuotaAtLeast('DEV-1', '2026-10', 300, 1001)
    expect((await accounts.getDeviceQuota('dev-1', '2026-10'))?.usedBytes).toBe(500)

    await accounts.recordDeletionRequest({
      ticketId: 'DEL-12345678',
      email: 'alice@example.com',
      accountId: 'acc-1',
      scope: 'both',
      reason: 'done',
      createdAt: 2000,
    })
    await accounts.delete('acc-1')
    expect(await accounts.findById('acc-1')).toBeNull()
    expect(await accounts.findByEmail('alice@example.com')).toBeNull()
  })
})
