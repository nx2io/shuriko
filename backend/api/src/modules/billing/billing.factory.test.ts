// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'
import { exportPrivateKeyPem } from '@vpn/token'
import { loadTestSigningKey } from '@vpn/token/test-key'

import { loadConfig } from '../../config'
import { Logger } from '../../shared/log'
import { Metrics } from '../../shared/metrics'
import { BillingProviderFactory } from './billing.factory'

describe('billing.factory', () => {
  test('singleton returns one instance', () => {
    expect(BillingProviderFactory.getInstance()).toBe(BillingProviderFactory.getInstance())
  })

  test('assembles stub and live billing providers cleanly', async () => {
    const factory = BillingProviderFactory.getInstance()
    const log = new Logger()
    const metrics = new Metrics()
    const now = () => Date.parse('2026-10-16T00:00:00Z')

    const stubGateway = factory.gateway(
      loadConfig({}),
      { now, serviceAccount: null, applePrivateKeyPem: null },
      log,
      metrics,
    )
    expect(stubGateway.stripe.id).toBe('stripe')
    expect(stubGateway.play.id).toBe('play')
    expect(stubGateway.appStore.id).toBe('app_store')
    expect(stubGateway.revenuecat.id).toBe('revenuecat')

    const devPlay = await stubGateway.play.verifyClient({
      kind: 'play',
      accountId: 'acc-1',
      billingAccountToken: '11111111-1111-4111-8111-111111111111',
      packageName: 'dev.shuriko.vpn',
      productId: 'vpn_monthly',
      purchaseToken: 'dev-valid',
    })
    expect(devPlay?.active).toBe(true)

    const { privateKey } = await loadTestSigningKey()
    const pem = await exportPrivateKeyPem(privateKey)
    const liveConfig = loadConfig({
      APP_ENV: 'production',
      TOKEN_SIGNING_KEY_PEM: pem,
      ADS_MODE: 'live',
      GOOGLE_SERVICE_ACCOUNT: '{}',
      APP_CHECK_PROJECT_NUMBER: '123',
      REDIS_URL: 'redis://127.0.0.1:6379',
      FIREBASE_PROJECT_ID: 'vpn-test',
      FIREBASE_API_KEY: 'key',
      NODE_SECRET: 'production-node-secret-must-be-long',
      STRIPE_BILLING_MODE: 'live',
      STRIPE_SECRET_KEY: 'sk_live_test',
      STRIPE_WEBHOOK_SECRET: 'whsec_live_test',
      STRIPE_PRICE_ID_MONTHLY: 'price_m',
      REVENUECAT_BILLING_MODE: 'live',
      REVENUECAT_WEBHOOK_AUTH: 'rc_auth',
    })
    const liveGateway = factory.gateway(
      liveConfig,
      {
        now,
        serviceAccount: { clientEmail: 'svc@test', privateKey: pem },
        applePrivateKeyPem: pem,
      },
      log,
      metrics,
    )
    expect(
      await liveGateway.revenuecat.verifyNotification({
        rawBody: JSON.stringify({ event: { type: 'TEST' } }),
        signature: 'Bearer rc_auth',
      }),
    ).toEqual({ ignored: true })
  })
})
