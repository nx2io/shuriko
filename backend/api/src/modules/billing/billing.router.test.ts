// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'
import Stripe from 'stripe'

import { call, createTestApi } from '../../testing'

describe('billing.router', () => {
  test('preserves rawBody on text webhook routes for Stripe HMAC verification and checks auth gates', async () => {
    const { app } = await createTestApi()

    expect((await call(app, 'GET', '/v1/billing/status')).status).toBe(401)
    expect((await call(app, 'GET', '/v1/quota')).status).toBe(401)
    expect((await call(app, 'POST', '/v1/quota/report', { body: { deltaBytes: 1 } })).status).toBe(
      401,
    )
    expect((await call(app, 'GET', '/v1/billing/web/session/short')).status).toBe(400)

    // Stripe webhook with valid HMAC over raw text body with whitespace formatting
    const rawBody = '{\n  "id": "evt_raw",\n  "type": "charge.succeeded",\n  "data": {"object": {}}\n}'
    const sig = await Stripe.webhooks.generateTestHeaderStringAsync({
      payload: rawBody,
      secret: 'whsec_test_secret',
    })
    const res = await app.handle(
      new Request('http://vpn.local/v1/billing/stripe/webhook', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'stripe-signature': sig,
        },
        body: rawBody,
      }),
    )
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ received: true, ignored: true })
  })
})
