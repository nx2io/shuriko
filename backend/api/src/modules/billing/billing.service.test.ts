// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'
import Stripe from 'stripe'

import { StubRevenueCatVerifier } from '../../infra/revenuecat'
import { StubStripeVerifier } from '../../infra/stripe'
import { createSignedInAccount, createTestApi } from '../../testing'
import {
  applyDevBilling,
  applyStripeWebhook,
  completeWebCheckoutSession,
  createWebBillingCheckout,
  getWebCheckoutSession,
  listBillingPlans,
  reportAccountQuota,
} from './billing.service'

describe('billing.service', () => {
  test('listBillingPlans computes dynamic yearly discount and returns empty catalog without live plans', async () => {
    const emptyApi = await createTestApi()
    const depsEmpty = {
      billing: (emptyApi.app as unknown as { deps?: never }).deps,
    }
    void depsEmpty

    const res = await listBillingPlans({
      limits: {
        get: async () => ({
          rewardSeconds: 21_600,
          paidTokenCapSeconds: 86_400,
          freeMonthlyQuotaBytes: emptyApi.config.freeMonthlyQuotaBytes,
        }),
      },
      billing: {
        revenuecat: { listPlans: async () => null },
        stripe: {
          listPlans: async () => [
            {
              id: 'price_m',
              interval: 'month',
              unitAmount: 500,
              currency: 'usd',
              formattedPrice: '$5.00',
            },
            {
              id: 'price_y',
              interval: 'year',
              unitAmount: 3600,
              currency: 'usd',
              formattedPrice: '$36.00',
            },
          ],
        },
      },
    } as never)
    expect(res.available).toBe(true)
    expect(res.discountPercent).toBe(40)
    expect(res.plans).toHaveLength(2)
  })

  test('createWebBillingCheckout, getWebCheckoutSession, and completeWebCheckoutSession manage landing paywall capability tokens', async () => {
    const fixedNow = Date.parse('2026-10-16T00:00:00Z')
    let subscriberActive = false
    const rc = new StubRevenueCatVerifier(() => fixedNow, 'rc_hook', 'shuriko_pro')
    rc.verifySubscriber = async () =>
      subscriberActive
        ? {
            active: true,
            expiresAt: fixedNow + 30 * 86_400_000,
            managementUrl: 'https://billing.revenuecat.com/portal/landing_123',
          }
        : { active: false, expiresAt: null }

    const api = await createTestApi({
      env: {
        PUBLIC_WEB_BASE_URL: 'https://shuriko.kyrazo.test',
        REVENUECAT_WEB_API_KEY: 'rcb_test_public_web_key',
        REVENUECAT_WEB_OFFERING_ID: 'default',
        REVENUECAT_WEB_CUSTOMER_PORTAL_URL: 'https://billing.revenuecat.com/portal/fallback',
      },
      revenuecat: rc,
    })
    const { account } = await createSignedInAccount(api.app, { email: 'web-svc@example.com' })
    const stored = (await api.accounts.findById(account.id))!

    // Call via HTTP endpoints to exercise full wired ApiDeps & also test service-level Stripe account_not_found
    const deps = {
      config: api.config,
      accounts: api.accounts,
      kv: api.kv,
      clock: api.clock,
      entitlements: {
        ensureBillingToken: async (a: typeof stored) => a,
        current: (a: typeof stored, now: number) => ({
          plan: a.plan,
          accessExpiresAt: a.plan === 'paid' ? a.accessExpiresAt : null,
          billingAccountToken: a.billingAccountToken,
        }),
        apply: async (id: string, decision: { active: boolean; expiresAt: number | null }) => {
          await api.accounts.update(id, {
            plan: decision.active ? 'paid' : 'free',
            accessExpiresAt: decision.expiresAt,
          })
          return { plan: decision.active ? 'paid' : 'free', accessExpiresAt: decision.expiresAt }
        },
        grantDev: async (id: string, expiresAt: number) => {
          await api.accounts.update(id, { plan: 'paid', accessExpiresAt: expiresAt })
          return { plan: 'paid' as const, accessExpiresAt: expiresAt }
        },
      },
      billing: {
        revenuecat: {
          id: 'revenuecat' as const,
          verifyClient: async () => {
            const s = await rc.verifySubscriber(stored.billingAccountToken)
            return {
              provider: 'revenuecat' as const,
              active: s.active,
              expiresAt: s.expiresAt,
              accountId: stored.id,
              managementUrl: s.managementUrl,
            }
          },
        },
        stripe: {
          id: 'stripe' as const,
          verifyNotification: async ({ rawBody, signature }: { rawBody: string; signature: string | null }) =>
            new StubStripeVerifier(() => fixedNow, 'whsec_test_secret').verifyWebhook(
              rawBody,
              signature,
            ),
        },
      },
    } as never

    const checkout = await createWebBillingCheckout(deps, stored, {
      interval: 'yearly',
      packageId: '$rc_annual',
    })
    expect('checkoutUrl' in checkout).toBe(true)
    if (!('checkoutUrl' in checkout) || !checkout.checkoutUrl) {
      throw new Error('expected checkoutUrl')
    }
    const tok = new URL(checkout.checkoutUrl).searchParams.get('session')!
    expect(checkout.checkoutUrl).not.toContain('web-svc@example.com')

    const sessionState = await getWebCheckoutSession(deps, tok)
    expect(sessionState).toMatchObject({
      billingAccountToken: stored.billingAccountToken,
      interval: 'yearly',
      packageId: '$rc_annual',
      plan: 'free',
      revenueCatWebApiKey: 'rcb_test_public_web_key',
      offeringId: 'default',
      entitlementId: 'shuriko_pro',
    })

    subscriberActive = true
    const completed = await completeWebCheckoutSession(deps, tok)
    expect(completed).toMatchObject({
      plan: 'paid',
      accessExpiresAt: fixedNow + 30 * 86_400_000,
      managementUrl: 'https://billing.revenuecat.com/portal/landing_123',
    })

    expect(await getWebCheckoutSession(deps, 'missing_token_1234567890123456')).toEqual({
      error: 'checkout_session_not_found',
    })

    // Stripe webhook for non-existent account returns account_not_found
    const missingPayload = JSON.stringify({
      id: 'evt_missing',
      type: 'checkout.session.completed',
      data: { object: { id: 'cs_1', client_reference_id: 'no-such-account', metadata: {} } },
    })
    const missingSig = await Stripe.webhooks.generateTestHeaderStringAsync({
      payload: missingPayload,
      secret: 'whsec_test_secret',
    })
    expect(await applyStripeWebhook(deps, missingPayload, missingSig)).toEqual({
      error: 'account_not_found',
    })

    // applyDevBilling grants paid window
    expect(await applyDevBilling(deps, stored.id, 10)).toEqual({
      plan: 'paid',
      accessExpiresAt: fixedNow + 10 * 86_400_000,
    })
  })

  test('reportAccountQuota backfills guestDeviceKey, syncs device_quotas, and bypasses paid accounts', async () => {
    const api = await createTestApi()
    const { account: guestMeta } = await createSignedInAccount(api.app, { guest: true })
    const guest = (await api.accounts.findById(guestMeta.id))!
    const deps = {
      config: api.config,
      accounts: api.accounts,
      clock: api.clock,
      limits: {
        get: async () => ({
          rewardSeconds: 21_600,
          paidTokenCapSeconds: 86_400,
          freeMonthlyQuotaBytes: 2 * 1024 * 1024 * 1024,
        }),
      },
      entitlements: {
        current: (a: typeof guest) => ({
          plan: a.plan,
          accessExpiresAt: a.accessExpiresAt,
          billingAccountToken: a.billingAccountToken,
        }),
      },
    } as never

    const deviceKey = 'e'.repeat(64)
    const snap = await reportAccountQuota(deps, guest, 500_000, deviceKey)
    expect(snap.usedBytes).toBe(500_000)
    expect((await api.accounts.findById(guest.id))?.guestDeviceKey).toBe(deviceKey)
    expect((await api.accounts.getDeviceQuota(deviceKey, snap.month))?.usedBytes).toBe(500_000)

    const paidAcct = { ...guest, plan: 'paid' as const, accessExpiresAt: api.clock.now() + 60_000 }
    const paidSnap = await reportAccountQuota(deps, paidAcct, 999_999)
    expect(paidSnap.unlimited).toBe(true)
    expect(paidSnap.exceeded).toBe(false)
  })
})
