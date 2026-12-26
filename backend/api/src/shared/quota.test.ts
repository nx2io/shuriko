// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import type { Account } from '../infra/store'
import { createTestApi } from '../testing'
import {
  buildQuotaSnapshot,
  buildQuotaSnapshotFromUsed,
  effectiveQuotaUsedBytes,
  nextUtcMonthStartMs,
  resolveEffectiveQuotaSnapshot,
  utcMonthKey,
} from './quota'

const FIVE_GIB = 5 * 1024 * 1024 * 1024

function makeAccount(overrides: Partial<Account> = {}): Account {
  return {
    id: 'acc-q1',
    email: 'quota@example.com',
    passwordHash: 'hash',
    plan: 'free',
    accessExpiresAt: null,
    billingAccountToken: '11111111-1111-4111-8111-111111111111',
    providerExpiresAt: {},
    createdAt: Date.parse('2026-10-01T00:00:00Z'),
    ...overrides,
  }
}

describe('shared/quota', () => {
  test('utcMonthKey and nextUtcMonthStartMs handle normal months and December rollover', () => {
    const oct = Date.parse('2026-10-16T12:34:56Z')
    expect(utcMonthKey(oct)).toBe('2026-10')
    expect(nextUtcMonthStartMs(oct)).toBe(Date.UTC(2026, 10, 1, 0, 0, 0, 0))

    const dec = Date.parse('2026-12-31T23:59:59Z')
    expect(utcMonthKey(dec)).toBe('2026-12')
    expect(nextUtcMonthStartMs(dec)).toBe(Date.UTC(2027, 0, 1, 0, 0, 0, 0))
  })

  test('effectiveQuotaUsedBytes resets to 0 on UTC month rollover', () => {
    const oct = Date.parse('2026-10-20T00:00:00Z')
    const nov = Date.parse('2026-11-01T00:00:00Z')
    const account = makeAccount({
      freeQuotaMonth: '2026-10',
      freeQuotaUsedBytes: 1_500_000_000,
    })

    expect(effectiveQuotaUsedBytes(account, oct)).toBe(1_500_000_000)
    expect(effectiveQuotaUsedBytes(account, nov)).toBe(0)
  })

  test('buildQuotaSnapshot enforces 5 GiB free cap and paid unlimited bypass', () => {
    const now = Date.parse('2026-10-16T00:00:00Z')
    const under = buildQuotaSnapshot(
      makeAccount({ freeQuotaMonth: '2026-10', freeQuotaUsedBytes: 512 }),
      FIVE_GIB,
      now,
    )
    expect(under).toEqual({
      month: '2026-10',
      usedBytes: 512,
      limitBytes: FIVE_GIB,
      remainingBytes: FIVE_GIB - 512,
      resetsAt: Date.UTC(2026, 10, 1, 0, 0, 0, 0),
      exceeded: false,
      unlimited: false,
    })

    const capped = buildQuotaSnapshotFromUsed(makeAccount(), FIVE_GIB + 100, FIVE_GIB, now)
    expect(capped.exceeded).toBe(true)
    expect(capped.remainingBytes).toBe(0)

    const paid = buildQuotaSnapshotFromUsed(
      makeAccount({ plan: 'paid', accessExpiresAt: now + 60_000 }),
      FIVE_GIB + 100,
      FIVE_GIB,
      now,
    )
    expect(paid.exceeded).toBe(false)
    expect(paid.unlimited).toBe(true)
    expect(paid.remainingBytes).toBe(FIVE_GIB)
  })

  test('resolveEffectiveQuotaSnapshot merges guest device quota ledger but ignores non-guest', async () => {
    const api = await createTestApi()
    const now = api.clock.now()
    const month = utcMonthKey(now)
    const deviceKey = 'f'.repeat(64)

    await api.accounts.setDeviceQuotaAtLeast(deviceKey, month, 1_200_000_000)

    const guest = makeAccount({
      id: 'guest-q',
      email: '',
      isGuest: true,
      guestDeviceKey: deviceKey,
      freeQuotaMonth: month,
      freeQuotaUsedBytes: 200_000_000,
    })
    const guestSnapshot = await resolveEffectiveQuotaSnapshot(
      {
        config: api.config,
        accounts: api.accounts,
        clock: api.clock,
        limits: { get: async () => ({ rewardSeconds: 21_600, paidTokenCapSeconds: 86_400, freeMonthlyQuotaBytes: FIVE_GIB }) },
      } as never,
      guest,
      now,
    )
    expect(guestSnapshot.usedBytes).toBe(1_200_000_000)

    const registered = makeAccount({
      id: 'reg-q',
      isGuest: false,
      guestDeviceKey: deviceKey,
      freeQuotaMonth: month,
      freeQuotaUsedBytes: 200_000_000,
    })
    const regSnapshot = await resolveEffectiveQuotaSnapshot(
      {
        config: api.config,
        accounts: api.accounts,
        clock: api.clock,
        limits: { get: async () => ({ rewardSeconds: 21_600, paidTokenCapSeconds: 86_400, freeMonthlyQuotaBytes: FIVE_GIB }) },
      } as never,
      registered,
      now,
    )
    expect(regSnapshot.usedBytes).toBe(200_000_000)
  })
})
