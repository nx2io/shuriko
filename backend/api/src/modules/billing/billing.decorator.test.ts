// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { Logger } from '../../shared/log'
import { Metrics } from '../../shared/metrics'
import { AuditedBillingProvider } from './billing.decorator'
import type { BillingProvider, ClientProof } from './billing.provider'

const NOW = Date.parse('2026-10-16T00:00:00Z')
const ACCOUNT = '11111111-1111-4111-8111-111111111111'

describe('billing.decorator', () => {
  test('AuditedBillingProvider records metrics and secret-free logs across all operations', async () => {
    const secret = 'super-secret-jws-value'
    const inner: BillingProvider = {
      id: 'app_store',
      verifyClient: async () => ({
        provider: 'app_store',
        accountId: 'acc',
        active: true,
        expiresAt: NOW + 1000,
      }),
      verifyNotification: async () => ({ ignored: true }),
      startCheckout: async () => ({
        sessionId: 'cs_1',
        checkoutUrl: 'https://checkout.stripe.com/cs_1',
      }),
      listPlans: async () => [],
    }
    const log = new Logger()
    const metrics = new Metrics()
    const audited = new AuditedBillingProvider(inner, log, metrics)

    const proof: ClientProof = {
      kind: 'app_store',
      accountId: 'acc',
      billingAccountToken: ACCOUNT,
      signedTransaction: secret,
    }
    expect((await audited.verifyClient(proof))?.active).toBe(true)
    expect(log.text()).not.toContain(secret)
    expect(log.text()).toContain('"provider":"app_store"')
    expect(log.text()).toContain('"outcome":"paid"')
    expect(metrics.text()).toContain('billing_events_total{provider="app_store",outcome="paid"} 1')

    expect(await audited.verifyNotification({ rawBody: 'raw-secret', signature: 'sig' })).toEqual({
      ignored: true,
    })
    expect(log.text()).not.toContain('raw-secret')
    expect(metrics.text()).toContain(
      'billing_events_total{provider="app_store",outcome="ignored"} 1',
    )

    expect(await audited.startCheckout({ accountId: 'acc' })).toMatchObject({ sessionId: 'cs_1' })
    expect(metrics.text()).toContain(
      'billing_events_total{provider="app_store",outcome="checkout"} 1',
    )

    expect(await audited.listPlans()).toEqual([])
    expect(metrics.text()).toContain(
      'billing_events_total{provider="app_store",outcome="unavailable"} 1',
    )
  })

  test('AuditedBillingProvider records error outcome and rethrows failures', async () => {
    const inner: BillingProvider = {
      id: 'play',
      verifyClient: async () => {
        throw new Error('upstream_down')
      },
      verifyNotification: async () => null,
    }
    const log = new Logger()
    const metrics = new Metrics()
    const audited = new AuditedBillingProvider(inner, log, metrics)

    await expect(
      audited.verifyClient({
        kind: 'play',
        accountId: 'acc',
        billingAccountToken: ACCOUNT,
        packageName: 'dev.shuriko.vpn',
        productId: 'vpn_monthly',
        purchaseToken: 'secret-play-token',
      }),
    ).rejects.toThrow('upstream_down')

    expect(log.text()).not.toContain('secret-play-token')
    expect(metrics.text()).toContain('billing_events_total{provider="play",outcome="error"} 1')
  })
})
