// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { BillingUnavailable } from '../shared/billing'
import {
  constantTimeTokenMatch,
  extractBillingTokenFromEvent,
  LiveRevenueCatVerifier,
  parseRevenueCatWebhookPayload,
  StubRevenueCatVerifier,
  validateSafeHttpsUrl,
} from './revenuecat'

const NOW = Date.parse('2026-10-16T00:00:00Z')
const ACCOUNT = '11111111-1111-4111-8111-111111111111'

describe('infra/revenuecat', () => {
  test('validateSafeHttpsUrl enforces HTTPS, host allowlist, and blocks private/loopback hosts', () => {
    expect(validateSafeHttpsUrl('https://pay.rev.cat/tok', ['rev.cat'])).toBe(
      'https://pay.rev.cat/tok',
    )
    expect(validateSafeHttpsUrl('http://pay.rev.cat/tok', ['rev.cat'])).toBeNull()
    expect(validateSafeHttpsUrl('https://evil.example/tok', ['rev.cat'])).toBeNull()
    expect(validateSafeHttpsUrl('https://user:pass@pay.rev.cat/tok', ['rev.cat'])).toBeNull()
    expect(validateSafeHttpsUrl('https://127.0.0.1/portal')).toBeNull()
    expect(validateSafeHttpsUrl('https://10.0.0.1/portal')).toBeNull()
    expect(validateSafeHttpsUrl('https://192.168.1.1/portal')).toBeNull()
    expect(validateSafeHttpsUrl('https://localhost/portal')).toBeNull()
    expect(validateSafeHttpsUrl('https://[::1]/portal')).toBeNull()
  })

  test('constantTimeTokenMatch, webhook parsing, and billing token extraction', () => {
    expect(constantTimeTokenMatch('rc_secret', 'rc_secret')).toBe(true)
    expect(constantTimeTokenMatch('rc_secret', 'Bearer rc_secret')).toBe(true)
    expect(constantTimeTokenMatch('rc_secret', 'wrong')).toBe(false)
    expect(constantTimeTokenMatch('rc_secret', null)).toBe(false)

    const parsed = parseRevenueCatWebhookPayload(
      JSON.stringify({
        event: {
          id: 'evt_1',
          type: 'renewal',
          app_user_id: 'not-a-uuid',
          original_app_user_id: ACCOUNT,
          aliases: ['alias-1'],
          transferred_to: [],
          entitlement_ids: ['shuriko_pro'],
          expiration_at_ms: NOW + 86_400_000,
        },
      }),
    )
    expect(parsed?.type).toBe('RENEWAL')
    expect(extractBillingTokenFromEvent(parsed!)).toBe(ACCOUNT)
    expect(parseRevenueCatWebhookPayload('{bad')).toBeNull()
  })

  test('LiveRevenueCatVerifier loads offerings, caches 5m, builds purchase links, and verifies subscribers', async () => {
    const requests: string[] = []
    const fetchImpl = (async (url: string | URL) => {
      const urlStr = url.toString()
      requests.push(urlStr)
      if (urlStr.includes('/offerings')) {
        return Response.json({
          current_offering_id: 'default',
          offerings: [
            {
              identifier: 'default',
              packages: [
                {
                  identifier: '$rc_monthly',
                  platform_product_identifier: 'shuriko_pro_monthly',
                  package_type: 'MONTHLY',
                },
                {
                  identifier: '$rc_annual',
                  platform_product_identifier: 'shuriko_pro_yearly',
                  package_type: 'ANNUAL',
                },
              ],
            },
          ],
        })
      }
      if (urlStr.includes('/rcbilling/v1/subscribers/') && urlStr.includes('/products')) {
        return Response.json({
          product_details: [
            {
              identifier: 'shuriko_pro_monthly',
              default_purchase_option_id: 'base_option',
              subscription_options: {
                base_option: {
                  base: {
                    period_duration: 'P1M',
                    price: {
                      amount_micros: 5_000_000,
                      currency: 'USD',
                      formatted_price: '$5.00',
                    },
                  },
                },
              },
            },
            {
              identifier: 'shuriko_pro_yearly',
              default_purchase_option_id: 'base_option',
              subscription_options: {
                base_option: {
                  base: {
                    period_duration: 'P1Y',
                    price: {
                      amount_micros: 36_000_000,
                      currency: 'USD',
                      formatted_price: '$36.00',
                    },
                  },
                },
              },
            },
          ],
        })
      }
      if (urlStr.includes(`/subscribers/${ACCOUNT}`)) {
        return Response.json({
          subscriber: {
            management_url: 'https://billing.revenuecat.com/portal/session_abc',
            entitlements: {
              shuriko_pro: {
                expires_date: '2026-11-16T00:00:00Z',
                product_identifier: 'shuriko_pro_yearly',
              },
            },
          },
        })
      }
      return new Response('not found', { status: 404 })
    }) as typeof fetch

    const verifier = new LiveRevenueCatVerifier({
      secretKey: 'sk_test_rc',
      webhookAuth: 'rc_hook_secret',
      webAppId: 'app810024ec97',
      webApiKey: 'rcb_test_web_key',
      webPurchaseLinkUrl: 'https://pay.rev.cat/shuriko_token',
      now: () => NOW,
      fetchImpl,
    })

    const plans = await verifier.listWebPlans()
    expect(plans).toEqual([
      {
        id: 'shuriko_pro_monthly',
        packageId: '$rc_monthly',
        interval: 'month',
        unitAmount: 500,
        currency: 'usd',
        formattedPrice: '$5.00',
      },
      {
        id: 'shuriko_pro_yearly',
        packageId: '$rc_annual',
        interval: 'year',
        unitAmount: 3600,
        currency: 'usd',
        formattedPrice: '$36.00',
        equivalentMonthlyFormatted: '$3.00',
      },
    ])

    const countBefore = requests.length
    expect(await verifier.listWebPlans()).toHaveLength(2)
    expect(requests.length).toBe(countBefore)

    const checkout = await verifier.createWebCheckoutSession({
      billingAccountToken: ACCOUNT,
      interval: 'yearly',
    })
    expect(checkout?.provider).toBe('revenuecat_web')
    expect(checkout?.checkoutUrl).toBe(
      `https://pay.rev.cat/shuriko_token/${ACCOUNT}?package_id=%24rc_annual`,
    )

    const subscriber = await verifier.verifySubscriber(ACCOUNT)
    expect(subscriber.active).toBe(true)
    expect(subscriber.managementUrl).toBe('https://billing.revenuecat.com/portal/session_abc')

    const down = new LiveRevenueCatVerifier({
      secretKey: 'sk_test_rc',
      webhookAuth: 'rc_hook',
      now: () => NOW,
      fetchImpl: (async () => new Response('err', { status: 503 })) as unknown as typeof fetch,
    })
    await expect(down.verifySubscriber(ACCOUNT)).rejects.toBeInstanceOf(BillingUnavailable)
  })

  test('StubRevenueCatVerifier enforces billingAccountToken and returns configured offers', async () => {
    const stub = new StubRevenueCatVerifier(() => NOW, 'hook-auth')
    expect(stub.verifyWebhookAuth('Bearer hook-auth')).toBe(true)
    expect(await stub.verifySubscriber('not-a-uuid')).toEqual({
      active: false,
      expiresAt: null,
      managementUrl: null,
    })
    expect(await stub.createWebCheckoutSession({ billingAccountToken: 'not-a-uuid' })).toBeNull()
    const ok = await stub.createWebCheckoutSession({
      billingAccountToken: ACCOUNT,
      interval: 'monthly',
    })
    expect(ok?.checkoutUrl).toContain(ACCOUNT)
    expect(ok?.checkoutUrl).toContain('package_id=%24rc_monthly')
  })
})
