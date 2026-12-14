// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'
import Stripe from 'stripe'

import { decisionFromStripeEvent, StubStripeVerifier } from './stripe'

const NOW = Date.parse('2026-10-16T00:00:00Z')

describe('infra/stripe', () => {
  test('decisionFromStripeEvent maps checkout, invoice, subscription lifecycle, and ignored events', () => {
    const checkoutEvent = {
      type: 'checkout.session.completed',
      data: {
        object: {
          client_reference_id: 'acc-1',
          metadata: {},
          subscription: null,
        },
      },
    } as unknown as Stripe.Event
    expect(decisionFromStripeEvent(checkoutEvent, NOW)).toEqual({
      accountId: 'acc-1',
      active: true,
      expiresAt: NOW + 30 * 86_400_000,
      eventType: 'checkout.session.completed',
    })

    const subUpdated = {
      type: 'customer.subscription.updated',
      data: {
        object: {
          status: 'active',
          metadata: { accountId: 'acc-1' },
          items: { data: [{ current_period_end: Math.floor((NOW + 86_400_000) / 1000) }] },
        },
      },
    } as unknown as Stripe.Event
    expect(decisionFromStripeEvent(subUpdated, NOW)).toEqual({
      accountId: 'acc-1',
      active: true,
      expiresAt: NOW + 86_400_000,
      eventType: 'customer.subscription.updated',
    })

    const subDeleted = {
      type: 'customer.subscription.deleted',
      data: { object: { metadata: { accountId: 'acc-1' } } },
    } as unknown as Stripe.Event
    expect(decisionFromStripeEvent(subDeleted, NOW)).toEqual({
      accountId: 'acc-1',
      active: false,
      expiresAt: null,
      eventType: 'customer.subscription.deleted',
    })

    const invoiceFailed = {
      type: 'invoice.payment_failed',
      data: {
        object: {
          metadata: { accountId: 'acc-1' },
          lines: { data: [] },
        },
      },
    } as unknown as Stripe.Event
    expect(decisionFromStripeEvent(invoiceFailed, NOW)).toEqual({
      accountId: 'acc-1',
      active: false,
      expiresAt: null,
      eventType: 'invoice.payment_failed',
    })

    const ignored = {
      type: 'charge.succeeded',
      data: { object: {} },
    } as unknown as Stripe.Event
    expect(decisionFromStripeEvent(ignored, NOW)).toEqual({ ignored: true })
  })

  test('StubStripeVerifier creates checkout sessions, returns plans, and verifies HMAC webhooks', async () => {
    const stub = new StubStripeVerifier(() => NOW, 'whsec_test_secret', [
      {
        id: 'price_m',
        interval: 'month',
        unitAmount: 500,
        currency: 'usd',
        formattedPrice: '$5.00',
      },
    ])

    const yearly = await stub.createCheckoutSession({ accountId: 'acc-1', interval: 'yearly' })
    expect(yearly?.sessionId).toBe('cs_test_acc-1_yearly')
    expect(await stub.listPlans()).toHaveLength(1)

    const payload = JSON.stringify({
      id: 'evt_1',
      type: 'checkout.session.completed',
      data: { object: { id: 'cs_1', client_reference_id: 'acc-1', metadata: {} } },
    })
    const sig = await Stripe.webhooks.generateTestHeaderStringAsync({
      payload,
      secret: 'whsec_test_secret',
    })
    expect(await stub.verifyWebhook(payload, sig)).toMatchObject({
      accountId: 'acc-1',
      active: true,
    })
    expect(await stub.verifyWebhook(payload, 't=1,v1=deadbeef')).toBeNull()
    expect(await stub.verifyWebhook(payload, null)).toBeNull()
  })
})
