import { beforeAll, describe, expect, test } from 'bun:test'

import { decodeInfo, finalizeToken, prepareAndBlind, verifyToken } from '@vpn/token'
import type { Auth } from 'firebase-admin/auth'
import type { Firestore } from 'firebase-admin/firestore'
import Stripe from 'stripe'

import { loadConfig } from './config'
import { DenyAppCheck } from './infra/app-check'
import { accountToDocument, documentToAccount, FirestoreAccounts } from './infra/firestore'
import { FirebaseIdentity } from './infra/identity'
import { parseRemoteConfig } from './infra/limits'
import { parseSubscriptionV2 } from './infra/play'
import { RedisKv } from './infra/redis'
import { signSsv, splitSsvQuery } from './infra/ssv'
import { DuplicateEmail } from './infra/store'
import { Logger } from './shared/log'
import { call, createTestApi } from './testing'

const password = 'correct-horse'
let fx: Awaited<ReturnType<typeof createTestApi>>

beforeAll(async () => {
  fx = await createTestApi()
})

async function signup(email = 'ada@example.com') {
  // A distinct address keeps each case under the shared signup rate limit.
  const response = await call(fx.app, 'POST', '/v1/accounts', {
    body: { email, password },
    headers: { 'x-forwarded-for': email },
  })
  expect(response.status).toBe(201)
  return response.json() as Promise<{
    token: string
    account: { id: string; plan: string; accessExpiresAt: number | null }
  }>
}

describe('accounts', () => {
  test('signs up, logs in, rejects a bad password, and deletes the account', async () => {
    const created = await signup('ada@example.com')
    expect(created.account.plan).toBe('free')
    const bad = await call(fx.app, 'POST', '/v1/sessions', {
      body: { email: 'ada@example.com', password: 'wrong-password' },
    })
    expect(bad.status).toBe(401)
    const missing = await call(fx.app, 'POST', '/v1/sessions', {
      body: { email: 'missing@example.com', password },
    })
    expect(missing.status).toBe(401)
    expect(await missing.json()).toEqual({ error: 'invalid_credentials' })
    const login = await call(fx.app, 'POST', '/v1/sessions', {
      body: { email: 'Ada@Example.com', password },
    })
    expect(login.status).toBe(200)
    const session = (await login.json()) as { token: string }
    const removed = await call(fx.app, 'DELETE', '/v1/account', {
      token: session.token,
      body: { password },
    })
    expect(removed.status).toBe(200)
    expect(await fx.accounts.findByEmail('ada@example.com')).toBeNull()
    const again = await call(fx.app, 'GET', '/v1/servers', {
      token: session.token,
    })
    expect(again.status).toBe(401)
  })

  test('rejects a short password without echoing it', async () => {
    const response = await call(fx.app, 'POST', '/v1/accounts', {
      body: { email: 'a@b.co', password: 'short' },
    })
    expect(response.status).toBe(400)
    expect(await response.text()).not.toContain('short')
  })

  test('creates a guest account, earns ad access, upgrades to email/password, and deletes passwordlessly when guest', async () => {
    const guestRes = await call(fx.app, 'POST', '/v1/accounts/guest', {
      headers: { 'x-forwarded-for': 'guest-ip-1' },
    })
    expect(guestRes.status).toBe(201)
    const guest = (await guestRes.json()) as {
      token: string
      account: { id: string; plan: string; accessExpiresAt: number | null; isGuest: boolean }
    }
    expect(guest.account.plan).toBe('free')
    expect(guest.account.isGuest).toBe(true)

    // Guest can obtain a direct ad-free blind-token grant within the 2 GB monthly free tier
    const disabledNonceRes = await call(fx.app, 'POST', '/v1/ads/nonce', {
      token: guest.token,
    })
    expect(disabledNonceRes.status).toBe(503)
    const grantRes = await call(fx.app, 'POST', '/v1/tokens/grant', {
      token: guest.token,
      body: {},
    })
    expect(grantRes.status).toBe(200)

    // Guest can upgrade to a full email/password account while preserving account ID
    // without persisting exact free-grant timestamps onto accounts/{id}
    const upgradeRes = await call(fx.app, 'POST', '/v1/accounts/upgrade', {
      token: guest.token,
      headers: { 'x-forwarded-for': 'guest-upgrade-ip-1' },
      body: { email: 'upgraded-guest@example.com', password },
    })
    expect(upgradeRes.status).toBe(200)
    const upgraded = (await upgradeRes.json()) as {
      token: string
      account: { id: string; plan: string; accessExpiresAt: number | null; isGuest: boolean }
    }
    expect(upgraded.account.id).toBe(guest.account.id)
    expect(upgraded.account.isGuest).toBe(false)
    expect(upgraded.account.accessExpiresAt).toBeNull()

    // Upgraded account can now sign in with email and password
    const loginRes = await call(fx.app, 'POST', '/v1/sessions', {
      body: { email: 'upgraded-guest@example.com', password },
    })
    expect(loginRes.status).toBe(200)

    // Second guest can be deleted without providing a password
    const guest2Res = await call(fx.app, 'POST', '/v1/accounts/guest', {
      headers: { 'x-forwarded-for': 'guest-ip-2' },
    })
    expect(guest2Res.status).toBe(201)
    const guest2 = (await guest2Res.json()) as { token: string; account: { id: string } }
    const deleteGuest2 = await call(fx.app, 'DELETE', '/v1/account', {
      token: guest2.token,
    })
    expect(deleteGuest2.status).toBe(200)
    expect(await fx.accounts.findById(guest2.account.id)).toBeNull()
  })

  test('supports web account deletion requests via email ticket or password-verified immediate erasure', async () => {
    const { token, account } = await signup('web-delete@example.com')

    // 1. Email-only request logs a 72h ticket without deleting the account immediately
    const ticketRes = await call(fx.app, 'POST', '/v1/accounts/deletion-request', {
      headers: { 'x-forwarded-for': 'web-del-ip-1' },
      body: {
        email: 'Web-Delete@Example.com',
        scope: 'both',
        reason: 'Uninstalled app',
      },
    })
    expect(ticketRes.status).toBe(202)
    const ticketBody = (await ticketRes.json()) as {
      ok: boolean
      ticketId: string
      status: string
      accountDeleted: boolean
    }
    expect(ticketBody.ok).toBe(true)
    expect(ticketBody.ticketId).toMatch(/^DEL-[0-9A-F]{8}$/)
    expect(ticketBody.status).toBe('received')
    expect(ticketBody.accountDeleted).toBe(false)
    expect(await fx.accounts.findById(account.id)).not.toBeNull()

    // 2. Wrong password returns 401 invalid_credentials
    const badPwdRes = await call(fx.app, 'POST', '/v1/accounts/deletion-request', {
      headers: { 'x-forwarded-for': 'web-del-ip-2' },
      body: {
        email: 'web-delete@example.com',
        password: 'wrong-password-123',
      },
    })
    expect(badPwdRes.status).toBe(401)

    // 3. Valid password immediately deletes the account and revokes active sessions
    const instantRes = await call(fx.app, 'POST', '/v1/accounts/deletion-request', {
      headers: { 'x-forwarded-for': 'web-del-ip-3' },
      body: {
        email: 'web-delete@example.com',
        password,
      },
    })
    expect(instantRes.status).toBe(200)
    const instantBody = (await instantRes.json()) as {
      ok: boolean
      ticketId: string
      status: string
      accountDeleted: boolean
    }
    expect(instantBody.ok).toBe(true)
    expect(instantBody.status).toBe('deleted_immediately')
    expect(instantBody.accountDeleted).toBe(true)
    expect(await fx.accounts.findById(account.id)).toBeNull()

    const afterDelete = await call(fx.app, 'GET', '/v1/servers', { token })
    expect(afterDelete.status).toBe(401)
  })
})

describe('billing', () => {
  test('parser accepts an active subscription and rejects an expired one', () => {
    const now = Date.parse('2026-10-16T00:00:00Z')
    const active = parseSubscriptionV2(
      {
        subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
        lineItems: [
          {
            productId: 'vpn.monthly',
            expiryTime: '2026-11-16T00:00:00Z',
          },
        ],
      },
      'vpn.monthly',
      now,
    )
    expect(active.active).toBe(true)
    const expired = parseSubscriptionV2(
      {
        subscriptionState: 'SUBSCRIPTION_STATE_EXPIRED',
        lineItems: [
          {
            productId: 'vpn.monthly',
            expiryTime: '2026-11-16T00:00:00Z',
          },
        ],
      },
      'vpn.monthly',
      now,
    )
    expect(expired.active).toBe(false)
    const lapsed = parseSubscriptionV2(
      {
        subscriptionState: 'SUBSCRIPTION_STATE_CANCELED',
        lineItems: [
          {
            productId: 'vpn.monthly',
            expiryTime: '2026-10-01T00:00:00Z',
          },
        ],
      },
      'vpn.monthly',
      now,
    )
    expect(lapsed.active).toBe(false)
  })

  test('dev billing sets paid and an invalid purchase does not', async () => {
    const { token } = await signup('bill@example.com')
    const bad = await call(fx.app, 'POST', '/v1/billing/play', {
      token,
      body: { productId: 'vpn.monthly', purchaseToken: 'nope' },
    })
    expect(bad.status).toBe(400)
    const paid = await call(fx.app, 'POST', '/v1/billing/dev', {
      token,
      body: { days: 30 },
    })
    expect(paid.status).toBe(200)
    expect(((await paid.json()) as { plan: string }).plan).toBe('paid')
  })

  test('stripe checkout creates session, webhook verifies HMAC and activates/cancels Pro', async () => {
    const { token, account } = await signup('stripe-user@example.com')

    // 1. Create Stripe Checkout session
    const checkoutRes = await call(fx.app, 'POST', '/v1/billing/stripe/checkout', {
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

    // 2. Reject invalid Stripe webhook signature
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
    const badWebhook = await fx.app.handle(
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

    // 3. Valid Stripe webhook activates Pro
    const validSig = await Stripe.webhooks.generateTestHeaderStringAsync({
      payload: eventPayload,
      secret: 'whsec_test_secret',
    })
    const okWebhook = await fx.app.handle(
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
    const webhookBody = (await okWebhook.json()) as {
      received: boolean
      plan: string
    }
    expect(webhookBody.received).toBe(true)
    expect(webhookBody.plan).toBe('paid')

    // 4. Client polls /v1/billing/status and sees paid entitlement
    const statusRes = await call(fx.app, 'GET', '/v1/billing/status', {
      token,
    })
    expect(statusRes.status).toBe(200)
    expect(((await statusRes.json()) as { plan: string }).plan).toBe('paid')

    // 5. Subscription deletion webhook reverts account to free
    const cancelPayload = JSON.stringify({
      id: 'evt_test_2',
      type: 'customer.subscription.deleted',
      data: {
        object: {
          id: 'sub_test_1',
          metadata: { accountId: account.id },
        },
      },
    })
    const cancelSig = await Stripe.webhooks.generateTestHeaderStringAsync({
      payload: cancelPayload,
      secret: 'whsec_test_secret',
    })
    const cancelWebhook = await fx.app.handle(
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

    const afterCancel = await call(fx.app, 'GET', '/v1/billing/status', {
      token,
    })
    expect(((await afterCancel.json()) as { plan: string }).plan).toBe('free')
  })

  test('play and stripe expiries do not clear each other', async () => {
    const { token, account } = await signup('both-stores@example.com')
    const play = await call(fx.app, 'POST', '/v1/billing/play', {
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
    const cancel = await fx.app.handle(
      new Request('http://vpn.local/v1/billing/stripe/webhook', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'stripe-signature': cancelSig,
        },
        body: cancelPayload,
      }),
    )
    expect(cancel.status).toBe(200)
    const stillPaid = await call(fx.app, 'GET', '/v1/billing/status', { token })
    expect(((await stillPaid.json()) as { plan: string }).plan).toBe('paid')

    const { token: stripeToken, account: stripeAccount } = await signup(
      'stripe-survives@example.com',
    )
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
        await fx.app.handle(
          new Request('http://vpn.local/v1/billing/stripe/webhook', {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'stripe-signature': paidSig,
            },
            body: paidPayload,
          }),
        )
      ).status,
    ).toBe(200)
    const expiredPlay = await call(fx.app, 'POST', '/v1/billing/play', {
      token: stripeToken,
      body: { productId: 'vpn_monthly', purchaseToken: 'dev-expired' },
    })
    expect(expiredPlay.status).toBe(200)
    const kept = await call(fx.app, 'GET', '/v1/billing/status', {
      token: stripeToken,
    })
    expect(((await kept.json()) as { plan: string }).plan).toBe('paid')
  })

  test('app store verify and notification update the matching account only', async () => {
    const { token, account } = await signup('ios@example.com')
    const status = await call(fx.app, 'GET', '/v1/billing/status', { token })
    const body = (await status.json()) as { billingAccountToken: string }
    expect(body.billingAccountToken).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    )
    const bad = await call(fx.app, 'POST', '/v1/billing/app-store', {
      token,
      body: { signedTransaction: 'not-a-transaction' },
    })
    expect(bad.status).toBe(400)
    const paid = await call(fx.app, 'POST', '/v1/billing/app-store', {
      token,
      body: { signedTransaction: 'dev-valid' },
    })
    expect(paid.status).toBe(200)
    expect(((await paid.json()) as { plan: string }).plan).toBe('paid')

    const forged = await call(fx.app, 'POST', '/v1/billing/app-store/notifications', {
      body: { signedPayload: 'forged-jws-not-accepted' },
    })
    expect(forged.status).toBe(400)
    const marker = `dev-valid:${body.billingAccountToken}`
    const notice = await call(fx.app, 'POST', '/v1/billing/app-store/notifications', {
      body: { signedPayload: marker },
    })
    expect(notice.status).toBe(200)
    const stored = JSON.stringify(await fx.accounts.findById(account.id))
    expect(stored).not.toContain('dev-valid')
    expect(stored).not.toContain(marker)
    expect(fx.log.text()).not.toContain(marker)
  })

  test('play rtdn applies a stub notice and rejects a live notice without audience', async () => {
    const { token, account } = await signup('rtdn@example.com')
    const status = await call(fx.app, 'GET', '/v1/billing/status', { token })
    const { billingAccountToken } = (await status.json()) as {
      billingAccountToken: string
    }
    const purchaseToken = 'play-token-do-not-store'
    const payload = {
      packageName: 'dev.shuriko.vpn',
      subscriptionNotification: { notificationType: 2, purchaseToken },
      obfuscatedExternalAccountId: billingAccountToken,
      subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
      lineItems: [{ productId: 'vpn_monthly', expiryTime: '2026-12-16T00:00:00Z' }],
    }
    const notice = await call(fx.app, 'POST', '/v1/billing/play/rtdn', {
      body: {
        message: {
          data: Buffer.from(JSON.stringify(payload)).toString('base64'),
        },
      },
    })
    expect(notice.status).toBe(200)
    expect(((await notice.json()) as { plan: string }).plan).toBe('paid')
    const stored = JSON.stringify(await fx.accounts.findById(account.id))
    expect(stored).not.toContain(purchaseToken)
    expect(fx.log.text()).not.toContain(purchaseToken)

    const live = await createTestApi({
      env: {
        PLAY_BILLING_MODE: 'live',
        PLAY_RTDN_AUDIENCE: 'https://api.example/v1/billing/play/rtdn',
      },
    })
    const rejected = await call(live.app, 'POST', '/v1/billing/play/rtdn', {
      headers: { authorization: 'Bearer not-a-jwt' },
      body: { message: { data: Buffer.from('{}').toString('base64') } },
    })
    expect(rejected.status).toBe(401)
    const noAudience = await createTestApi({
      env: { PLAY_BILLING_MODE: 'live' },
    })
    const blocked = await call(noAudience.app, 'POST', '/v1/billing/play/rtdn', {
      body: { message: { data: Buffer.from('{}').toString('base64') } },
    })
    expect(blocked.status).toBe(401)
  })
})

describe('ads and tokens', () => {
  test('ad-free default grants free blind token directly, enforces 2 GB hard cap, and resets on UTC month rollover', async () => {
    const local = await createTestApi()
    expect(local.config.adsEnabled).toBe(false)
    const created = await call(local.app, 'POST', '/v1/accounts', {
      body: { email: 'adfree-quota@example.com', password },
    })
    const { token } = (await created.json()) as { token: string }

    // Ad endpoints return 503 ads_disabled while ADS_ENABLED=false
    const nonceRes = await call(local.app, 'POST', '/v1/ads/nonce', { token })
    expect(nonceRes.status).toBe(503)
    expect(await nonceRes.json()).toEqual({ error: 'ads_disabled' })

    // Direct free grant succeeds without an ad nonce
    const grantRes = await call(local.app, 'POST', '/v1/tokens/grant', {
      token,
      body: {},
    })
    expect(grantRes.status).toBe(200)

    // Report 2 GiB usage -> quota is exceeded
    const reportRes = await call(local.app, 'POST', '/v1/quota/report', {
      token,
      body: { deltaBytes: 2 * 1024 * 1024 * 1024 },
    })
    expect(reportRes.status).toBe(200)
    const quota = (await reportRes.json()) as {
      month: string
      usedBytes: number
      limitBytes: number
      remainingBytes: number
      exceeded: boolean
      resetsAt: number
    }
    expect(quota.month).toBe('2026-10')
    expect(quota.usedBytes).toBe(2 * 1024 * 1024 * 1024)
    expect(quota.remainingBytes).toBe(0)
    expect(quota.exceeded).toBe(true)

    // Next grant is blocked with 403 quota_exceeded
    const blockedGrant = await call(local.app, 'POST', '/v1/tokens/grant', {
      token,
      body: {},
    })
    expect(blockedGrant.status).toBe(403)
    const blockedBody = (await blockedGrant.json()) as {
      error: string
      quota: { exceeded: boolean }
    }
    expect(blockedBody.error).toBe('quota_exceeded')
    expect(blockedBody.quota.exceeded).toBe(true)

    // Advancing clock into next UTC month resets quota and allows connecting again
    local.clock.set(Date.parse('2026-11-01T00:00:01Z'))
    const afterReset = await call(local.app, 'GET', '/v1/quota', { token })
    expect(afterReset.status).toBe(200)
    const resetQuota = (await afterReset.json()) as {
      month: string
      usedBytes: number
      exceeded: boolean
    }
    expect(resetQuota.month).toBe('2026-11')
    expect(resetQuota.usedBytes).toBe(0)
    expect(resetQuota.exceeded).toBe(false)

    const freshGrant = await call(local.app, 'POST', '/v1/tokens/grant', {
      token,
      body: {},
    })
    expect(freshGrant.status).toBe(200)
  })

  test('dynamic billing plans returns live pricing with computed yearly discount and no hardcoded fallback', async () => {
    // Without live plans configured, returns available=false and empty list (no fake fallback)
    const emptyRes = await call(fx.app, 'GET', '/v1/billing/plans')
    expect(emptyRes.status).toBe(200)
    expect(await emptyRes.json()).toEqual({
      available: false,
      plans: [],
      discountPercent: null,
      freeMonthlyQuotaBytes: 2 * 1024 * 1024 * 1024,
    })

    // With live Stripe plans, computes dynamic yearly discount and routes yearly checkout
    const { StubStripeVerifier } = await import('./infra/stripe')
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
      plans: { interval: string; formattedPrice: string }[]
    }
    expect(catalog.available).toBe(true)
    expect(catalog.discountPercent).toBe(40)
    expect(catalog.plans).toHaveLength(2)

    const created = await call(withPlans.app, 'POST', '/v1/accounts', {
      body: { email: 'yearly-plan@example.com', password },
    })
    const { token } = (await created.json()) as { token: string }
    const yearlyCheckout = await call(withPlans.app, 'POST', '/v1/billing/stripe/checkout', {
      token,
      body: { interval: 'yearly' },
    })
    expect(yearlyCheckout.status).toBe(200)
    expect(((await yearlyCheckout.json()) as { sessionId: string }).sessionId).toContain('_yearly')
  })

  test('revenuecat web billing serves plans, creates opaque web purchase link, and syncs managementUrl', async () => {
    const { StubRevenueCatVerifier } = await import('./infra/revenuecat')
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

    const plansRes = await call(webApi.app, 'GET', '/v1/billing/plans')
    expect(plansRes.status).toBe(200)
    const catalog = (await plansRes.json()) as {
      available: boolean
      discountPercent: number | null
      plans: { id: string; packageId?: string; interval: string }[]
    }
    expect(catalog.available).toBe(true)
    expect(catalog.discountPercent).toBe(33)
    expect(catalog.plans.find((p) => p.interval === 'year')?.packageId).toBe('$rc_annual')

    const created = await call(webApi.app, 'POST', '/v1/accounts', {
      body: { email: 'web-billing@example.com', password },
    })
    const { token } = (await created.json()) as { token: string }

    const statusBefore = await call(webApi.app, 'GET', '/v1/billing/status', { token })
    const { billingAccountToken } = (await statusBefore.json()) as {
      billingAccountToken: string
    }

    const checkoutRes = await call(webApi.app, 'POST', '/v1/billing/web/checkout', {
      token,
      body: { interval: 'yearly', packageId: '$rc_annual' },
    })
    expect(checkoutRes.status).toBe(200)
    const checkoutBody = (await checkoutRes.json()) as {
      sessionId: string
      checkoutUrl: string
      provider: string
    }
    expect(checkoutBody.provider).toBe('revenuecat_web')
    expect(checkoutBody.checkoutUrl).toContain(
      `https://pay.rev.cat/shuriko_paywall/${billingAccountToken}`,
    )
    expect(checkoutBody.checkoutUrl).toContain('package_id=%24rc_annual')
    // Never leak user email in Web Purchase Link
    expect(checkoutBody.checkoutUrl).not.toContain('web-billing@example.com')

    const syncRes = await call(webApi.app, 'POST', '/v1/billing/revenuecat/sync', { token })
    expect(syncRes.status).toBe(200)
    const synced = (await syncRes.json()) as {
      plan: string
      managementUrl?: string
    }
    expect(synced.plan).toBe('paid')
    expect(synced.managementUrl).toBe('https://billing.revenuecat.com/portal/tx_123')
  })

  test('landing paywall checkout session resolves without web login and syncs directly with RevenueCat', async () => {
    const { StubRevenueCatVerifier } = await import('./infra/revenuecat')
    const fixedNow = Date.parse('2026-10-16T00:00:00Z')
    let subscriberActive = false

    const verifier = new StubRevenueCatVerifier(() => fixedNow, 'rc_hook', 'shuriko_pro', {
      subscriberStatus: {
        active: false,
        expiresAt: null,
      },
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

    const created = await call(landingPayApi.app, 'POST', '/v1/accounts', {
      body: { email: 'landing-pay@example.com', password },
    })
    const { token } = (await created.json()) as { token: string }
    const statusBefore = await call(landingPayApi.app, 'GET', '/v1/billing/status', { token })
    const { billingAccountToken } = (await statusBefore.json()) as {
      billingAccountToken: string
    }

    const checkoutRes = await call(landingPayApi.app, 'POST', '/v1/billing/web/checkout', {
      token,
      body: { interval: 'yearly', packageId: '$rc_annual' },
    })
    expect(checkoutRes.status).toBe(200)
    const checkoutBody = (await checkoutRes.json()) as {
      sessionId: string
      checkoutUrl: string
      provider: string
    }
    expect(checkoutBody.provider).toBe('revenuecat_web')
    const parsedUrl = new URL(checkoutBody.checkoutUrl)
    expect(parsedUrl.origin).toBe('https://shuriko.kyrazo.test')
    expect(parsedUrl.pathname).toBe('/checkout')
    const capabilityToken = parsedUrl.searchParams.get('session') ?? ''
    expect(capabilityToken.length).toBeGreaterThanOrEqual(24)
    expect(checkoutBody.checkoutUrl).not.toContain('landing-pay@example.com')

    // Landing page fetches session state without web login
    const sessionRes = await call(
      landingPayApi.app,
      'GET',
      `/v1/billing/web/session/${encodeURIComponent(capabilityToken)}`,
    )
    expect(sessionRes.status).toBe(200)
    const sessionJson = (await sessionRes.json()) as {
      billingAccountToken: string
      interval: string
      packageId?: string
      plan: string
      revenueCatWebApiKey: string
      offeringId?: string
      entitlementId: string
    }
    expect(sessionJson.billingAccountToken).toBe(billingAccountToken)
    expect(sessionJson.interval).toBe('yearly')
    expect(sessionJson.packageId).toBe('$rc_annual')
    expect(sessionJson.plan).toBe('free')
    expect(sessionJson.revenueCatWebApiKey).toBe('rcb_test_public_web_key')
    expect(sessionJson.offeringId).toBe('default')
    expect(sessionJson.entitlementId).toBe('shuriko_pro')

    // Simulate RevenueCat purchase completing, then landing page posts completion
    subscriberActive = true
    const completeRes = await call(
      landingPayApi.app,
      'POST',
      `/v1/billing/web/session/${encodeURIComponent(capabilityToken)}/complete`,
    )
    expect(completeRes.status).toBe(200)
    const completeJson = (await completeRes.json()) as {
      plan: string
      accessExpiresAt: number | null
      managementUrl?: string | null
    }
    expect(completeJson.plan).toBe('paid')
    expect(completeJson.accessExpiresAt).toBe(fixedNow + 30 * 86_400_000)
    expect(completeJson.managementUrl).toBe('https://billing.revenuecat.com/portal/landing_123')

    // Desktop account is now paid
    const statusAfter = await call(landingPayApi.app, 'GET', '/v1/billing/status', { token })
    expect(((await statusAfter.json()) as { plan: string }).plan).toBe('paid')
  })

  test('when ADS_ENABLED=true, free grant requires an earned nonce and refuses a second grant', async () => {
    const adApi = await createTestApi({ env: { ADS_ENABLED: 'true', ADS_MODE: 'stub' } })
    const created = await call(adApi.app, 'POST', '/v1/accounts', {
      body: { email: 'free@example.com', password },
    })
    const { token } = (await created.json()) as { token: string }
    const early = await call(adApi.app, 'POST', '/v1/tokens/grant', {
      token,
      body: {},
    })
    expect(early.status).toBe(403)
    const nonceResponse = await call(adApi.app, 'POST', '/v1/ads/nonce', {
      token,
    })
    const { nonce } = (await nonceResponse.json()) as { nonce: string }
    const pending = await call(adApi.app, 'GET', `/v1/ads/nonce/${nonce}`, {
      token,
    })
    expect(((await pending.json()) as { status: string }).status).toBe('pending')
    await call(adApi.app, 'POST', '/v1/ads/dev-earn', {
      token,
      body: { nonce },
    })
    const grant = await call(adApi.app, 'POST', '/v1/tokens/grant', {
      token,
      body: { nonce },
    })
    expect(grant.status).toBe(200)
    const again = await call(adApi.app, 'POST', '/v1/tokens/grant', {
      token,
      body: { nonce },
    })
    expect(again.status).toBe(409)
    const blocked = await call(adApi.app, 'POST', '/v1/ads/nonce', { token })
    expect(blocked.status).toBe(409)
  })

  test('paid grant needs no nonce and the signature verifies', async () => {
    const { token } = await signup('paid@example.com')
    await call(fx.app, 'POST', '/v1/billing/dev', { token, body: {} })
    const grantResponse = await call(fx.app, 'POST', '/v1/tokens/grant', {
      token,
      body: {},
    })
    expect(grantResponse.status).toBe(200)
    const grant = (await grantResponse.json()) as {
      grantId: string
      info: string
      publicKey: string
    }
    const info = new Uint8Array(Buffer.from(grant.info, 'base64'))
    expect(decodeInfo(info).tier).toBe('paid')
    const message = crypto.getRandomValues(new Uint8Array(32))
    const blinded = await prepareAndBlind(fx.publicKey, message, info)
    const signed = await call(fx.app, 'POST', '/v1/tokens/sign', {
      token,
      body: {
        grantId: grant.grantId,
        blindedMsg: Buffer.from(blinded.blindedMsg).toString('base64'),
      },
    })
    expect(signed.status).toBe(200)
    const { blindSig } = (await signed.json()) as { blindSig: string }
    const signature = await finalizeToken(
      fx.publicKey,
      new Uint8Array(Buffer.from(blindSig, 'base64')),
      blinded.inv,
    )
    expect(await verifyToken(fx.publicKey, signature, blinded.prepared, info)).toBe(true)
    const stored = [...(await fx.kv.values()), ...(await fx.accounts.values())].join('\n')
    expect(stored).not.toContain(Buffer.from(blinded.prepared).toString('base64'))
    expect(stored).not.toContain(blindSig)
    expect(await fx.kv.get(`grant:${grant.grantId}`)).toBeNull()
  }, 20_000)

  test('two tokens minted in the same UTC slot share identical info bytes and avoid exact account timestamps', async () => {
    const slotSeconds = 6 * 3600
    const local = await createTestApi({
      env: { TOKEN_EXP_SLOT_SECONDS: String(slotSeconds) },
    })
    const slotStartMs = Date.UTC(2026, 10, 15, 6, 0, 0)

    local.clock.set(slotStartMs + 12_000)
    const userA = (await (
      await call(local.app, 'POST', '/v1/accounts', {
        body: { email: 'slot-a@example.com', password },
        headers: { 'x-forwarded-for': '198.51.100.11' },
      })
    ).json()) as { token: string; account: { id: string } }
    const grantARes = await call(local.app, 'POST', '/v1/tokens/grant', {
      token: userA.token,
      body: {},
    })
    expect(grantARes.status).toBe(200)
    const grantA = (await grantARes.json()) as { grantId: string; info: string }

    // Sign userA's grant immediately (within GRANT_TTL) and verify /v1/tokens/sign emits no log
    const infoBytesA = new Uint8Array(Buffer.from(grantA.info, 'base64'))
    const blindedA = await prepareAndBlind(
      local.publicKey,
      crypto.getRandomValues(new Uint8Array(32)),
      infoBytesA,
    )
    const signA = await call(local.app, 'POST', '/v1/tokens/sign', {
      token: userA.token,
      body: {
        grantId: grantA.grantId,
        blindedMsg: Buffer.from(blindedA.blindedMsg).toString('base64'),
      },
    })
    expect(signA.status).toBe(200)
    expect(local.log.text()).not.toContain('/v1/tokens/sign')

    // Advance almost 5 hours within the same 6-hour UTC slot
    local.clock.set(slotStartMs + 4 * 3600 * 1000 + 51 * 60 * 1000 + 37_000)
    const userB = (await (
      await call(local.app, 'POST', '/v1/accounts', {
        body: { email: 'slot-b@example.com', password },
        headers: { 'x-forwarded-for': '198.51.100.22' },
      })
    ).json()) as { token: string; account: { id: string } }
    const grantBRes = await call(local.app, 'POST', '/v1/tokens/grant', {
      token: userB.token,
      body: {},
    })
    expect(grantBRes.status).toBe(200)
    const grantB = (await grantBRes.json()) as { grantId: string; info: string }

    // Byte-for-byte identical info across both free tokens in the same slot
    expect(grantA.info).toBe(grantB.info)
    const decodedFree = decodeInfo(new Uint8Array(Buffer.from(grantA.info, 'base64')))
    expect(decodedFree.exp % slotSeconds).toBe(0)

    // Free grants must not persist exact session/grant timestamps on accounts/{id}
    const storedA = await local.accounts.findById(userA.account.id)
    const storedB = await local.accounts.findById(userB.account.id)
    expect(storedA?.accessExpiresAt).toBeNull()
    expect(storedB?.accessExpiresAt).toBeNull()

    // Paid tokens minted at different times in the same UTC slot also share identical info bytes
    local.clock.set(slotStartMs + 60_000)
    await call(local.app, 'POST', '/v1/billing/dev', { token: userA.token, body: { days: 30 } })
    const paidGrantA = (await (
      await call(local.app, 'POST', '/v1/tokens/grant', { token: userA.token, body: {} })
    ).json()) as { info: string }

    local.clock.set(slotStartMs + 3 * 3600 * 1000 + 9_000)
    await call(local.app, 'POST', '/v1/billing/dev', { token: userB.token, body: { days: 30 } })
    const paidGrantB = (await (
      await call(local.app, 'POST', '/v1/tokens/grant', { token: userB.token, body: {} })
    ).json()) as { info: string }

    expect(paidGrantA.info).toBe(paidGrantB.info)
    expect(
      decodeInfo(new Uint8Array(Buffer.from(paidGrantA.info, 'base64'))).exp % slotSeconds,
    ).toBe(0)
  }, 20_000)

  test('consumes grant atomically before signing and prevents wrong-account burn or concurrent double-sign', async () => {
    const local = await createTestApi()
    const owner = (await (
      await call(local.app, 'POST', '/v1/accounts', {
        body: { email: 'grant-owner@example.com', password },
        headers: { 'x-forwarded-for': '198.51.100.31' },
      })
    ).json()) as { token: string; account: { id: string } }
    const intruder = (await (
      await call(local.app, 'POST', '/v1/accounts', {
        body: { email: 'grant-intruder@example.com', password },
        headers: { 'x-forwarded-for': '198.51.100.32' },
      })
    ).json()) as { token: string; account: { id: string } }

    const grantRes = await call(local.app, 'POST', '/v1/tokens/grant', {
      token: owner.token,
      body: {},
    })
    expect(grantRes.status).toBe(200)
    const grant = (await grantRes.json()) as { grantId: string; info: string }
    const infoBytes = new Uint8Array(Buffer.from(grant.info, 'base64'))
    const blinded1 = await prepareAndBlind(
      local.publicKey,
      crypto.getRandomValues(new Uint8Array(32)),
      infoBytes,
    )
    const blinded2 = await prepareAndBlind(
      local.publicKey,
      crypto.getRandomValues(new Uint8Array(32)),
      infoBytes,
    )

    // Wrong account cannot consume or burn the owner's grant.
    const wrongAccountRes = await call(local.app, 'POST', '/v1/tokens/sign', {
      token: intruder.token,
      body: {
        grantId: grant.grantId,
        blindedMsg: Buffer.from(blinded1.blindedMsg).toString('base64'),
      },
    })
    expect(wrongAccountRes.status).toBe(400)
    expect(await wrongAccountRes.json()).toEqual({ error: 'invalid_grant' })
    expect(await local.kv.get(`grant:${grant.grantId}`)).not.toBeNull()

    // Two concurrent sign requests with the same grantId: only one succeeds.
    const [first, second] = await Promise.all([
      call(local.app, 'POST', '/v1/tokens/sign', {
        token: owner.token,
        body: {
          grantId: grant.grantId,
          blindedMsg: Buffer.from(blinded1.blindedMsg).toString('base64'),
        },
      }),
      call(local.app, 'POST', '/v1/tokens/sign', {
        token: owner.token,
        body: {
          grantId: grant.grantId,
          blindedMsg: Buffer.from(blinded2.blindedMsg).toString('base64'),
        },
      }),
    ])
    const statuses = [first.status, second.status].sort((a, b) => a - b)
    expect(statuses).toEqual([200, 400])
    expect(await local.kv.get(`grant:${grant.grantId}`)).toBeNull()

    // RedisKv issues an atomic Lua EVAL compare-and-delete checking accountId.
    const sent: { command: string; args: string[] }[] = []
    const redisKv = new RedisKv('redis://127.0.0.1:6379', {
      log: new Logger(),
      createClient: () => ({
        send: async (command: string, args: string[]) => {
          sent.push({ command, args })
          return JSON.stringify({ accountId: 'acc-1', info: grant.info })
        },
      }),
    })
    const consumed = await redisKv.getDelIfFieldEquals('grant:abc', 'accountId', 'acc-1')
    expect(consumed).toBe(JSON.stringify({ accountId: 'acc-1', info: grant.info }))
    expect(sent).toHaveLength(1)
    expect(sent[0]?.command).toBe('EVAL')
    expect(sent[0]?.args[1]).toBe('1')
    expect(sent[0]?.args[2]).toBe('grant:abc')
    expect(sent[0]?.args[3]).toBe('accountId')
    expect(sent[0]?.args[4]).toBe('acc-1')
  }, 20_000)

  test('ssv marks a nonce earned once and keeps the account id off the nonce', async () => {
    const key = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
      'sign',
      'verify',
    ])
    const verifier = new (await import('./infra/ssv')).KeyedAdVerifier(
      async () => new Map([['7', key.publicKey]]),
    )
    const local = await createTestApi({
      ads: verifier,
      env: { ADS_ENABLED: 'true', ADS_MODE: 'stub' },
    })
    const created = await call(local.app, 'POST', '/v1/accounts', {
      body: { email: 'ad@example.com', password },
    })
    const { token, account } = (await created.json()) as {
      token: string
      account: { id: string }
    }
    const { nonce } = (await (
      await call(local.app, 'POST', '/v1/ads/nonce', { token })
    ).json()) as { nonce: string }
    const content = `ad_network=test&custom_data=${encodeURIComponent(nonce)}&transaction_id=tx-1`
    const signature = encodeURIComponent(await signSsv(key.privateKey, content))
    const query = `${content}&signature=${signature}&key_id=7`
    const response = await call(local.app, 'GET', `/v1/ads/ssv?${query}`)
    expect(response.status).toBe(200)
    const duplicate = await call(local.app, 'GET', `/v1/ads/ssv?${query}`)
    expect(((await duplicate.json()) as { status: string }).status).toBe('duplicate')
    const bad = await call(local.app, 'GET', `/v1/ads/ssv?${content}&signature=AAAA&key_id=7`)
    expect(bad.status).toBe(400)
    expect(splitSsvQuery(query)?.customData).toBe(nonce)
    expect(await local.kv.get(`nonce:${nonce}`)).toBe('earned')
    const nonceKeys = await local.kv.keys('nonce:')
    expect(nonceKeys.some((key) => key.includes(account.id))).toBe(false)

    // AdMob Console "Verify URL" test ping (without custom_data) succeeds when ECDSA signature is valid
    const pingContent =
      'ad_network=test&reward_amount=360&reward_item=minutes&transaction_id=tx-verify-ping'
    const pingSig = encodeURIComponent(await signSsv(key.privateKey, pingContent))
    const pingRes = await call(
      local.app,
      'GET',
      `/v1/ads/ssv?${pingContent}&signature=${pingSig}&key_id=7`,
    )
    expect(pingRes.status).toBe(200)
    expect(await pingRes.json()).toEqual({ status: 'ok' })
  })

  test('allows ad reward renewal within the final 15 minutes and resets to 6 hours from grant', async () => {
    const local = await createTestApi({ env: { ADS_ENABLED: 'true', ADS_MODE: 'stub' } })
    const created = await call(local.app, 'POST', '/v1/accounts', {
      body: { email: 'renew@example.com', password },
    })
    const { token } = (await created.json()) as { token: string }
    const t0 = local.clock.now()

    // Initial 6-hour reward grant
    const { nonce: firstNonce } = (await (
      await call(local.app, 'POST', '/v1/ads/nonce', { token })
    ).json()) as { nonce: string }
    await call(local.app, 'POST', '/v1/ads/dev-earn', {
      token,
      body: { nonce: firstNonce },
    })
    const firstGrantRes = await call(local.app, 'POST', '/v1/tokens/grant', {
      token,
      body: { nonce: firstNonce },
    })
    expect(firstGrantRes.status).toBe(200)
    const firstGrant = (await firstGrantRes.json()) as {
      rewardStartedAt: number
      expiresAt: number
    }
    expect(firstGrant.rewardStartedAt).toBe(t0)
    expect(firstGrant.expiresAt).toBe(t0 + 21_600 * 1000)

    // 1 hour before expiry (outside 15-minute window) -> still blocked with 409
    local.clock.set(t0 + (21_600 - 3600) * 1000)
    const tooEarly = await call(local.app, 'POST', '/v1/ads/nonce', {
      token,
    })
    expect(tooEarly.status).toBe(409)

    // 10 minutes before expiry (inside 15-minute WARN_SOON window) -> allowed to renew
    const renewTime = t0 + (21_600 - 600) * 1000
    local.clock.set(renewTime)
    const renewNonceRes = await call(local.app, 'POST', '/v1/ads/nonce', {
      token,
    })
    expect(renewNonceRes.status).toBe(200)
    const { nonce: renewNonce } = (await renewNonceRes.json()) as {
      nonce: string
    }
    await call(local.app, 'POST', '/v1/ads/dev-earn', {
      token,
      body: { nonce: renewNonce },
    })
    const polled = await call(local.app, 'GET', `/v1/ads/nonce/${renewNonce}`, { token })
    expect(await polled.json()).toEqual({
      status: 'earned',
      rewardStartedAt: renewTime,
    })

    const secondGrantRes = await call(local.app, 'POST', '/v1/tokens/grant', {
      token,
      body: { nonce: renewNonce },
    })
    expect(secondGrantRes.status).toBe(200)
    const secondGrant = (await secondGrantRes.json()) as {
      rewardStartedAt: number
      expiresAt: number
    }
    expect(secondGrant.rewardStartedAt).toBe(renewTime)
    const expectedQuantizedMs =
      Math.ceil((Math.floor(renewTime / 1000) + 21_600) / 21_600) * 21_600 * 1000
    expect(secondGrant.expiresAt).toBe(expectedQuantizedMs)
  })

  test('supports no-fill fallback grant and active-window token recovery when local token is lost', async () => {
    const local = await createTestApi({ env: { ADS_ENABLED: 'true', ADS_MODE: 'stub' } })
    const created = await call(local.app, 'POST', '/v1/accounts/guest', {
      headers: { 'x-forwarded-for': 'nofill-guest-ip' },
    })
    expect(created.status).toBe(201)
    const { token } = (await created.json()) as { token: string }
    const t0 = local.clock.now()

    // 1. Request ad nonce, then report AdMob no-fill and claim fallback grant
    const nonceRes = await call(local.app, 'POST', '/v1/ads/nonce', { token })
    expect(nonceRes.status).toBe(200)
    const { nonce } = (await nonceRes.json()) as { nonce: string }

    const noFillRes = await call(local.app, 'POST', '/v1/ads/no-fill', {
      token,
      body: { nonce },
    })
    expect(noFillRes.status).toBe(200)

    const grantRes = await call(local.app, 'POST', '/v1/tokens/grant', {
      token,
      body: { nonce, noFill: true },
    })
    expect(grantRes.status).toBe(200)
    const grant = (await grantRes.json()) as {
      grantId: string
      rewardStartedAt: number
      expiresAt: number
    }
    expect(grant.expiresAt).toBe(t0 + 21_600 * 1000)

    // 2. If client loses local blind token while server window is still active, recover=true re-issues a grant
    local.clock.set(t0 + 1800 * 1000)
    const recoverRes = await call(local.app, 'POST', '/v1/tokens/grant', {
      token,
      body: { recover: true },
    })
    expect(recoverRes.status).toBe(200)
    const recovered = (await recoverRes.json()) as {
      grantId: string
      expiresAt: number
    }
    expect(recovered.grantId).not.toBe(grant.grantId)
    expect(recovered.expiresAt).toBe(grant.expiresAt)
  })

  test('bypasses SSV polling and grant check only when ADS_SSV_BYPASS=true while keeping window and auth guards', async () => {
    // Default (ADS_SSV_BYPASS unset/false): issued nonce stays pending and grant returns 403
    const strictApi = await createTestApi({
      appEnv: 'production',
      env: { ADS_ENABLED: 'true', ADS_MODE: 'live' },
    })
    expect(strictApi.config.adsSsvBypass).toBe(false)
    const strictGuestRes = await call(strictApi.app, 'POST', '/v1/accounts/guest', {
      headers: { 'x-forwarded-for': 'strict-guest-ip' },
    })
    const strictGuest = (await strictGuestRes.json()) as { token: string }
    const strictNonceRes = await call(strictApi.app, 'POST', '/v1/ads/nonce', {
      token: strictGuest.token,
    })
    const { nonce: strictNonce } = (await strictNonceRes.json()) as { nonce: string }
    const strictStatus = await call(strictApi.app, 'GET', `/v1/ads/nonce/${strictNonce}`, {
      token: strictGuest.token,
    })
    expect((await strictStatus.json()) as { status: string }).toEqual({ status: 'pending' })
    const strictGrant = await call(strictApi.app, 'POST', '/v1/tokens/grant', {
      token: strictGuest.token,
      body: { nonce: strictNonce },
    })
    expect(strictGrant.status).toBe(403)

    // Production MUST reject ADS_SSV_BYPASS=true
    expect(() =>
      loadConfig({
        APP_ENV: 'production',
        TOKEN_SIGNING_KEY_PEM: '-----BEGIN PRIVATE KEY-----\nA\n-----END PRIVATE KEY-----',
        PLAY_BILLING_MODE: 'live',
        ADS_ENABLED: 'true',
        ADS_MODE: 'live',
        ADS_SSV_BYPASS: 'TRUE',
        GOOGLE_SERVICE_ACCOUNT: '{}',
        APP_CHECK_PROJECT_NUMBER: '123',
        REDIS_URL: 'redis://127.0.0.1:6379',
        FIREBASE_PROJECT_ID: 'vpn-test',
        FIREBASE_API_KEY: 'test-web-api-key',
        NODE_SECRET: 'production-node-secret-must-be-long',
      }),
    ).toThrow('ADS_SSV_BYPASS=true is refused in production')
    expect(loadConfig({ ADS_SSV_BYPASS: '1' }).adsSsvBypass).toBe(true)
    const bypassApi = await createTestApi({
      appEnv: 'development',
      env: { ADS_ENABLED: 'true', ADS_MODE: 'stub', ADS_SSV_BYPASS: 'true' },
    })
    expect(bypassApi.config.adsSsvBypass).toBe(true)
    const guestRes = await call(bypassApi.app, 'POST', '/v1/accounts/guest', {
      headers: { 'x-forwarded-for': 'bypass-guest-ip' },
    })
    expect(guestRes.status).toBe(201)
    const { token } = (await guestRes.json()) as { token: string }

    const nonceRes = await call(bypassApi.app, 'POST', '/v1/ads/nonce', { token })
    expect(nonceRes.status).toBe(200)
    const { nonce } = (await nonceRes.json()) as { nonce: string }

    const polled = await call(bypassApi.app, 'GET', `/v1/ads/nonce/${nonce}`, { token })
    expect(polled.status).toBe(200)
    const polledBody = (await polled.json()) as { status: string; rewardStartedAt?: number }
    expect(polledBody.status).toBe('earned')
    expect(polledBody.rewardStartedAt).toBe(bypassApi.clock.now())

    const grantRes = await call(bypassApi.app, 'POST', '/v1/tokens/grant', {
      token,
      body: { nonce },
    })
    expect(grantRes.status).toBe(200)
    expect(await bypassApi.kv.get(`nonce:${nonce}`)).toBeNull()

    // Second nonce or grant inside the active 6-hour window is still blocked with 409 window_active
    const blockedNonceRes = await call(bypassApi.app, 'POST', '/v1/ads/nonce', { token })
    expect(blockedNonceRes.status).toBe(409)

    // Unauthenticated requests are still rejected
    const unauthGrant = await call(bypassApi.app, 'POST', '/v1/tokens/grant', {
      body: { nonce },
    })
    expect(unauthGrant.status).toBe(401)
  })
})

describe('directory', () => {
  test('free accounts see only free nodes and a node secret cannot read accounts', async () => {
    const { token } = await signup('dir@example.com')
    const heartbeat = {
      nodeId: 'fra-1',
      region: 'eu',
      country: 'DE',
      hostname: 'fra.example',
      port: 51820,
      publicKey: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
      load: 10,
      activePeers: 3,
      freeTier: true,
      agentUrl: 'http://fra.example:8443',
    }
    const denied = await call(fx.app, 'POST', '/v1/internal/nodes/heartbeat', {
      body: heartbeat,
    })
    expect(denied.status).toBe(401)
    const ok = await call(fx.app, 'POST', '/v1/internal/nodes/heartbeat', {
      token: 'dev-node-secret',
      body: heartbeat,
    })
    expect(ok.status).toBe(200)
    await call(fx.app, 'POST', '/v1/internal/nodes/heartbeat', {
      token: 'dev-node-secret',
      body: { ...heartbeat, nodeId: 'paid-1', freeTier: false, load: 1 },
    })
    const listed = await call(fx.app, 'GET', '/v1/servers', { token })
    const body = (await listed.json()) as { servers: { id: string }[] }
    expect(body.servers.map((server) => server.id)).toEqual(['fra-1'])
  })
})

describe('guards', () => {
  test('production config refuses stubs and dev routes 404', async () => {
    expect(() =>
      loadConfig({
        APP_ENV: 'production',
        TOKEN_SIGNING_KEY_PEM: '-----BEGIN PRIVATE KEY-----\nA\n-----END PRIVATE KEY-----',
        PLAY_BILLING_MODE: 'stub',
        ADS_MODE: 'stub',
      }),
    ).toThrow('production refuses stub billing or ads')
    const prod = await createTestApi({
      appEnv: 'production',
      appCheck: new DenyAppCheck(),
      env: { ADS_ENABLED: 'true', ADS_MODE: 'live' },
    })
    const hidden = await call(prod.app, 'POST', '/v1/ads/dev-earn', {
      body: { nonce: 'x'.repeat(20) },
    })
    expect(hidden.status).toBe(404)
    const blocked = await call(prod.app, 'POST', '/v1/accounts', {
      body: { email: 'p@example.com', password },
    })
    expect(blocked.status).toBe(401)
  })

  test('production argon2id uses 64 MiB and three iterations', () => {
    const config = loadConfig({
      APP_ENV: 'production',
      TOKEN_SIGNING_KEY_PEM: '-----BEGIN PRIVATE KEY-----\nA\n-----END PRIVATE KEY-----',
      PLAY_BILLING_MODE: 'live',
      ADS_MODE: 'live',
      GOOGLE_SERVICE_ACCOUNT: '{}',
      APP_CHECK_PROJECT_NUMBER: '123',
      REDIS_URL: 'redis://127.0.0.1:6379',
      FIREBASE_PROJECT_ID: 'vpn-test',
      FIREBASE_API_KEY: 'test-web-api-key',
      NODE_SECRET: 'production-node-secret-must-be-long',
    })
    expect(config.argon2).toEqual({ memoryCost: 65_536, timeCost: 3 })
  })

  test('production accepts app store live on its own and refuses a live mode without keys', () => {
    const base = {
      APP_ENV: 'production',
      TOKEN_SIGNING_KEY_PEM: '-----BEGIN PRIVATE KEY-----\nA\n-----END PRIVATE KEY-----',
      ADS_MODE: 'live',
      GOOGLE_SERVICE_ACCOUNT: '{}',
      APP_CHECK_PROJECT_NUMBER: '123',
      REDIS_URL: 'redis://127.0.0.1:6379',
      FIREBASE_PROJECT_ID: 'vpn-test',
      FIREBASE_API_KEY: 'test-web-api-key',
      NODE_SECRET: 'production-node-secret-must-be-long',
      PLAY_BILLING_MODE: 'stub',
      STRIPE_BILLING_MODE: 'stub',
      APP_STORE_BILLING_MODE: 'live',
    }
    expect(() => loadConfig(base)).toThrow('APPLE_PRIVATE_KEY')
    const config = loadConfig({
      ...base,
      APPLE_BUNDLE_ID: 'dev.shuriko.vpn',
      APPLE_ISSUER_ID: 'issuer',
      APPLE_KEY_ID: 'KEY123',
      APPLE_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\nA\n-----END PRIVATE KEY-----',
    })
    expect(config.appStoreMode).toBe('live')
    expect(config.playMode).toBe('stub')
    expect(config.stripeMode).toBe('stub')
  })

  test('production runtime refuses to boot with the committed test signing key modulus', async () => {
    const { assertProductionSigningKey } = await import('./runtime')
    const { publicModulusFingerprint, TEST_SIGNING_KEY_MODULUS_SHA256 } = await import('@vpn/token')
    const { loadTestSigningKey } = await import('@vpn/token/test-key')
    const testPair = await loadTestSigningKey()

    expect(await publicModulusFingerprint(testPair.privateKey)).toBe(
      TEST_SIGNING_KEY_MODULUS_SHA256,
    )
    expect(await publicModulusFingerprint(testPair.publicKey)).toBe(TEST_SIGNING_KEY_MODULUS_SHA256)

    await expect(assertProductionSigningKey('production', testPair.privateKey)).rejects.toThrow(
      'committed test signing key',
    )

    // Development mode is still permitted to use the test key.
    await expect(
      assertProductionSigningKey('development', testPair.privateKey),
    ).resolves.toBeUndefined()

    // A distinct RSA key modulus is accepted in production.
    const freshPair = await crypto.subtle.generateKey(
      {
        name: 'RSA-PSS',
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: 'SHA-384',
      },
      true,
      ['sign', 'verify'],
    )
    await expect(
      assertProductionSigningKey('production', freshPair.privateKey),
    ).resolves.toBeUndefined()
  })

  test('clientIp and clientBucket use the rightmost trusted X-Forwarded-For hop', async () => {
    const { clientBucket, clientIp } = await import('./shared/http')
    const reqA = new Request('http://api.local/v1/sessions', {
      headers: { 'x-forwarded-for': '198.51.100.1, 203.0.113.42' },
    })
    const reqB = new Request('http://api.local/v1/sessions', {
      headers: { 'x-forwarded-for': '198.51.100.99, 203.0.113.42' },
    })
    expect(clientIp(reqA)).toBe('203.0.113.42')
    expect(clientIp(reqB)).toBe('203.0.113.42')
    expect(clientBucket(reqA, 'salt')).toBe(clientBucket(reqB, 'salt'))
  })

  test('normalizes single-line escaped PEM and service account JSON from container env vars', async () => {
    const { importPrivateKeyPem } = await import('@vpn/token')
    const { parseServiceAccount, readServiceAccount } = await import('./infra/google')
    const testPem = await Bun.file(
      new URL('../../../packages/token/testdata/signing-key.pem', import.meta.url),
    ).text()
    const singleLineQuotedPem = `"${testPem.trim().replace(/\n/g, '\\n')}"`

    const config = loadConfig({
      APP_ENV: '"production"',
      TOKEN_SIGNING_KEY_PEM: singleLineQuotedPem,
      STRIPE_BILLING_MODE: 'live',
      STRIPE_SECRET_KEY: ' "sk_live_test" ',
      STRIPE_WEBHOOK_SECRET: 'whsec_test',
      STRIPE_PRICE_ID: 'price_test',
      ADS_MODE: 'live',
      GOOGLE_SERVICE_ACCOUNT: `"{\\"project_id\\":\\"vpn-prod\\",\\"client_email\\":\\"api@vpn-prod.iam.gserviceaccount.com\\",\\"private_key\\":\\"${testPem.trim().replace(/\n/g, '\\\\n')}\\"}"`,
      APP_CHECK_PROJECT_NUMBER: '123456',
      REDIS_URL: ' "redis://127.0.0.1:6379" ',
      FIREBASE_PROJECT_ID: 'vpn-prod',
      FIREBASE_API_KEY: 'web-key',
      NODE_SECRET: 'production-node-secret-must-be-long',
    })

    expect(config.appEnv).toBe('production')
    expect(config.redisUrl).toBe('redis://127.0.0.1:6379')
    expect(config.stripeSecretKey).toBe('sk_live_test')
    expect(config.signingKeyPem).toContain('-----BEGIN PRIVATE KEY-----\n')
    expect(config.signingKeyPem).not.toContain('\\n')

    const importedKey = await importPrivateKeyPem(singleLineQuotedPem)
    expect(importedKey.type).toBe('private')

    const sa = await readServiceAccount(config.serviceAccountJson!)
    expect(sa.projectId).toBe('vpn-prod')
    expect(sa.clientEmail).toBe('api@vpn-prod.iam.gserviceaccount.com')
    expect(sa.privateKey).toContain('-----BEGIN PRIVATE KEY-----\n')
    expect(sa.privateKey).not.toContain('\\n')

    // Also accepts service account JSON where raw newlines appear inside private_key
    const rawNewlineJson = `{"project_id":"vpn-prod","client_email":"api@vpn-prod.iam.gserviceaccount.com","private_key":"${testPem.trim()}"}`
    const parsedRaw = parseServiceAccount(rawNewlineJson)
    expect(parsedRaw.privateKey).toContain('-----BEGIN PRIVATE KEY-----\n')
  })

  test('root package.json and api.Dockerfile define start entrypoints for Railpack and Docker', async () => {
    const rootPkg = (await Bun.file(new URL('../../../package.json', import.meta.url)).json()) as {
      scripts?: Record<string, string>
    }
    expect(rootPkg.scripts?.start).toBe('bun run backend/api/src/index.ts')

    const apiPkg = (await Bun.file(new URL('../package.json', import.meta.url)).json()) as {
      main?: string
      scripts?: Record<string, string>
    }
    expect(apiPkg.main).toBe('src/index.ts')
    expect(apiPkg.scripts?.start).toBe('bun run src/index.ts')

    const dockerfile = await Bun.file(
      new URL('../../../infra/docker/dockerfiles/api.Dockerfile', import.meta.url),
    ).text()
    expect(dockerfile).toContain('COPY backend/node-agent/package.json')
    expect(dockerfile).toContain('COPY web/landing/package.json')
    expect(dockerfile).not.toContain('web/strategy')
    expect(dockerfile).toContain('CMD ["bun", "run", "src/index.ts"]')
  })

  test('openapi paths are the routes the server implements', async () => {
    const spec = (await Bun.file(new URL('../openapi.json', import.meta.url)).json()) as {
      paths: Record<string, unknown>
    }
    const glob = new Bun.Glob('modules/**/*.router.ts')
    let source = ''
    for await (const file of glob.scan({ cwd: import.meta.dir })) {
      source += await Bun.file(`${import.meta.dir}/${file}`).text()
    }
    const paths = Object.keys(spec.paths)
    expect(paths.length).toBeGreaterThan(10)
    for (const path of paths) {
      expect(source).toContain(path.replace('/v1/ads/nonce/{id}', '/v1/ads/nonce/:id'))
    }
  })

  test('swagger serves interactive UI and complete OpenAPI spec for all routes', async () => {
    const { app } = await createTestApi()
    const staticSpec = (await Bun.file(new URL('../openapi.json', import.meta.url)).json()) as {
      paths: Record<string, Record<string, unknown>>
    }

    const uiRes = await call(app, 'GET', '/swagger')
    expect(uiRes.status).toBe(200)
    expect(uiRes.headers.get('content-type')).toContain('text/html')

    const specRes = await call(app, 'GET', '/swagger/json')
    expect(specRes.status).toBe(200)
    const liveSpec = (await specRes.json()) as {
      openapi: string
      info: { title: string; version: string }
      paths: Record<
        string,
        Record<
          string,
          {
            tags?: string[]
            parameters?: { name: string; in: string }[]
            requestBody?: unknown
            responses?: Record<string, unknown>
          }
        >
      >
      components?: { securitySchemes?: Record<string, unknown> }
    }

    expect(liveSpec.openapi).toStartWith('3.0.')
    expect(liveSpec.info.title).toBe('VPN control plane')
    expect(Object.keys(liveSpec.components?.securitySchemes ?? {})).toEqual(
      expect.arrayContaining(['bearerAuth', 'appCheck', 'nodeSecret', 'googleOidc']),
    )

    for (const [path, methods] of Object.entries(staticSpec.paths)) {
      expect(liveSpec.paths[path]).toBeDefined()
      for (const method of Object.keys(methods)) {
        const operation = liveSpec.paths[path]?.[method]
        expect(operation).toBeDefined()
        expect(operation?.tags?.length).toBeGreaterThan(0)
        expect(Object.keys(operation?.responses ?? {}).length).toBeGreaterThan(0)
      }
    }
  })

  test('remote config falls back when a value is missing', () => {
    expect(
      parseRemoteConfig(
        {
          parameters: {
            reward_seconds: { defaultValue: { value: '60' } },
          },
        },
        {
          rewardSeconds: 21_600,
          paidTokenCapSeconds: 86_400,
          freeMonthlyQuotaBytes: 2 * 1024 * 1024 * 1024,
        },
      ),
    ).toEqual({
      rewardSeconds: 60,
      paidTokenCapSeconds: 86_400,
      freeMonthlyQuotaBytes: 2 * 1024 * 1024 * 1024,
    })
  })

  test('firestore document keeps only entitlement fields', () => {
    const account = {
      id: 'acc',
      email: 'a@b.co',
      passwordHash: 'hash',
      plan: 'paid' as const,
      accessExpiresAt: Date.parse('2026-11-16T00:00:00Z'),
      billingAccountToken: '11111111-1111-4111-8111-111111111111',
      providerExpiresAt: {},
      createdAt: Date.parse('2026-10-16T00:00:00Z'),
    }
    const encoded = JSON.stringify(accountToDocument(account))
    expect(encoded).not.toContain('purchase')
    expect(documentToAccount(account.id, accountToDocument(account))).toEqual(account)
    const hosted = { ...account, passwordHash: null }
    expect(documentToAccount(account.id, accountToDocument(hosted))).toEqual(hosted)
    expect(JSON.stringify(accountToDocument(hosted))).not.toContain('hash')
  })

  test('firestore store round-trips an account and rejects a duplicate email', async () => {
    const accounts = new FirestoreAccounts(fakeFirestore())
    const account = {
      id: 'acc',
      email: 'a@b.co',
      passwordHash: 'hash',
      plan: 'free' as const,
      accessExpiresAt: null,
      billingAccountToken: '22222222-2222-4222-8222-222222222222',
      providerExpiresAt: {},
      createdAt: Date.parse('2026-10-16T00:00:00Z'),
    }
    await accounts.create(account)
    expect(await accounts.findByEmail('a@b.co')).toEqual(account)
    expect(await accounts.findById('acc')).toEqual(account)
    expect(await accounts.findByBillingToken(account.billingAccountToken)).toEqual(account)
    expect(await accounts.findByBillingToken('not-a-token')).toBeNull()
    await expect(accounts.create({ ...account, id: 'acc2' })).rejects.toBeInstanceOf(DuplicateEmail)
    await accounts.update('acc', {
      plan: 'paid',
      accessExpiresAt: account.createdAt + 1000,
    })
    expect(await accounts.findById('acc')).toEqual({
      ...account,
      plan: 'paid',
      accessExpiresAt: account.createdAt + 1000,
    })
    expect(JSON.parse((await accounts.values())[0]!)).not.toHaveProperty('purchaseToken')
    await accounts.delete('acc')
    expect(await accounts.findById('acc')).toBeNull()
  })

  test('firebase auth uses admin for users and identity toolkit for the password check', async () => {
    expect(() => loadConfig({ FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' })).toThrow(
      'self-hosted Firestore',
    )
    const created: { email?: string; password?: string }[] = []
    const removed: string[] = []
    const auth = {
      createUser: async (properties: { email?: string; password?: string }) => {
        created.push(properties)
        if (properties.email === 'taken@example.com') {
          throw Object.assign(new Error('exists'), {
            code: 'auth/email-already-exists',
          })
        }
        return { uid: 'uid-1' }
      },
      deleteUser: async (uid: string) => {
        if (uid === 'missing') {
          throw Object.assign(new Error('not found'), {
            code: 'auth/user-not-found',
          })
        }
        removed.push(uid)
      },
    } as unknown as Auth
    const seen: string[] = []
    const identity = new FirebaseIdentity(auth, 'test-web-api-key', async (url, init) => {
      const headers = new Headers(init?.headers)
      seen.push(
        `${url} ${headers.get('x-goog-api-key') ?? ''} ${headers.get('authorization') ?? ''} ${init?.body ?? ''}`,
      )
      const body = JSON.parse(String(init?.body)) as {
        password?: string
      }
      return body.password === 'wrong-password'
        ? Response.json({ error: { message: 'INVALID_LOGIN_CREDENTIALS' } }, { status: 400 })
        : Response.json({ localId: 'uid-1' })
    })
    expect(await identity.create('a@b.co', 'correct-horse')).toEqual({
      id: 'uid-1',
      passwordHash: null,
    })
    await expect(identity.create('taken@example.com', 'correct-horse')).rejects.toBeInstanceOf(
      DuplicateEmail,
    )
    expect(await identity.verify('a@b.co', 'correct-horse', null)).toBe(true)
    expect(await identity.verify('a@b.co', 'wrong-password', null)).toBe(false)
    await identity.remove('uid-1')
    await identity.remove('missing')
    expect(created[0]).toEqual({
      email: 'a@b.co',
      password: 'correct-horse',
    })
    expect(removed).toEqual(['uid-1'])
    const text = seen.join('\n')
    expect(text).toContain('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword')
    expect(text).toContain('test-web-api-key')
    expect(text).not.toContain('?key=')
    expect(text).not.toContain('localhost')
    expect(text).not.toContain('passwordHash')
  })
})

describe('auto-reconnect (Redis & Firestore)', () => {
  test('RedisKv auto-reconnects with 1 immediate attempt + backoff retries and logs each attempt status', async () => {
    const log = new Logger()
    let clientCreations = 0
    let sendCalls = 0
    let closedCount = 0

    // Initial call fails, attempt 1 (immediate) fails, attempt 2 (backoff) succeeds
    const kv = new RedisKv('redis://127.0.0.1:6379', {
      log,
      baseDelayMs: 1,
      maxBackoffRetries: 5,
      createClient: () => {
        clientCreations++
        return {
          send: async (_cmd: string, _args: string[]) => {
            sendCalls++
            if (sendCalls <= 2) {
              throw new Error('Connection closed by peer')
            }
            return 'recovered-value'
          },
          close: () => {
            closedCount++
          },
        }
      },
    })

    const value = await kv.get('session:1')
    expect(value).toBe('recovered-value')
    expect(clientCreations).toBe(3) // 1 initial + 2 reconnect creations
    expect(closedCount).toBe(2)

    const messages = log.records.map((r) => ({
      msg: r.msg,
      outcome: r.outcome,
      attempt: r.attempt,
      maxAttempts: r.maxAttempts,
    }))
    expect(messages).toEqual([
      {
        msg: 'redis_connection_lost',
        outcome: 'failed',
        attempt: undefined,
        maxAttempts: undefined,
      },
      {
        msg: 'redis_reconnect_attempt',
        outcome: 'reconnecting',
        attempt: 1,
        maxAttempts: 6,
      },
      {
        msg: 'redis_reconnect_attempt_failed',
        outcome: 'failed',
        attempt: 1,
        maxAttempts: 6,
      },
      {
        msg: 'redis_reconnect_attempt',
        outcome: 'reconnecting',
        attempt: 2,
        maxAttempts: 6,
      },
      {
        msg: 'redis_reconnected',
        outcome: 'recovered',
        attempt: 2,
        maxAttempts: 6,
      },
    ])
  })

  test('RedisKv stops after 1 immediate + 5 backoff reconnect attempts (6 total) when permanently down', async () => {
    const log = new Logger()
    let sendCalls = 0

    const kv = new RedisKv('redis://127.0.0.1:6379', {
      log,
      baseDelayMs: 1,
      maxBackoffRetries: 5,
      createClient: () => ({
        send: async () => {
          sendCalls++
          throw new Error('ECONNREFUSED')
        },
      }),
    })

    await expect(kv.get('k')).rejects.toThrow('ECONNREFUSED')
    // 1 initial call + 6 reconnect attempts (1 immediate + 5 backoff) = 7 total send calls
    expect(sendCalls).toBe(7)
    const lastRecord = log.records[log.records.length - 1]
    expect(lastRecord?.msg).toBe('redis_reconnect_exhausted')
    expect(lastRecord?.outcome).toBe('exhausted')
    expect(lastRecord?.attempt).toBe(6)
    expect(lastRecord?.maxAttempts).toBe(6)
  })

  test('FirestoreAccounts auto-reconnects when connection closes and does not retry DuplicateEmail', async () => {
    const log = new Logger()
    const workingDb = fakeFirestore()
    let dbReconnects = 0

    const brokenDb = {
      collection: () => ({
        doc: () => ({
          get: async () => {
            throw new Error('14 UNAVAILABLE: Connection closed')
          },
        }),
      }),
    } as unknown as Firestore

    const store = new FirestoreAccounts(brokenDb, {
      log,
      baseDelayMs: 1,
      maxBackoffRetries: 5,
      reconnectDb: () => {
        dbReconnects++
        if (dbReconnects === 1) {
          return brokenDb
        }
        return workingDb
      },
    })

    const found = await store.findById('acc-1')
    expect(found).toBeNull()
    expect(dbReconnects).toBe(2)
    expect(log.records.some((r) => r.msg === 'firestore_reconnected' && r.attempt === 2)).toBe(true)
  })
})

describe('google sign-in', () => {
  const validToken = 'eyJhbGciOiJSUzI1NiIsImtpZCI6InRlc3QifQ.google-id-token-valid-user'
  const otherToken = 'eyJhbGciOiJSUzI1NiIsImtpZCI6InRlc3QifQ.google-id-token-other-user'

  function stubGoogleAuth() {
    return {
      isConfigured: true,
      async verify(idToken: string) {
        if (idToken === validToken) {
          return {
            sub: 'google-sub-123',
            email: 'alice@example.com',
            emailVerified: true,
            aud: 'test-web-client-id.apps.googleusercontent.com',
          }
        }
        if (idToken === otherToken) {
          return {
            sub: 'google-sub-999',
            email: 'bob@example.com',
            emailVerified: true,
            aud: 'test-web-client-id.apps.googleusercontent.com',
          }
        }
        return null
      },
    }
  }

  test('creates passwordless Google account, blocks password login, and allows deletion only with matching Google token', async () => {
    const { app, accounts } = await createTestApi({ googleAuth: stubGoogleAuth() })

    const login = await call(app, 'POST', '/v1/sessions/google', {
      body: { idToken: validToken },
    })
    expect(login.status).toBe(201)
    const created = (await login.json()) as {
      token: string
      account: {
        id: string
        email: string
        isGuest: boolean
        hasPassword: boolean
        googleLinked: boolean
      }
    }
    expect(created.account.email).toBe('alice@example.com')
    expect(created.account.isGuest).toBe(false)
    expect(created.account.hasPassword).toBe(false)
    expect(created.account.googleLinked).toBe(true)

    const pwdLogin = await call(app, 'POST', '/v1/sessions', {
      body: { email: 'alice@example.com', password: 'not-a-real-password-123' },
    })
    expect(pwdLogin.status).toBe(401)

    const wrongDelete = await call(app, 'DELETE', '/v1/account', {
      token: created.token,
      body: { googleIdToken: otherToken },
    })
    expect(wrongDelete.status).toBe(401)

    const okDelete = await call(app, 'DELETE', '/v1/account', {
      token: created.token,
      body: { googleIdToken: validToken },
    })
    expect(okDelete.status).toBe(200)
    expect(await accounts.findById(created.account.id)).toBeNull()
  })

  test('auto-links verified Google identity onto an existing email/password account', async () => {
    const { app } = await createTestApi({ googleAuth: stubGoogleAuth() })

    const signup = await call(app, 'POST', '/v1/accounts', {
      body: { email: 'alice@example.com', password: 'strong-password-1234' },
    })
    expect(signup.status).toBe(201)
    const emailAccount = (await signup.json()) as { account: { id: string } }

    const googleLogin = await call(app, 'POST', '/v1/sessions/google', {
      body: { idToken: validToken },
    })
    expect(googleLogin.status).toBe(200)
    const linked = (await googleLogin.json()) as {
      account: { id: string; hasPassword: boolean; googleLinked: boolean }
    }
    expect(linked.account.id).toBe(emailAccount.account.id)
    expect(linked.account.hasPassword).toBe(true)
    expect(linked.account.googleLinked).toBe(true)
  })

  test('upgrades a Guest account in-place with Google and rejects taken emails', async () => {
    const { app, accounts } = await createTestApi({ googleAuth: stubGoogleAuth() })

    const guest = await call(app, 'POST', '/v1/accounts/guest', { body: {} })
    expect(guest.status).toBe(201)
    const guestJson = (await guest.json()) as { token: string; account: { id: string } }
    const before = await accounts.findById(guestJson.account.id)

    const upgraded = await call(app, 'POST', '/v1/accounts/upgrade/google', {
      token: guestJson.token,
      body: { idToken: validToken },
    })
    expect(upgraded.status).toBe(200)
    const upgradedJson = (await upgraded.json()) as {
      token: string
      account: {
        id: string
        email: string
        isGuest: boolean
        hasPassword: boolean
        googleLinked: boolean
      }
    }
    expect(upgradedJson.account.id).toBe(guestJson.account.id)
    expect(upgradedJson.account.email).toBe('alice@example.com')
    expect(upgradedJson.account.isGuest).toBe(false)
    expect(upgradedJson.account.hasPassword).toBe(false)
    expect(upgradedJson.account.googleLinked).toBe(true)
    const after = await accounts.findById(guestJson.account.id)
    expect(after?.billingAccountToken).toBe(before?.billingAccountToken)

    const guest2 = await call(app, 'POST', '/v1/accounts/guest', { body: {} })
    const guest2Json = (await guest2.json()) as { token: string }
    const conflict = await call(app, 'POST', '/v1/accounts/upgrade/google', {
      token: guest2Json.token,
      body: { idToken: validToken },
    })
    expect(conflict.status).toBe(409)
  })

  type FakeAuthProvider = { providerId: string; uid: string; email?: string }
  type FakeAuthUser = {
    uid: string
    email?: string
    emailVerified: boolean
    password?: string
    providerData: FakeAuthProvider[]
  }

  function createFakeFirebaseAuth() {
    const users = new Map<string, FakeAuthUser>()
    let importCalls = 0
    let updateCalls = 0
    let deleteCalls = 0
    let nextSeq = 1

    const notFound = () =>
      Object.assign(new Error('user not found'), { code: 'auth/user-not-found' })

    const auth = {
      createUser: async (props: { uid?: string; email?: string; password?: string }) => {
        const email = props.email?.trim().toLowerCase()
        if (email && [...users.values()].some((u) => u.email === email)) {
          throw Object.assign(new Error('email exists'), {
            code: 'auth/email-already-exists',
          })
        }
        const uid = props.uid ?? `fb-uid-${nextSeq++}`
        const record: FakeAuthUser = {
          uid,
          email,
          emailVerified: false,
          password: props.password,
          providerData: props.password
            ? [{ providerId: 'password', uid: email ?? uid, email }]
            : [],
        }
        users.set(uid, record)
        return record
      },
      getUser: async (uid: string) => {
        const found = users.get(uid)
        if (!found) {
          throw notFound()
        }
        return found
      },
      getUserByEmail: async (email: string) => {
        const normalized = email.trim().toLowerCase()
        const found = [...users.values()].find((u) => u.email === normalized)
        if (!found) {
          throw notFound()
        }
        return found
      },
      getUserByProviderUid: async (providerId: string, providerUid: string) => {
        const found = [...users.values()].find((u) =>
          u.providerData.some((p) => p.providerId === providerId && p.uid === providerUid),
        )
        if (!found) {
          throw notFound()
        }
        return found
      },
      updateUser: async (
        uid: string,
        props: {
          email?: string
          emailVerified?: boolean
          providerToLink?: FakeAuthProvider
        },
      ) => {
        const existing = users.get(uid)
        if (!existing) {
          throw notFound()
        }
        updateCalls++
        if (props.email) {
          existing.email = props.email.trim().toLowerCase()
        }
        if (props.emailVerified !== undefined) {
          existing.emailVerified = props.emailVerified
        }
        if (props.providerToLink) {
          const filtered = existing.providerData.filter(
            (p) => p.providerId !== props.providerToLink?.providerId,
          )
          existing.providerData = [...filtered, { ...props.providerToLink }]
        }
        return existing
      },
      importUsers: async (
        records: Array<{
          uid: string
          email?: string
          emailVerified?: boolean
          providerData?: FakeAuthProvider[]
        }>,
      ) => {
        importCalls++
        const errors: Array<{ index: number; error: Error & { code: string } }> = []
        let successCount = 0
        for (let index = 0; index < records.length; index++) {
          const rec = records[index]
          if (!rec) continue
          const email = rec.email?.trim().toLowerCase()
          if (email && [...users.values()].some((u) => u.uid !== rec.uid && u.email === email)) {
            errors.push({
              index,
              error: Object.assign(new Error('DUPLICATE_EMAIL'), {
                code: 'auth/email-already-exists',
              }),
            })
            continue
          }
          users.set(rec.uid, {
            uid: rec.uid,
            email,
            emailVerified: Boolean(rec.emailVerified),
            providerData: (rec.providerData ?? []).map((p) => ({ ...p })),
          })
          successCount++
        }
        return { successCount, failureCount: errors.length, errors }
      },
      deleteUser: async (uid: string) => {
        if (!users.has(uid)) {
          throw notFound()
        }
        deleteCalls++
        users.delete(uid)
      },
    } as unknown as Auth

    const verifyFetch = async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        email?: string
        password?: string
      }
      const found = [...users.values()].find(
        (u) => u.email === body.email?.trim().toLowerCase() && u.password === body.password,
      )
      return found
        ? Response.json({ localId: found.uid })
        : Response.json({ error: { message: 'INVALID_LOGIN_CREDENTIALS' } }, { status: 400 })
    }

    return {
      auth,
      users,
      verifyFetch,
      stats: () => ({ importCalls, updateCalls, deleteCalls }),
    }
  }

  test('provisions Google user in Firebase Auth with google.com provider and removes it on deletion', async () => {
    const fake = createFakeFirebaseAuth()
    const identity = new FirebaseIdentity(fake.auth, 'test-web-api-key', fake.verifyFetch)
    const { app } = await createTestApi({ identity, googleAuth: stubGoogleAuth() })

    const login = await call(app, 'POST', '/v1/sessions/google', {
      body: { idToken: validToken },
    })
    expect(login.status).toBe(201)
    const created = (await login.json()) as {
      token: string
      account: { id: string; email: string }
    }

    const fbUser = fake.users.get(created.account.id)
    expect(fbUser).toBeDefined()
    expect(fbUser?.email).toBe('alice@example.com')
    expect(fbUser?.emailVerified).toBe(true)
    expect(fbUser?.providerData).toEqual([
      { providerId: 'google.com', uid: 'google-sub-123', email: 'alice@example.com' },
    ])
    expect(fake.stats().importCalls).toBe(1)

    // Subsequent sign-in is idempotent (no extra import or update writes)
    const secondLogin = await call(app, 'POST', '/v1/sessions/google', {
      body: { idToken: validToken },
    })
    expect(secondLogin.status).toBe(200)
    expect(fake.stats().importCalls).toBe(1)
    expect(fake.stats().updateCalls).toBe(0)

    // Account deletion removes the matching Firebase Auth UID
    const del = await call(app, 'DELETE', '/v1/account', {
      token: created.token,
      body: { googleIdToken: validToken },
    })
    expect(del.status).toBe(200)
    expect(fake.users.has(created.account.id)).toBe(false)
    expect(fake.stats().deleteCalls).toBe(1)
  })

  test('auto-backfills pre-existing Firestore Google accounts into Firebase Auth on next sign-in', async () => {
    const fake = createFakeFirebaseAuth()
    const identity = new FirebaseIdentity(fake.auth, 'test-web-api-key', fake.verifyFetch)
    const { app, accounts, clock } = await createTestApi({
      identity,
      googleAuth: stubGoogleAuth(),
    })

    // Simulate a legacy Firestore-only Google account that never existed in Firebase Auth
    const legacyId = 'legacy-google-account-id'
    await accounts.create({
      id: legacyId,
      email: 'alice@example.com',
      passwordHash: null,
      hasPassword: false,
      googleSub: 'google-sub-123',
      isGuest: false,
      plan: 'free',
      accessExpiresAt: null,
      billingAccountToken: crypto.randomUUID(),
      providerExpiresAt: {},
      createdAt: clock.now(),
    })
    expect(fake.users.has(legacyId)).toBe(false)

    const login = await call(app, 'POST', '/v1/sessions/google', {
      body: { idToken: validToken },
    })
    expect(login.status).toBe(200)
    const body = (await login.json()) as { account: { id: string } }
    expect(body.account.id).toBe(legacyId)

    const backfilled = fake.users.get(legacyId)
    expect(backfilled).toBeDefined()
    expect(backfilled?.email).toBe('alice@example.com')
    expect(backfilled?.emailVerified).toBe(true)
    expect(backfilled?.providerData).toEqual([
      { providerId: 'google.com', uid: 'google-sub-123', email: 'alice@example.com' },
    ])
    expect(fake.stats().importCalls).toBe(1)

    // Repeat sign-in takes the fast idempotent read path
    const again = await call(app, 'POST', '/v1/sessions/google', {
      body: { idToken: validToken },
    })
    expect(again.status).toBe(200)
    expect(fake.stats().importCalls).toBe(1)
    expect(fake.stats().updateCalls).toBe(0)
  })

  test('links google.com provider onto existing Firebase Auth email/password user while preserving password login', async () => {
    const fake = createFakeFirebaseAuth()
    const identity = new FirebaseIdentity(fake.auth, 'test-web-api-key', fake.verifyFetch)
    const { app } = await createTestApi({ identity, googleAuth: stubGoogleAuth() })

    const signupRes = await call(app, 'POST', '/v1/accounts', {
      body: { email: 'alice@example.com', password: 'strong-password-1234' },
    })
    expect(signupRes.status).toBe(201)
    const emailAccount = (await signupRes.json()) as { account: { id: string } }
    expect(fake.users.get(emailAccount.account.id)?.providerData.map((p) => p.providerId)).toEqual([
      'password',
    ])

    const googleRes = await call(app, 'POST', '/v1/sessions/google', {
      body: { idToken: validToken },
    })
    expect(googleRes.status).toBe(200)
    const linked = (await googleRes.json()) as {
      account: { id: string; hasPassword: boolean; googleLinked: boolean }
    }
    expect(linked.account.id).toBe(emailAccount.account.id)
    expect(linked.account.hasPassword).toBe(true)
    expect(linked.account.googleLinked).toBe(true)

    const fbUser = fake.users.get(emailAccount.account.id)
    expect(fbUser?.emailVerified).toBe(true)
    expect(fbUser?.providerData.map((p) => p.providerId).sort()).toEqual(['google.com', 'password'])
    expect(fake.stats().updateCalls).toBe(1)
    expect(fake.stats().importCalls).toBe(0)

    // Original email/password login still works
    const pwdLogin = await call(app, 'POST', '/v1/sessions', {
      body: { email: 'alice@example.com', password: 'strong-password-1234' },
    })
    expect(pwdLogin.status).toBe(200)
  })

  test('provisions Firebase Auth user on Guest-to-Google upgrade and rejects conflicting Firebase accounts', async () => {
    const fake = createFakeFirebaseAuth()
    const identity = new FirebaseIdentity(fake.auth, 'test-web-api-key', fake.verifyFetch)
    const { app } = await createTestApi({ identity, googleAuth: stubGoogleAuth() })

    const guest = await call(app, 'POST', '/v1/accounts/guest', { body: {} })
    expect(guest.status).toBe(201)
    const guestJson = (await guest.json()) as { token: string; account: { id: string } }
    expect(fake.users.has(guestJson.account.id)).toBe(false)

    const upgraded = await call(app, 'POST', '/v1/accounts/upgrade/google', {
      token: guestJson.token,
      body: { idToken: validToken },
    })
    expect(upgraded.status).toBe(200)

    const fbUser = fake.users.get(guestJson.account.id)
    expect(fbUser).toBeDefined()
    expect(fbUser?.email).toBe('alice@example.com')
    expect(fbUser?.providerData).toEqual([
      { providerId: 'google.com', uid: 'google-sub-123', email: 'alice@example.com' },
    ])

    // Pre-existing Firebase-only user (not yet in Firestore) also blocks guest upgrade
    await fake.auth.importUsers([
      {
        uid: 'external-fb-uid',
        email: 'bob@example.com',
        emailVerified: true,
        providerData: [
          { providerId: 'google.com', uid: 'google-sub-999', email: 'bob@example.com' },
        ],
      },
    ])
    const guest2 = await call(app, 'POST', '/v1/accounts/guest', { body: {} })
    const guest2Json = (await guest2.json()) as { token: string; account: { id: string } }
    const conflict = await call(app, 'POST', '/v1/accounts/upgrade/google', {
      token: guest2Json.token,
      body: { idToken: otherToken },
    })
    expect(conflict.status).toBe(409)
    expect(fake.users.has(guest2Json.account.id)).toBe(false)
  })

  test('rejects conflicting Google subject on an already-linked Firebase Auth user', async () => {
    const fake = createFakeFirebaseAuth()
    const identity = new FirebaseIdentity(fake.auth, 'test-web-api-key', fake.verifyFetch)
    const { app } = await createTestApi({ identity, googleAuth: stubGoogleAuth() })

    const signupRes = await call(app, 'POST', '/v1/accounts', {
      body: { email: 'alice@example.com', password: 'strong-password-1234' },
    })
    const emailAccount = (await signupRes.json()) as { account: { id: string } }

    // Simulate Firebase Auth already bound to a different Google subject ID
    await fake.auth.updateUser(emailAccount.account.id, {
      providerToLink: {
        providerId: 'google.com',
        uid: 'different-google-sub',
        email: 'alice@example.com',
      },
    })

    const googleRes = await call(app, 'POST', '/v1/sessions/google', {
      body: { idToken: validToken },
    })
    expect(googleRes.status).toBe(401)
    const fbUser = fake.users.get(emailAccount.account.id)
    expect(fbUser?.providerData.find((p) => p.providerId === 'google.com')?.uid).toBe(
      'different-google-sub',
    )
  })

  test('rolls back newly created Firebase Auth user if Firestore account creation fails', async () => {
    const fake = createFakeFirebaseAuth()
    const identity = new FirebaseIdentity(fake.auth, 'test-web-api-key', fake.verifyFetch)
    const { app, accounts } = await createTestApi({ identity, googleAuth: stubGoogleAuth() })

    const originalCreate = accounts.create.bind(accounts)
    accounts.create = async () => {
      throw new Error('simulated_firestore_outage')
    }
    try {
      const response = await call(app, 'POST', '/v1/sessions/google', {
        body: { idToken: validToken },
      })
      expect(response.status).toBe(500)
      expect(fake.users.size).toBe(0)
      expect(fake.stats().importCalls).toBe(1)
      expect(fake.stats().deleteCalls).toBe(1)
    } finally {
      accounts.create = originalCreate
    }
  })
})

describe('guest device-linked quota & Play Integrity attestation', () => {
  const deviceHexA = 'a'.repeat(64)
  const deviceHexB = 'b'.repeat(64)
  const oneGiB = 1024 * 1024 * 1024
  const twoGiB = 2 * oneGiB

  test('persists guest quota across logout, account deletion, and app-data reset while keeping separate registered accounts isolated', async () => {
    const local = await createTestApi()

    // 1. Create Android guest bound to deviceHexA
    const guestRes1 = await call(local.app, 'POST', '/v1/accounts/guest', {
      headers: {
        'x-client-platform': 'android',
        'x-forwarded-for': 'guest-quota-ip-1',
      },
      body: { deviceId: deviceHexA },
    })
    expect(guestRes1.status).toBe(201)
    const guest1 = (await guestRes1.json()) as {
      token: string
      account: { id: string; isGuest: boolean }
      quota: { month: string; usedBytes: number; exceeded: boolean }
    }
    expect(guest1.account.isGuest).toBe(true)
    expect(guest1.quota.usedBytes).toBe(0)

    // Report 1.5 GiB used
    const reported = await call(local.app, 'POST', '/v1/quota/report', {
      token: guest1.token,
      headers: { 'x-client-platform': 'android' },
      body: { deltaBytes: Math.floor(1.5 * oneGiB) },
    })
    expect(reported.status).toBe(200)
    expect(((await reported.json()) as { usedBytes: number }).usedBytes).toBe(
      Math.floor(1.5 * oneGiB),
    )

    // 2. Guest logout (DELETE /v1/sessions) + re-entering Guest Mode resumes same guest & usage
    const logoutRes = await call(local.app, 'DELETE', '/v1/sessions', {
      token: guest1.token,
    })
    expect(logoutRes.status).toBe(200)

    const resumedRes = await call(local.app, 'POST', '/v1/accounts/guest', {
      headers: {
        'x-client-platform': 'android',
        'x-forwarded-for': 'guest-quota-ip-2',
      },
      body: { deviceId: deviceHexA },
    })
    expect(resumedRes.status).toBe(200)
    const resumed = (await resumedRes.json()) as {
      token: string
      account: { id: string }
      quota: { usedBytes: number; exceeded: boolean }
    }
    expect(resumed.account.id).toBe(guest1.account.id)
    expect(resumed.quota.usedBytes).toBe(Math.floor(1.5 * oneGiB))
    expect(resumed.quota.exceeded).toBe(false)

    // 3. Report remaining 0.5 GiB to hit the 2 GiB cap, then DELETE /v1/account
    const capReport = await call(local.app, 'POST', '/v1/quota/report', {
      token: resumed.token,
      headers: { 'x-client-platform': 'android' },
      body: { deltaBytes: twoGiB - Math.floor(1.5 * oneGiB) },
    })
    expect(capReport.status).toBe(200)
    expect(((await capReport.json()) as { exceeded: boolean }).exceeded).toBe(true)

    const delRes = await call(local.app, 'DELETE', '/v1/account', {
      token: resumed.token,
      body: {},
    })
    expect(delRes.status).toBe(200)
    expect(await local.accounts.findById(guest1.account.id)).toBeNull()

    // 4. Simulate Clear App Data / reinstall -> fresh guest on same device inherits 2 GiB used
    const freshRes = await call(local.app, 'POST', '/v1/accounts/guest', {
      headers: {
        'x-client-platform': 'android',
        'x-forwarded-for': 'guest-quota-ip-3',
      },
      body: { deviceId: deviceHexA },
    })
    expect(freshRes.status).toBe(201)
    const fresh = (await freshRes.json()) as {
      token: string
      account: { id: string }
      quota: { usedBytes: number; exceeded: boolean }
    }
    expect(fresh.account.id).not.toBe(guest1.account.id)
    expect(fresh.quota.usedBytes).toBe(twoGiB)
    expect(fresh.quota.exceeded).toBe(true)

    // Blind-token grant is blocked with 403 quota_exceeded
    const blockedGrant = await call(local.app, 'POST', '/v1/tokens/grant', {
      token: fresh.token,
      headers: { 'x-client-platform': 'android' },
      body: {},
    })
    expect(blockedGrant.status).toBe(403)
    expect(((await blockedGrant.json()) as { error: string }).error).toBe('quota_exceeded')

    // 5. Independent registered free account on the same device keeps its own separate quota
    const regRes = await call(local.app, 'POST', '/v1/accounts', {
      headers: {
        'x-client-platform': 'android',
        'x-device-id': deviceHexA,
        'x-forwarded-for': 'reg-quota-ip',
      },
      body: { email: 'separate-registered@example.com', password },
    })
    expect(regRes.status).toBe(201)
    const reg = (await regRes.json()) as { token: string }
    const regQuotaRes = await call(local.app, 'GET', '/v1/quota', {
      token: reg.token,
      headers: { 'x-client-platform': 'android', 'x-device-id': deviceHexA },
    })
    expect(regQuotaRes.status).toBe(200)
    expect((await regQuotaRes.json()) as { usedBytes: number; exceeded: boolean }).toMatchObject({
      usedBytes: 0,
      exceeded: false,
    })

    // 6. Another device starts with 0 bytes
    const otherDeviceRes = await call(local.app, 'POST', '/v1/accounts/guest', {
      headers: { 'x-client-platform': 'android', 'x-forwarded-for': 'guest-quota-ip-4' },
      body: { deviceId: deviceHexB },
    })
    expect(otherDeviceRes.status).toBe(201)
    expect(
      ((await otherDeviceRes.json()) as { quota: { usedBytes: number } }).quota.usedBytes,
    ).toBe(0)

    // 7. Month rollover resets deviceHexA quota cleanly
    local.clock.set(Date.parse('2026-11-01T00:00:01Z'))
    const nextMonthQuota = await call(local.app, 'GET', '/v1/quota', {
      token: fresh.token,
      headers: { 'x-client-platform': 'android' },
    })
    expect(nextMonthQuota.status).toBe(200)
    expect(
      (await nextMonthQuota.json()) as { month: string; usedBytes: number; exceeded: boolean },
    ).toMatchObject({
      month: '2026-11',
      usedBytes: 0,
      exceeded: false,
    })
    const nextMonthGrant = await call(local.app, 'POST', '/v1/tokens/grant', {
      token: fresh.token,
      headers: { 'x-client-platform': 'android' },
      body: {},
    })
    expect(nextMonthGrant.status).toBe(200)
  })

  test('carries guest monthly usage forward on upgrade while keeping device ledger intact for subsequent guests', async () => {
    const local = await createTestApi()
    const deviceHex = 'c'.repeat(64)

    const guestRes = await call(local.app, 'POST', '/v1/accounts/guest', {
      headers: { 'x-client-platform': 'android', 'x-forwarded-for': 'upgrade-guest-ip-1' },
      body: { deviceId: deviceHex },
    })
    const guest = (await guestRes.json()) as { token: string; account: { id: string } }

    await call(local.app, 'POST', '/v1/quota/report', {
      token: guest.token,
      headers: { 'x-client-platform': 'android' },
      body: { deltaBytes: oneGiB },
    })

    const upgradeRes = await call(local.app, 'POST', '/v1/accounts/upgrade', {
      token: guest.token,
      body: { email: 'upgraded-guest@example.com', password },
    })
    expect(upgradeRes.status).toBe(200)
    const upgraded = (await upgradeRes.json()) as {
      token: string
      account: { id: string; isGuest: boolean }
      quota: { usedBytes: number }
    }
    expect(upgraded.account.isGuest).toBe(false)
    expect(upgraded.quota.usedBytes).toBe(oneGiB)

    // Account is now detached from guest device ledger, and a brand-new guest on the same
    // device still inherits the 1 GiB already spent this month on that device
    const nextGuestRes = await call(local.app, 'POST', '/v1/accounts/guest', {
      headers: { 'x-client-platform': 'android', 'x-forwarded-for': 'upgrade-guest-ip-2' },
      body: { deviceId: deviceHex },
    })
    expect(nextGuestRes.status).toBe(201)
    const nextGuest = (await nextGuestRes.json()) as {
      account: { id: string }
      quota: { usedBytes: number }
    }
    expect(nextGuest.account.id).not.toBe(upgraded.account.id)
    expect(nextGuest.quota.usedBytes).toBe(oneGiB)
  })

  test('enforces Play Integrity App Check and deviceId strictly for production Android guests while allowing desktop/iOS and dev', async () => {
    // Strict token verifier that only accepts 'valid-play-integrity-token' when strict=true
    const strictVerifier = {
      async verify(token: string | null, options?: { strict?: boolean }) {
        if (!options?.strict) return true
        return token === 'valid-play-integrity-token'
      },
    }

    const prod = await createTestApi({
      appEnv: 'production',
      appCheck: strictVerifier,
      env: {
        APP_CHECK_ENFORCE: 'false',
        ADS_ENABLED: 'false',
      },
    })

    // 1. Prod Android guest without App Check token -> 401 app_check_required (even though APP_CHECK_ENFORCE=false)
    const noAttest = await call(prod.app, 'POST', '/v1/accounts/guest', {
      headers: {
        'x-client-platform': 'android',
        'x-forwarded-for': 'prod-android-1',
      },
      body: { deviceId: deviceHexA },
    })
    expect(noAttest.status).toBe(401)
    expect(await noAttest.json()).toEqual({ error: 'app_check_required' })

    // 2. Prod Android guest with valid App Check but missing deviceId -> 400 device_id_required
    const noDevice = await call(prod.app, 'POST', '/v1/accounts/guest', {
      headers: {
        'x-client-platform': 'android',
        'x-firebase-appcheck': 'valid-play-integrity-token',
        'x-forwarded-for': 'prod-android-2',
      },
      body: {},
    })
    expect(noDevice.status).toBe(400)
    expect(await noDevice.json()).toEqual({ error: 'device_id_required' })

    // 3. Prod Android guest with valid App Check + deviceId -> 201
    const okAndroid = await call(prod.app, 'POST', '/v1/accounts/guest', {
      headers: {
        'x-client-platform': 'android',
        'x-firebase-appcheck': 'valid-play-integrity-token',
        'x-forwarded-for': 'prod-android-3',
      },
      body: { deviceId: deviceHexA },
    })
    expect(okAndroid.status).toBe(201)
    const androidGuest = (await okAndroid.json()) as { token: string }

    // 4. Subsequent Android guest calls to /v1/quota, /v1/quota/report, and /v1/tokens/grant
    //    also enforce strict App Check in production
    const blockedQuota = await call(prod.app, 'GET', '/v1/quota', {
      token: androidGuest.token,
      headers: { 'x-client-platform': 'android' },
    })
    expect(blockedQuota.status).toBe(401)

    const blockedReport = await call(prod.app, 'POST', '/v1/quota/report', {
      token: androidGuest.token,
      headers: { 'x-client-platform': 'android' },
      body: { deltaBytes: 1024 },
    })
    expect(blockedReport.status).toBe(401)

    const blockedGrant = await call(prod.app, 'POST', '/v1/tokens/grant', {
      token: androidGuest.token,
      headers: { 'x-client-platform': 'android' },
      body: {},
    })
    expect(blockedGrant.status).toBe(401)

    const okGrant = await call(prod.app, 'POST', '/v1/tokens/grant', {
      token: androidGuest.token,
      headers: {
        'x-client-platform': 'android',
        'x-firebase-appcheck': 'valid-play-integrity-token',
      },
      body: {},
    })
    expect(okGrant.status).toBe(200)

    // 5. Non-Android (Desktop/iOS) guest in production works without Play Integrity / deviceId
    const desktopGuest = await call(prod.app, 'POST', '/v1/accounts/guest', {
      headers: { 'x-forwarded-for': 'prod-desktop-1' },
      body: {},
    })
    expect(desktopGuest.status).toBe(201)

    // 6. Development Android guest works without Play Integrity token (emulator/debug friendly)
    const dev = await createTestApi({
      appEnv: 'development',
      appCheck: strictVerifier,
    })
    const devAndroid = await call(dev.app, 'POST', '/v1/accounts/guest', {
      headers: {
        'x-client-platform': 'android',
        'x-forwarded-for': 'dev-android-1',
      },
      body: { deviceId: deviceHexA },
    })
    expect(devAndroid.status).toBe(201)
  })

  test('FirestoreAccounts persists device_quotas across guest account deletion', async () => {
    const accounts = new FirestoreAccounts(fakeFirestore())
    const guest = {
      id: 'guest-fs-1',
      email: 'guest_fs@guest.shuriko.local',
      passwordHash: null,
      plan: 'free' as const,
      accessExpiresAt: null,
      billingAccountToken: '33333333-3333-4333-8333-333333333333',
      providerExpiresAt: {},
      createdAt: Date.parse('2026-10-16T00:00:00Z'),
      isGuest: true,
      guestDeviceKey: 'hmac-device-key-1',
      freeQuotaMonth: '2026-10',
      freeQuotaUsedBytes: 0,
    }
    await accounts.create(guest)
    expect((await accounts.findGuestByDeviceKey('hmac-device-key-1'))?.id).toBe('guest-fs-1')

    const used1 = await accounts.incrementDeviceQuota(
      'hmac-device-key-1',
      '2026-10',
      500_000_000,
      guest.createdAt,
    )
    expect(used1.usedBytes).toBe(500_000_000)

    const used2 = await accounts.setDeviceQuotaAtLeast(
      'hmac-device-key-1',
      '2026-10',
      800_000_000,
      guest.createdAt + 1000,
    )
    expect(used2.usedBytes).toBe(800_000_000)

    await accounts.delete('guest-fs-1')
    expect(await accounts.findById('guest-fs-1')).toBeNull()
    expect(await accounts.findGuestByDeviceKey('hmac-device-key-1')).toBeNull()

    const surviving = await accounts.getDeviceQuota('hmac-device-key-1', '2026-10')
    expect(surviving?.usedBytes).toBe(800_000_000)
  })

  test('persists registered account bandwidth across logout and re-login including final logout deltaBytes flush', async () => {
    const local = await createTestApi()
    const email = 'persist-bandwidth@example.com'

    const signupRes = await call(local.app, 'POST', '/v1/accounts', {
      body: { email, password },
    })
    expect(signupRes.status).toBe(201)
    const signup = (await signupRes.json()) as {
      token: string
      quota: { month: string; usedBytes: number; exceeded: boolean }
    }
    expect(signup.quota.usedBytes).toBe(0)

    const reportRes = await call(local.app, 'POST', '/v1/quota/report', {
      token: signup.token,
      body: { deltaBytes: 300_000_000 },
    })
    expect(reportRes.status).toBe(200)
    expect(((await reportRes.json()) as { usedBytes: number }).usedBytes).toBe(300_000_000)

    // Logout with unacknowledged final deltaBytes persisted atomically before revocation
    const logoutRes = await call(local.app, 'DELETE', '/v1/sessions', {
      token: signup.token,
      body: { deltaBytes: 150_000_000 },
    })
    expect(logoutRes.status).toBe(200)
    const logoutBody = (await logoutRes.json()) as {
      ok: boolean
      quota?: { usedBytes: number }
    }
    expect(logoutBody.ok).toBe(true)
    expect(logoutBody.quota?.usedBytes).toBe(450_000_000)

    // Revoked token cannot report or read quota anymore
    const afterRevoke = await call(local.app, 'GET', '/v1/quota', {
      token: signup.token,
    })
    expect(afterRevoke.status).toBe(401)

    // Re-login returns authoritative persisted quota immediately (no reset!)
    const loginRes = await call(local.app, 'POST', '/v1/sessions', {
      body: { email, password },
    })
    expect(loginRes.status).toBe(200)
    const loginBody = (await loginRes.json()) as {
      token: string
      quota: { usedBytes: number; exceeded: boolean }
    }
    expect(loginBody.quota.usedBytes).toBe(450_000_000)
    expect(loginBody.quota.exceeded).toBe(false)

    const quotaAfterLogin = await call(local.app, 'GET', '/v1/quota', {
      token: loginBody.token,
    })
    expect(quotaAfterLogin.status).toBe(200)
    expect(((await quotaAfterLogin.json()) as { usedBytes: number }).usedBytes).toBe(450_000_000)
  })

  test('backfills guestDeviceKey from X-Device-Id during quota report and derives stable deviceQuotaSalt across restarts', async () => {
    const cfg1 = loadConfig({
      FIREBASE_PROJECT_ID: 'proj-stable-test',
      NODE_SECRET: 's'.repeat(40),
    })
    const cfg2 = loadConfig({
      FIREBASE_PROJECT_ID: 'proj-stable-test',
      NODE_SECRET: 's'.repeat(40),
    })
    expect(cfg1.deviceQuotaSalt).toBe(cfg2.deviceQuotaSalt)
    expect(cfg1.deviceQuotaSalt.length).toBeGreaterThanOrEqual(32)

    const local = await createTestApi()
    const deviceHex = 'd'.repeat(64)
    // Guest created without initial deviceId
    const guestRes = await call(local.app, 'POST', '/v1/accounts/guest', {
      headers: { 'x-forwarded-for': 'backfill-guest-ip-1' },
      body: {},
    })
    expect(guestRes.status).toBe(201)
    const guest = (await guestRes.json()) as { token: string; account: { id: string } }

    // Report with X-Device-Id header backfills guestDeviceKey + device_quotas ledger
    const reportRes = await call(local.app, 'POST', '/v1/quota/report', {
      token: guest.token,
      headers: { 'x-device-id': deviceHex },
      body: { deltaBytes: 600_000_000 },
    })
    expect(reportRes.status).toBe(200)
    expect(((await reportRes.json()) as { usedBytes: number }).usedBytes).toBe(600_000_000)

    await call(local.app, 'DELETE', '/v1/sessions', { token: guest.token })
    const resumedRes = await call(local.app, 'POST', '/v1/accounts/guest', {
      headers: { 'x-forwarded-for': 'backfill-guest-ip-2' },
      body: { deviceId: deviceHex },
    })
    expect(resumedRes.status).toBe(200)
    const resumed = (await resumedRes.json()) as {
      account: { id: string }
      quota: { usedBytes: number }
    }
    expect(resumed.account.id).toBe(guest.account.id)
    expect(resumed.quota.usedBytes).toBe(600_000_000)
  })

  test('FirestoreAccounts.setFreeQuotaAtLeast never regresses higher persisted bandwidth', async () => {
    const accounts = new FirestoreAccounts(fakeFirestore())
    const acct = {
      id: 'acct-fs-mono',
      email: 'mono@example.com',
      passwordHash: null,
      plan: 'free' as const,
      accessExpiresAt: null,
      billingAccountToken: '44444444-4444-4444-8444-444444444444',
      providerExpiresAt: {},
      createdAt: Date.parse('2026-10-16T00:00:00Z'),
      freeQuotaMonth: '2026-10',
      freeQuotaUsedBytes: 0,
    }
    await accounts.create(acct)
    const inc = await accounts.incrementFreeQuota('acct-fs-mono', '2026-10', 500_000_000)
    expect(inc?.freeQuotaUsedBytes).toBe(500_000_000)

    // Stale lower write must not regress persisted usage
    const stale = await accounts.setFreeQuotaAtLeast('acct-fs-mono', '2026-10', 100_000_000)
    expect(stale?.freeQuotaUsedBytes).toBe(500_000_000)

    // Higher write advances monotonically
    const higher = await accounts.setFreeQuotaAtLeast('acct-fs-mono', '2026-10', 750_000_000)
    expect(higher?.freeQuotaUsedBytes).toBe(750_000_000)
  })
})

/** Minimal in-memory stand-in for the parts of the firebase-admin Firestore we call. */
function fakeFirestore(): Firestore {
  const collections = new Map<string, Map<string, Record<string, unknown>>>()
  const store = (name: string) => {
    let collection = collections.get(name)
    if (!collection) {
      collection = new Map()
      collections.set(name, collection)
    }
    return collection
  }
  const snapshot = (id: string, data: Record<string, unknown> | undefined) => ({
    id,
    exists: data !== undefined,
    data: () => data,
  })
  const collection = (name: string, filters: [string, unknown][] = [], max = Infinity) => {
    const query = {
      doc: (id: string) => ({
        get: async () => snapshot(id, store(name).get(id)),
        set: async (data: Record<string, unknown>) => {
          store(name).set(id, data)
        },
        update: async (fields: Record<string, unknown>) => {
          const current = store(name).get(id)
          if (!current) {
            throw new Error('not-found')
          }
          store(name).set(id, { ...current, ...fields })
        },
        delete: async () => {
          store(name).delete(id)
        },
      }),
      where: (field: string, _op: string, value: unknown) =>
        collection(name, [...filters, [field, value]], max),
      limit: (count: number) => collection(name, filters, count),
      get: async () => {
        const docs = [...store(name).entries()]
          .filter(([, data]) => filters.every(([field, value]) => data[field] === value))
          .slice(0, max)
          .map(([id, data]) => snapshot(id, data))
        return { empty: docs.length === 0, docs }
      },
    }
    return query
  }
  return {
    collection,
    runTransaction: async (fn: (transaction: unknown) => Promise<void>) =>
      fn({
        get: (target: { get: () => Promise<unknown> }) => target.get(),
        set: (
          ref: {
            set: (data: Record<string, unknown>) => Promise<void>
          },
          data: Record<string, unknown>,
        ) => ref.set(data),
        update: (
          ref: {
            update: (fields: Record<string, unknown>) => Promise<void>
          },
          fields: Record<string, unknown>,
        ) => ref.update(fields),
      }),
  } as unknown as Firestore
}
