// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { StubRevenueCatVerifier } from '../../infra/revenuecat'
import { RevenueCatBillingAdapter } from './revenuecat.adapter'

const NOW = Date.parse('2026-10-16T00:00:00Z')
const TOKEN = '11111111-1111-4111-8111-111111111111'

describe('revenuecat.adapter', () => {
  test('verifyClient, startCheckout, and listPlans adapt StubRevenueCatVerifier', async () => {
    const verifier = new StubRevenueCatVerifier(() => NOW, 'rc_hook', 'shuriko_pro', {
      subscriberStatus: {
        active: true,
        expiresAt: NOW + 86_400_000,
        managementUrl: 'https://billing.revenuecat.com/portal/123',
      },
      plans: [
        {
          id: 'p_m',
          interval: 'month',
          unitAmount: 500,
          currency: 'usd',
          formattedPrice: '$5.00',
        },
      ],
    })
    const adapter = new RevenueCatBillingAdapter(verifier, () => NOW)

    expect(
      await adapter.verifyClient({
        kind: 'revenuecat',
        accountId: 'acc',
        billingAccountToken: TOKEN,
      }),
    ).toEqual({
      provider: 'revenuecat',
      active: true,
      expiresAt: NOW + 86_400_000,
      accountId: 'acc',
      billingAccountToken: TOKEN,
      eventType: 'SUBSCRIBER_SYNC_ACTIVE',
      managementUrl: 'https://billing.revenuecat.com/portal/123',
    })
    expect(await adapter.listPlans()).toHaveLength(1)
    expect(
      await adapter.startCheckout({ accountId: 'acc', billingAccountToken: TOKEN }),
    ).toMatchObject({ provider: 'revenuecat_web' })
  })

  test('verifyNotification handles auth, TEST/unrelated events, grant, cancellation, and CUSTOMER_SUPPORT', async () => {
    const verifier = new StubRevenueCatVerifier(() => NOW, 'rc_hook', 'shuriko_pro')
    const adapter = new RevenueCatBillingAdapter(verifier, () => NOW)

    // Invalid auth
    expect(
      await adapter.verifyNotification({
        rawBody: JSON.stringify({ event: { type: 'INITIAL_PURCHASE' } }),
        signature: 'wrong',
      }),
    ).toBeNull()

    // TEST ignored
    expect(
      await adapter.verifyNotification({
        rawBody: JSON.stringify({ event: { type: 'TEST' } }),
        signature: 'Bearer rc_hook',
      }),
    ).toEqual({ ignored: true })

    // Unrelated entitlement ignored
    expect(
      await adapter.verifyNotification({
        rawBody: JSON.stringify({
          event: {
            type: 'INITIAL_PURCHASE',
            app_user_id: TOKEN,
            entitlement_ids: ['other_entitlement'],
            expiration_at_ms: NOW + 10_000,
          },
        }),
        signature: 'rc_hook',
      }),
    ).toEqual({ ignored: true })

    // INITIAL_PURCHASE grants
    expect(
      await adapter.verifyNotification({
        rawBody: JSON.stringify({
          event: {
            type: 'INITIAL_PURCHASE',
            app_user_id: TOKEN,
            entitlement_ids: ['shuriko_pro'],
            expiration_at_ms: NOW + 10_000,
          },
        }),
        signature: 'rc_hook',
      }),
    ).toEqual({
      provider: 'revenuecat',
      active: true,
      expiresAt: NOW + 10_000,
      billingAccountToken: TOKEN,
      eventType: 'INITIAL_PURCHASE',
    })

    // CANCELLATION preserves until expiry unless CUSTOMER_SUPPORT
    expect(
      await adapter.verifyNotification({
        rawBody: JSON.stringify({
          event: {
            type: 'CANCELLATION',
            app_user_id: TOKEN,
            entitlement_ids: ['shuriko_pro'],
            expiration_at_ms: NOW + 10_000,
          },
        }),
        signature: 'rc_hook',
      }),
    ).toMatchObject({ active: true, expiresAt: NOW + 10_000 })

    expect(
      await adapter.verifyNotification({
        rawBody: JSON.stringify({
          event: {
            type: 'CANCELLATION',
            cancel_reason: 'CUSTOMER_SUPPORT',
            app_user_id: TOKEN,
            entitlement_ids: ['shuriko_pro'],
            expiration_at_ms: NOW + 10_000,
          },
        }),
        signature: 'rc_hook',
      }),
    ).toMatchObject({ active: false, expiresAt: null })

    // EXPIRATION revokes immediately
    expect(
      await adapter.verifyNotification({
        rawBody: JSON.stringify({
          event: {
            type: 'EXPIRATION',
            app_user_id: TOKEN,
            entitlement_ids: ['shuriko_pro'],
          },
        }),
        signature: 'rc_hook',
      }),
    ).toMatchObject({ active: false, expiresAt: null, eventType: 'EXPIRATION' })
  })
})
