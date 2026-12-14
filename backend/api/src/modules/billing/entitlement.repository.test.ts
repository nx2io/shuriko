// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { MemoryAccounts } from '../../infra/store'
import { manualClock } from '../../testing'
import { AccountEntitlementRepository, bestExpiry } from './entitlement.repository'

describe('entitlement.repository', () => {
  test('bestExpiry chooses max active expiry across providers', () => {
    const now = 1_000_000
    expect(bestExpiry({ stripe: now - 1, play: null }, now)).toBeNull()
    expect(bestExpiry({ stripe: now + 5000, play: now + 9000, appStore: now + 2000 }, now)).toBe(
      now + 9000,
    )
  })

  test('provider-isolated expiry updates never clear another active provider', async () => {
    const clock = manualClock(Date.parse('2026-10-16T00:00:00Z'))
    const accounts = new MemoryAccounts()
    const repo = new AccountEntitlementRepository(accounts, clock)
    const acctId = 'acc-iso'
    await accounts.create({
      id: acctId,
      email: 'iso@example.com',
      passwordHash: 'hash',
      plan: 'free',
      accessExpiresAt: null,
      billingAccountToken: '11111111-1111-4111-8111-111111111111',
      providerExpiresAt: {},
      createdAt: clock.now(),
    })

    const playExp = clock.now() + 30 * 86_400_000
    await repo.apply(acctId, { provider: 'play', active: true, expiresAt: playExp })
    // Canceling Stripe does not revoke Play
    const afterStripeCancel = await repo.apply(acctId, {
      provider: 'stripe',
      active: false,
      expiresAt: null,
    })
    expect(afterStripeCancel).toEqual({ plan: 'paid', accessExpiresAt: playExp })

    // Adding a longer RevenueCat expiry extends accessExpiresAt
    const rcExp = clock.now() + 60 * 86_400_000
    const afterRc = await repo.apply(acctId, {
      provider: 'revenuecat',
      active: true,
      expiresAt: rcExp,
    })
    expect(afterRc).toEqual({ plan: 'paid', accessExpiresAt: rcExp })

    // Revoking both Play and RC reverts to free
    await repo.apply(acctId, { provider: 'play', active: false, expiresAt: null })
    const reverted = await repo.apply(acctId, {
      provider: 'revenuecat',
      active: false,
      expiresAt: null,
    })
    expect(reverted).toEqual({ plan: 'free', accessExpiresAt: null })
  })

  test('ensureBillingToken repairs missing tokens and grantDev sets paid expiry', async () => {
    const clock = manualClock(Date.parse('2026-10-16T00:00:00Z'))
    const accounts = new MemoryAccounts()
    const repo = new AccountEntitlementRepository(accounts, clock)
    const acct = {
      id: 'acc-tok',
      email: 'tok@example.com',
      passwordHash: null,
      plan: 'free' as const,
      accessExpiresAt: null,
      billingAccountToken: '',
      providerExpiresAt: {},
      createdAt: clock.now(),
    }
    await accounts.create(acct)

    const ensured = await repo.ensureBillingToken(acct)
    expect(ensured.billingAccountToken).toMatch(/^[0-9a-f-]{36}$/i)

    const devExp = clock.now() + 7 * 86_400_000
    expect(await repo.grantDev('acc-tok', devExp)).toEqual({
      plan: 'paid',
      accessExpiresAt: devExp,
    })
    const stored = await accounts.findById('acc-tok')
    expect(repo.current(stored!, clock.now()).plan).toBe('paid')
    clock.set(devExp + 1)
    expect(repo.current(stored!, clock.now()).plan).toBe('free')
  })
})
