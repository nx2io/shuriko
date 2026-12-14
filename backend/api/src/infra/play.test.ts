// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { BillingUnavailable } from '../shared/billing'
import { GooglePlayVerifier, parseSubscriptionV2, StubPlayVerifier } from './play'

const NOW = Date.parse('2026-10-16T00:00:00Z')
const ACCOUNT = '11111111-1111-4111-8111-111111111111'

describe('infra/play', () => {
  test('parser accepts an active subscription and rejects an expired or lapsed one', () => {
    const active = parseSubscriptionV2(
      {
        subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
        lineItems: [{ productId: 'vpn.monthly', expiryTime: '2026-11-16T00:00:00Z' }],
      },
      'vpn.monthly',
      NOW,
    )
    expect(active.active).toBe(true)

    const expired = parseSubscriptionV2(
      {
        subscriptionState: 'SUBSCRIPTION_STATE_EXPIRED',
        lineItems: [{ productId: 'vpn.monthly', expiryTime: '2026-11-16T00:00:00Z' }],
      },
      'vpn.monthly',
      NOW,
    )
    expect(expired.active).toBe(false)

    const lapsed = parseSubscriptionV2(
      {
        subscriptionState: 'SUBSCRIPTION_STATE_CANCELED',
        lineItems: [{ productId: 'vpn.monthly', expiryTime: '2026-10-01T00:00:00Z' }],
      },
      'vpn.monthly',
      NOW,
    )
    expect(lapsed.active).toBe(false)

    const wrongProduct = parseSubscriptionV2(
      {
        subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
        lineItems: [{ productId: 'other.plan', expiryTime: '2026-11-16T00:00:00Z' }],
      },
      'vpn.monthly',
      NOW,
    )
    expect(wrongProduct.active).toBe(false)
  })

  test('StubPlayVerifier handles dev-valid, dev-expired, and unknown tokens', async () => {
    const stub = new StubPlayVerifier(() => NOW)
    expect(
      await stub.verify({
        packageName: 'dev.shuriko.vpn',
        productId: 'vpn_monthly',
        purchaseToken: 'dev-valid',
      }),
    ).toEqual({
      active: true,
      expiresAt: NOW + 30 * 86_400_000,
      obfuscatedAccountId: null,
    })
    expect(
      await stub.verify({
        packageName: 'dev.shuriko.vpn',
        productId: 'vpn_monthly',
        purchaseToken: 'dev-expired',
      }),
    ).toEqual({
      active: false,
      expiresAt: NOW - 1000,
      obfuscatedAccountId: null,
    })
    expect(
      await stub.verify({
        packageName: 'dev.shuriko.vpn',
        productId: 'vpn_monthly',
        purchaseToken: 'unknown',
      }),
    ).toBeNull()
  })

  test('GooglePlayVerifier acknowledges only pending subscriptions and maps 404/500 responses', async () => {
    const calls: string[] = []
    const subscription = {
      subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
      externalAccountIdentifiers: { obfuscatedExternalAccountId: ACCOUNT },
      lineItems: [{ productId: 'vpn_monthly', expiryTime: '2026-11-16T00:00:00Z' }],
    }
    const fetchImpl = (async (url: string | URL, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      calls.push(`${method} ${url.toString()}`)
      if (url.toString().endsWith(':acknowledge')) {
        return new Response('{}', { status: 200 })
      }
      return Response.json(subscription)
    }) as typeof fetch

    const verifier = new GooglePlayVerifier(
      async () => 'ya29.test',
      () => NOW,
      fetchImpl,
    )
    const pending = await verifier.verify({
      packageName: 'dev.shuriko.vpn',
      productId: 'vpn_monthly',
      purchaseToken: 'purchase-token',
    })
    expect(pending?.active).toBe(true)
    expect(pending?.obfuscatedAccountId).toBe(ACCOUNT)
    expect(calls.filter((call) => call.startsWith('POST'))).toHaveLength(1)

    calls.length = 0
    subscription.acknowledgementState = 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED'
    await verifier.verify({
      packageName: 'dev.shuriko.vpn',
      productId: 'vpn_monthly',
      purchaseToken: 'purchase-token',
    })
    expect(calls.some((call) => call.startsWith('POST'))).toBe(false)

    const missing = new GooglePlayVerifier(
      async () => 'ya29.test',
      () => NOW,
      (async () => new Response('not found', { status: 404 })) as unknown as typeof fetch,
    )
    expect(
      await missing.verify({
        packageName: 'dev.shuriko.vpn',
        productId: 'vpn_monthly',
        purchaseToken: 'missing',
      }),
    ).toBeNull()

    const failing = new GooglePlayVerifier(
      async () => 'ya29.test',
      () => NOW,
      (async (url: string | URL) =>
        url.toString().endsWith(':acknowledge')
          ? new Response('no', { status: 500 })
          : Response.json({
              ...subscription,
              acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
            })) as typeof fetch,
    )
    await expect(
      failing.verify({
        packageName: 'dev.shuriko.vpn',
        productId: 'vpn_monthly',
        purchaseToken: 'purchase-token',
      }),
    ).rejects.toBeInstanceOf(BillingUnavailable)
  })
})
