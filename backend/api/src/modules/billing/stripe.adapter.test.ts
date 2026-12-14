// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'
import Stripe from 'stripe'

import { StubStripeVerifier } from '../../infra/stripe'
import { StripeBillingAdapter } from './stripe.adapter'

const NOW = Date.parse('2026-10-16T00:00:00Z')

describe('stripe.adapter', () => {
  test('adapts checkout, plans, and verified webhooks while returning null for verifyClient', async () => {
    const verifier = new StubStripeVerifier(() => NOW, 'whsec_test_secret', [
      {
        id: 'price_m',
        interval: 'month',
        unitAmount: 500,
        currency: 'usd',
        formattedPrice: '$5.00',
      },
    ])
    const adapter = new StripeBillingAdapter(verifier)

    expect(
      await adapter.verifyClient({
        kind: 'revenuecat',
        accountId: 'acc-1',
        billingAccountToken: '11111111-1111-4111-8111-111111111111',
      }),
    ).toBeNull()
    expect(await adapter.listPlans()).toHaveLength(1)
    expect(await adapter.startCheckout({ accountId: 'acc-1', interval: 'yearly' })).toMatchObject({
      sessionId: 'cs_test_acc-1_yearly',
    })

    const payload = JSON.stringify({
      id: 'evt_1',
      type: 'checkout.session.completed',
      data: { object: { id: 'cs_1', client_reference_id: 'acc-1', metadata: {} } },
    })
    const sig = await Stripe.webhooks.generateTestHeaderStringAsync({
      payload,
      secret: 'whsec_test_secret',
    })
    expect(await adapter.verifyNotification({ rawBody: payload, signature: sig })).toEqual({
      provider: 'stripe',
      accountId: 'acc-1',
      active: true,
      expiresAt: NOW + 30 * 86_400_000,
      eventType: 'checkout.session.completed',
    })
    expect(await adapter.verifyNotification({ rawBody: payload, signature: 'bad' })).toBeNull()
  })
})
