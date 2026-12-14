// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import {
  appStoreNotificationSchema,
  appStorePurchaseSchema,
  devBillingSchema,
  playPurchaseSchema,
  quotaReportSchema,
  stripeCheckoutSchema,
  webCheckoutSchema,
  webCheckoutSessionTokenSchema,
} from './billing.schema'

describe('billing.schema', () => {
  test('validates play, stripe checkout, web checkout, and session token schemas strictly', () => {
    expect(
      playPurchaseSchema.safeParse({ productId: 'vpn_monthly', purchaseToken: 'tok-1' }).success,
    ).toBe(true)
    expect(
      playPurchaseSchema.safeParse({ productId: '', purchaseToken: 'tok-1' }).success,
    ).toBe(false)
    expect(
      playPurchaseSchema.safeParse({
        productId: 'vpn_monthly',
        purchaseToken: 'tok-1',
        extra: 1,
      }).success,
    ).toBe(false)

    expect(
      stripeCheckoutSchema.safeParse({
        interval: 'yearly',
        successUrl: 'https://shuriko.cc/ok',
        cancelUrl: 'https://shuriko.cc/cancel',
      }).success,
    ).toBe(true)
    expect(stripeCheckoutSchema.safeParse({ interval: 'weekly' }).success).toBe(false)

    expect(webCheckoutSchema.safeParse({ interval: 'monthly', packageId: '$rc_monthly' }).success).toBe(
      true,
    )
    expect(webCheckoutSchema.safeParse({ packageId: 'bad pkg!' }).success).toBe(false)

    expect(webCheckoutSessionTokenSchema.safeParse('a'.repeat(24)).success).toBe(true)
    expect(webCheckoutSessionTokenSchema.safeParse('short').success).toBe(false)
  })

  test('enforces byte caps (deltaBytes <= 5 GiB) and dev/app-store bounds', () => {
    const fiveGiB = 5 * 1024 * 1024 * 1024
    expect(quotaReportSchema.safeParse({ deltaBytes: 0 }).success).toBe(true)
    expect(quotaReportSchema.safeParse({ deltaBytes: fiveGiB }).success).toBe(true)
    expect(quotaReportSchema.safeParse({ deltaBytes: fiveGiB + 1 }).success).toBe(false)
    expect(quotaReportSchema.safeParse({ deltaBytes: -1 }).success).toBe(false)
    expect(quotaReportSchema.safeParse({ deltaBytes: 1.5 }).success).toBe(false)

    expect(devBillingSchema.safeParse({ days: 1 }).success).toBe(true)
    expect(devBillingSchema.safeParse({ days: 365 }).success).toBe(true)
    expect(devBillingSchema.safeParse({ days: 366 }).success).toBe(false)

    expect(appStorePurchaseSchema.safeParse({ signedTransaction: 'jws' }).success).toBe(true)
    expect(appStoreNotificationSchema.safeParse({ signedPayload: 'jws' }).success).toBe(true)
  })
})
