// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'
import Stripe from 'stripe'

import { StubRevenueCatVerifier } from '../../infra/revenuecat'
import { StubStripeVerifier } from '../../infra/stripe'
import { call, createSignedInAccount, createTestApi } from '../../testing'

describe('billing.controller', () => {
  test('dev billing sets paid and invalid Play purchase does not', async () => {
    const { app } = await createTestApi()
    const { token } = await createSignedInAccount(app, { email: 'bill@example.com' })

    const bad = await call(app, 'POST', '/v1/billing/play', {
      token,
      body: { productId: 'vpn.monthly', purchaseToken: 'nope' },
    })
    expect(bad.status).toBe(400)

    const paid = await call(app, 'POST', '/v1/billing/dev', {
      token,
      body: { days: 30 },
    })
    expect(paid.status).toBe(200)
    expect(((await paid.json()) as { plan: string }).plan).toBe('paid')

    const prod = await createTestApi({ appEnv: 'production' })
    expect((await call(prod.app, 'POST', '/v1/billing/dev', { body: { days: 1 } })).status).toBe(404)
  })

  test('revenuecat sync keeps a directly granted paid plan and status reports it', async () => {
    const { app, clock } = await createTestApi({
      env: { SESSION_TTL_SECONDS: String(120 * 24 * 3600) },
    })
    const { token } = await createSignedInAccount(app, { email: 'granted@example.com' })

    const granted = await call(app, 'POST', '/v1/billing/dev', {
      token,
      body: { days: 30 },
    })
    expect(granted.status).toBe(200)

    // RevenueCat has no subscription for this billing token (the stub verifier reports
    // inactive), exactly like a support-granted account whose providerExpiresAt stays empty.
    const synced = await call(app, 'POST', '/v1/billing/revenuecat/sync', { token })
    expect(synced.status).toBe(200)
    expect(await synced.json()).toMatchObject({ plan: 'paid' })

    const status = await call(app, 'GET', '/v1/billing/status', { token })
    expect(((await status.json()) as { plan: string }).plan).toBe('paid')

    // The grant lapses on its own date; a later sync must then report free again.
    clock.set(clock.now() + 31 * 86_400_000)
    const lapsed = await call(app, 'POST', '/v1/billing/revenuecat/sync', { token })
    expect(await lapsed.json()).toMatchObject({ plan: 'free' })
  })

  test('stripe checkout creates session, webhook verifies HMAC and activates/cancels Pro', async () => {
    const { app } = await createTestApi()
    const { token, account } = await createSignedInAccount(app, {
      email: 'stripe-user@example.com',
    })

    const checkoutRes = await call(app, 'POST', '/v1/billing/stripe/checkout', {
      token,
      body: {},
    })
    expect(checkoutRes.status).toBe(200)
    const checkoutData = (await checkoutRes.json()) as {
      sessionId: string
      checkoutUrl: string
    }
    expect(checkoutData.sessionId).toContain(account.id)
    expect(checkoutData.checkoutUrl).toContain('https://checkout.stripe.com')

    const eventPayload = JSON.stringify({
      id: 'evt_test_1',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: checkoutData.sessionId,
          client_reference_id: account.id,
          metadata: { accountId: account.id },
        },
      },
    })
    const badWebhook = await app.handle(
      new Request('http://vpn.local/v1/billing/stripe/webhook', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'stripe-signature': 't=12345,v1=deadbeef',
        },
        body: eventPayload,
      }),
    )
    expect(badWebhook.status).toBe(400)

    const validSig = await Stripe.webhooks.generateTestHeaderStringAsync({
      payload: eventPayload,
      secret: 'whsec_test_secret',
    })
    const okWebhook = await app.handle(
      new Request('http://vpn.local/v1/billing/stripe/webhook', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'stripe-signature': validSig,
        },
        body: eventPayload,
      }),
    )
    expect(okWebhook.status).toBe(200)
    expect(await okWebhook.json()).toMatchObject({ received: true, plan: 'paid' })

    const statusRes = await call(app, 'GET', '/v1/billing/status', { token })
    expect(statusRes.status).toBe(200)
    expect(((await statusRes.json()) as { plan: string }).plan).toBe('paid')

    const cancelPayload = JSON.stringify({
      id: 'evt_test_2',
      type: 'customer.subscription.deleted',
      data: { object: { id: 'sub_test_1', metadata: { accountId: account.id } } },
    })
    const cancelSig = await Stripe.webhooks.generateTestHeaderStringAsync({
      payload: cancelPayload,
      secret: 'whsec_test_secret',
    })
    const cancelWebhook = await app.handle(
      new Request('http://vpn.local/v1/billing/stripe/webhook', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'stripe-signature': cancelSig,
        },
        body: cancelPayload,
      }),
    )
    expect(cancelWebhook.status).toBe(200)

    const afterCancel = await call(app, 'GET', '/v1/billing/status', { token })
    expect(((await afterCancel.json()) as { plan: string }).plan).toBe('free')
  })

  test('play and stripe expiries do not clear each other', async () => {
    const { app } = await createTestApi()
    const { token, account } = await createSignedInAccount(app, {
      email: 'both-stores@example.com',
    })

    const play = await call(app, 'POST', '/v1/billing/play', {
      token,
      body: { productId: 'vpn_monthly', purchaseToken: 'dev-valid' },
    })
    expect(play.status).toBe(200)

    const cancelPayload = JSON.stringify({
      id: 'evt_play_survives',
      type: 'customer.subscription.deleted',
      data: { object: { id: 'sub_1', metadata: { accountId: account.id } } },
    })
    const cancelSig = await Stripe.webhooks.generateTestHeaderStringAsync({
      payload: cancelPayload,
      secret: 'whsec_test_secret',
    })
    const cancel = await app.handle(
      new Request('http://vpn.local/v1/billing/stripe/webhook', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'stripe-signature': cancelSig },
        body: cancelPayload,
      }),
    )
    expect(cancel.status).toBe(200)
    expect(((await (await call(app, 'GET', '/v1/billing/status', { token })).json()) as { plan: string }).plan).toBe('paid')

    const { token: stripeToken, account: stripeAccount } = await createSignedInAccount(app, {
      email: 'stripe-survives@example.com',
    })
    const paidPayload = JSON.stringify({
      id: 'evt_stripe_survives',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_test_keep',
          client_reference_id: stripeAccount.id,
          metadata: { accountId: stripeAccount.id },
        },
      },
    })
    const paidSig = await Stripe.webhooks.generateTestHeaderStringAsync({
      payload: paidPayload,
      secret: 'whsec_test_secret',
    })
    expect(
      (
        await app.handle(
          new Request('http://vpn.local/v1/billing/stripe/webhook', {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'stripe-signature': paidSig },
            body: paidPayload,
          }),
        )
      ).status,
    ).toBe(200)

    const expiredPlay = await call(app, 'POST', '/v1/billing/play', {
      token: stripeToken,
      body: { productId: 'vpn_monthly', purchaseToken: 'dev-expired' },
    })
    expect(expiredPlay.status).toBe(200)
    expect(((await (await call(app, 'GET', '/v1/billing/status', { token: stripeToken })).json()) as { plan: string }).plan).toBe('paid')
  })

  test('app store verify and notification update the matching account only without storing proofs', async () => {
    const { app, accounts, log } = await createTestApi()
    const { token, account } = await createSignedInAccount(app, { email: 'ios@example.com' })

    const status = await call(app, 'GET', '/v1/billing/status', { token })
    const body = (await status.json()) as { billingAccountToken: string }
    expect(body.billingAccountToken).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    )

    expect(
      (
        await call(app, 'POST', '/v1/billing/app-store', {
          token,
          body: { signedTransaction: 'not-a-transaction' },
        })
      ).status,
    ).toBe(400)

    const paid = await call(app, 'POST', '/v1/billing/app-store', {
      token,
      body: { signedTransaction: 'dev-valid' },
    })
    expect(paid.status).toBe(200)
    expect(((await paid.json()) as { plan: string }).plan).toBe('paid')

    expect(
      (
        await call(app, 'POST', '/v1/billing/app-store/notifications', {
          body: { signedPayload: 'forged-jws-not-accepted' },
        })
      ).status,
    ).toBe(400)

    const marker = `dev-valid:${body.billingAccountToken}`
    const notice = await call(app, 'POST', '/v1/billing/app-store/notifications', {
      body: { signedPayload: marker },
    })
    expect(notice.status).toBe(200)

    const stored = JSON.stringify(await accounts.findById(account.id))
    expect(stored).not.toContain('dev-valid')
    expect(stored).not.toContain(marker)
    expect(log.text()).not.toContain(marker)
  })

  test('play rtdn applies a stub notice and rejects a live notice without audience', async () => {
    const { app, accounts, log } = await createTestApi()
    const { token, account } = await createSignedInAccount(app, { email: 'rtdn@example.com' })
    const { billingAccountToken } = (await (
      await call(app, 'GET', '/v1/billing/status', { token })
    ).json()) as { billingAccountToken: string }

    const purchaseToken = 'play-token-do-not-store'
    const payload = {
      packageName: 'dev.shuriko.vpn',
      subscriptionNotification: { notificationType: 2, purchaseToken },
      obfuscatedExternalAccountId: billingAccountToken,
      subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
      lineItems: [{ productId: 'vpn_monthly', expiryTime: '2026-12-16T00:00:00Z' }],
    }
    const notice = await call(app, 'POST', '/v1/billing/play/rtdn', {
      body: { message: { data: Buffer.from(JSON.stringify(payload)).toString('base64') } },
    })
    expect(notice.status).toBe(200)
    expect(((await notice.json()) as { plan: string }).plan).toBe('paid')
    expect(JSON.stringify(await accounts.findById(account.id))).not.toContain(purchaseToken)
    expect(log.text()).not.toContain(purchaseToken)

    const live = await createTestApi({
      env: {
        PLAY_BILLING_MODE: 'live',
        PLAY_RTDN_AUDIENCE: 'https://api.example/v1/billing/play/rtdn',
      },
    })
    expect(
      (
        await call(live.app, 'POST', '/v1/billing/play/rtdn', {
          headers: { authorization: 'Bearer not-a-jwt' },
          body: { message: { data: Buffer.from('{}').toString('base64') } },
        })
      ).status,
    ).toBe(401)

    const noAudience = await createTestApi({ env: { PLAY_BILLING_MODE: 'live' } })
    expect(
      (
        await call(noAudience.app, 'POST', '/v1/billing/play/rtdn', {
          body: { message: { data: Buffer.from('{}').toString('base64') } },
        })
      ).status,
    ).toBe(401)
  })

  test('dynamic billing plans returns live pricing with computed yearly discount and no hardcoded fallback', async () => {
    const emptyApi = await createTestApi()
    const emptyRes = await call(emptyApi.app, 'GET', '/v1/billing/plans')
    expect(emptyRes.status).toBe(200)
    expect(await emptyRes.json()).toEqual({
      available: false,
      plans: [],
      discountPercent: null,
      freeMonthlyQuotaBytes: 5 * 1024 * 1024 * 1024,
    })

    const withPlans = await createTestApi({
      stripe: new StubStripeVerifier(
        () => Date.parse('2026-10-16T00:00:00Z'),
        'whsec_test_secret',
        [
          {
            id: 'price_monthly_live',
            interval: 'month',
            unitAmount: 500,
            currency: 'usd',
            formattedPrice: '$5.00',
          },
          {
            id: 'price_yearly_live',
            interval: 'year',
            unitAmount: 3600,
            currency: 'usd',
            formattedPrice: '$36.00',
            equivalentMonthlyFormatted: '$3.00',
          },
        ],
      ),
    })
    const plansRes = await call(withPlans.app, 'GET', '/v1/billing/plans')
    expect(plansRes.status).toBe(200)
    const catalog = (await plansRes.json()) as {
      available: boolean
      discountPercent: number | null
      plans: unknown[]
    }
    expect(catalog.available).toBe(true)
    expect(catalog.discountPercent).toBe(40)
    expect(catalog.plans).toHaveLength(2)

    const { token } = await createSignedInAccount(withPlans.app, {
      email: 'yearly-plan@example.com',
    })
    const yearlyCheckout = await call(withPlans.app, 'POST', '/v1/billing/stripe/checkout', {
      token,
      body: { interval: 'yearly' },
    })
    expect(yearlyCheckout.status).toBe(200)
    expect(((await yearlyCheckout.json()) as { sessionId: string }).sessionId).toContain('_yearly')
  })

  test('revenuecat web billing serves plans, creates opaque web purchase link, syncs managementUrl, and handles webhooks', async () => {
    const fixedNow = Date.parse('2026-10-16T00:00:00Z')
    const webApi = await createTestApi({
      revenuecat: new StubRevenueCatVerifier(() => fixedNow, 'rc_hook', 'shuriko_pro', {
        webPurchaseLinkUrl: 'https://pay.rev.cat/shuriko_paywall',
        plans: [
          {
            id: 'shuriko_web_monthly',
            packageId: '$rc_monthly',
            interval: 'month',
            unitAmount: 600,
            currency: 'usd',
            formattedPrice: '$6.00',
          },
          {
            id: 'shuriko_web_yearly',
            packageId: '$rc_annual',
            interval: 'year',
            unitAmount: 4800,
            currency: 'usd',
            formattedPrice: '$48.00',
            equivalentMonthlyFormatted: '$4.00',
          },
        ],
        subscriberStatus: {
          active: true,
          expiresAt: fixedNow + 30 * 86_400_000,
          productId: 'shuriko_web_yearly',
          managementUrl: 'https://billing.revenuecat.com/portal/tx_123',
        },
      }),
    })

    const catalog = (await (await call(webApi.app, 'GET', '/v1/billing/plans')).json()) as {
      available: boolean
      discountPercent: number | null
      plans: { interval: string; packageId?: string }[]
    }
    expect(catalog.available).toBe(true)
    expect(catalog.discountPercent).toBe(33)
    expect(catalog.plans.find((p) => p.interval === 'year')?.packageId).toBe('$rc_annual')

    const { token } = await createSignedInAccount(webApi.app, { email: 'web-billing@example.com' })
    const { billingAccountToken } = (await (
      await call(webApi.app, 'GET', '/v1/billing/status', { token })
    ).json()) as { billingAccountToken: string }

    const checkoutRes = await call(webApi.app, 'POST', '/v1/billing/web/checkout', {
      token,
      body: { interval: 'yearly', packageId: '$rc_annual' },
    })
    expect(checkoutRes.status).toBe(200)
    const checkoutBody = (await checkoutRes.json()) as {
      checkoutUrl: string
      provider: string
    }
    expect(checkoutBody.provider).toBe('revenuecat_web')
    expect(checkoutBody.checkoutUrl).toContain(
      `https://pay.rev.cat/shuriko_paywall/${billingAccountToken}`,
    )
    expect(checkoutBody.checkoutUrl).toContain('package_id=%24rc_annual')
    expect(checkoutBody.checkoutUrl).not.toContain('web-billing@example.com')

    const syncRes = await call(webApi.app, 'POST', '/v1/billing/revenuecat/sync', { token })
    expect(syncRes.status).toBe(200)
    expect(await syncRes.json()).toMatchObject({
      plan: 'paid',
      managementUrl: 'https://billing.revenuecat.com/portal/tx_123',
    })

    // Webhook rejects bad auth and accepts valid auth
    const badHook = await webApi.app.handle(
      new Request('http://vpn.local/v1/billing/revenuecat/webhook', {
        method: 'POST',
        headers: { authorization: 'Bearer wrong' },
        body: JSON.stringify({ event: { type: 'EXPIRATION', app_user_id: billingAccountToken } }),
      }),
    )
    expect(badHook.status).toBe(401)

    const okHook = await webApi.app.handle(
      new Request('http://vpn.local/v1/billing/revenuecat/webhook', {
        method: 'POST',
        headers: { authorization: 'Bearer rc_hook' },
        body: JSON.stringify({
          event: {
            type: 'EXPIRATION',
            app_user_id: billingAccountToken,
            entitlement_ids: ['shuriko_pro'],
          },
        }),
      }),
    )
    expect(okHook.status).toBe(200)
    expect(await okHook.json()).toMatchObject({ received: true, plan: 'free' })
  })

  test('landing paywall checkout session resolves without web login and syncs directly with RevenueCat', async () => {
    const fixedNow = Date.parse('2026-10-16T00:00:00Z')
    let subscriberActive = false

    const verifier = new StubRevenueCatVerifier(() => fixedNow, 'rc_hook', 'shuriko_pro', {
      subscriberStatus: { active: false, expiresAt: null },
    })
    verifier.verifySubscriber = async () =>
      subscriberActive
        ? {
            active: true,
            expiresAt: fixedNow + 30 * 86_400_000,
            productId: 'shuriko_web_yearly',
            managementUrl: 'https://billing.revenuecat.com/portal/landing_123',
          }
        : { active: false, expiresAt: null }

    const landingPayApi = await createTestApi({
      env: {
        PUBLIC_WEB_BASE_URL: 'https://shuriko.kyrazo.test',
        REVENUECAT_WEB_API_KEY: 'rcb_test_public_web_key',
        REVENUECAT_WEB_OFFERING_ID: 'default',
        REVENUECAT_WEB_CUSTOMER_PORTAL_URL: 'https://billing.revenuecat.com/portal/fallback',
      },
      revenuecat: verifier,
    })

    const { token } = await createSignedInAccount(landingPayApi.app, {
      email: 'landing-pay@example.com',
    })
    const { billingAccountToken } = (await (
      await call(landingPayApi.app, 'GET', '/v1/billing/status', { token })
    ).json()) as { billingAccountToken: string }

    const checkoutRes = await call(landingPayApi.app, 'POST', '/v1/billing/web/checkout', {
      token,
      body: { interval: 'yearly', packageId: '$rc_annual' },
    })
    expect(checkoutRes.status).toBe(200)
    const checkoutBody = (await checkoutRes.json()) as {
      checkoutUrl: string
      provider: string
    }
    const parsedUrl = new URL(checkoutBody.checkoutUrl)
    expect(parsedUrl.origin).toBe('https://shuriko.kyrazo.test')
    expect(parsedUrl.pathname).toBe('/checkout')
    const capabilityToken = parsedUrl.searchParams.get('session') ?? ''
    expect(capabilityToken.length).toBeGreaterThanOrEqual(24)
    expect(checkoutBody.checkoutUrl).not.toContain('landing-pay@example.com')

    const sessionRes = await call(
      landingPayApi.app,
      'GET',
      `/v1/billing/web/session/${encodeURIComponent(capabilityToken)}`,
    )
    expect(sessionRes.status).toBe(200)
    expect(await sessionRes.json()).toMatchObject({
      billingAccountToken,
      interval: 'yearly',
      packageId: '$rc_annual',
      plan: 'free',
      revenueCatWebApiKey: 'rcb_test_public_web_key',
      offeringId: 'default',
      entitlementId: 'shuriko_pro',
    })

    subscriberActive = true
    const completeRes = await call(
      landingPayApi.app,
      'POST',
      `/v1/billing/web/session/${encodeURIComponent(capabilityToken)}/complete`,
    )
    expect(completeRes.status).toBe(200)
    expect(await completeRes.json()).toMatchObject({
      plan: 'paid',
      accessExpiresAt: fixedNow + 30 * 86_400_000,
      managementUrl: 'https://billing.revenuecat.com/portal/landing_123',
    })

    const statusAfter = await call(landingPayApi.app, 'GET', '/v1/billing/status', { token })
    expect(((await statusAfter.json()) as { plan: string }).plan).toBe('paid')
  })

  test('enforces strict App Check on /v1/quota and /v1/quota/report for production Android guests', async () => {
    const strictVerifier = {
      async verify(token: string | null, options?: { strict?: boolean }) {
        if (!options?.strict) return true
        return token === 'valid-play-integrity-token'
      },
    }
    const prod = await createTestApi({
      appEnv: 'production',
      appCheck: strictVerifier,
      env: { APP_CHECK_ENFORCE: 'false', ADS_ENABLED: 'false' },
    })

    const { token } = await createSignedInAccount(prod.app, {
      guest: true,
      deviceId: 'a'.repeat(64),
      headers: {
        'x-client-platform': 'android',
        'x-firebase-appcheck': 'valid-play-integrity-token',
      },
    })

    expect(
      (
        await call(prod.app, 'GET', '/v1/quota', {
          token,
          headers: { 'x-client-platform': 'android' },
        })
      ).status,
    ).toBe(401)
    expect(
      (
        await call(prod.app, 'POST', '/v1/quota/report', {
          token,
          headers: { 'x-client-platform': 'android' },
          body: { deltaBytes: 1024 },
        })
      ).status,
    ).toBe(401)

    expect(
      (
        await call(prod.app, 'POST', '/v1/quota/report', {
          token,
          headers: {
            'x-client-platform': 'android',
            'x-firebase-appcheck': 'valid-play-integrity-token',
          },
          body: { deltaBytes: 1024 },
        })
      ).status,
    ).toBe(200)
  })
})
