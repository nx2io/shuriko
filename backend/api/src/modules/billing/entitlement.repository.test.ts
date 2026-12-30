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

  test('store syncs do not revoke an unattributed paid grant', async () => {
    const clock = manualClock(Date.parse('2026-10-16T00:00:00Z'))
    const accounts = new MemoryAccounts()
    const repo = new AccountEntitlementRepository(accounts, clock)
    const acctId = 'acc-direct'
    await accounts.create({
      id: acctId,
      email: 'direct@example.com',
      passwordHash: 'hash',
      plan: 'free',
      accessExpiresAt: null,
      billingAccountToken: '22222222-2222-4222-8222-222222222222',
      providerExpiresAt: {},
      createdAt: clock.now(),
    })

    const grantExp = clock.now() + 45 * 86_400_000
    await repo.grantDev(acctId, grantExp)

    // A store reporting no subscription must not wipe the direct grant.
    const afterRcSync = await repo.apply(acctId, {
      provider: 'revenuecat',
      active: false,
      expiresAt: null,
    })
    expect(afterRcSync).toEqual({ plan: 'paid', accessExpiresAt: grantExp })

    // Repeated syncs keep it paid, and a later store grant still extends access.
    const rcExp = clock.now() + 60 * 86_400_000
    const afterRcGrant = await repo.apply(acctId, {
      provider: 'revenuecat',
      active: true,
      expiresAt: rcExp,
    })
    expect(afterRcGrant).toEqual({ plan: 'paid', accessExpiresAt: rcExp })

    // Once the paid access is store-backed, a store revocation clears it again.
    await repo.apply(acctId, { provider: 'revenuecat', active: false, expiresAt: null })
    const stored = await accounts.findById(acctId)
    expect(stored?.plan).toBe('free')
    expect(stored?.accessExpiresAt).toBeNull()
  })

  test('an expired unattributed grant stays free after a store sync', async () => {
    const clock = manualClock(Date.parse('2026-10-16T00:00:00Z'))
    const accounts = new MemoryAccounts()
    const repo = new AccountEntitlementRepository(accounts, clock)
    const acctId = 'acc-stale'
    await accounts.create({
      id: acctId,
      email: 'stale@example.com',
      passwordHash: 'hash',
      // Expired direct grant, as left behind after its window elapsed.
      plan: 'paid',
      accessExpiresAt: clock.now() - 1000,
      billingAccountToken: '33333333-3333-4333-8333-333333333333',
      providerExpiresAt: { revenuecat: null },
      createdAt: clock.now(),
    })

    const synced = await repo.apply(acctId, {
      provider: 'revenuecat',
      active: false,
      expiresAt: null,
    })
    expect(synced).toEqual({ plan: 'free', accessExpiresAt: null })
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
