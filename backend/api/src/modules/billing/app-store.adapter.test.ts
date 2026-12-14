// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import type { AppStoreClient } from '../../infra/app-store'
import { BillingUnavailable } from '../../shared/billing'
import { AppStoreBillingAdapter } from './app-store.adapter'

const TOKEN = '11111111-1111-4111-8111-111111111111'

describe('app-store.adapter', () => {
  test('verifyClient verifies matching billingAccountToken, rejects mismatches, and wraps unexpected errors', async () => {
    const client: AppStoreClient = {
      verifyTransaction: async ({ signedTransaction }) => {
        if (signedTransaction === 'mismatch') {
          return { active: true, expiresAt: 9999, appAccountToken: '22222222-2222-4222-8222-222222222222' }
        }
        if (signedTransaction === 'throw-raw') {
          throw new Error('socket_reset')
        }
        if (signedTransaction === 'valid') {
          return { active: true, expiresAt: 9999, appAccountToken: TOKEN }
        }
        return null
      },
      verifyNotification: async (payload) => {
        if (payload === 'ignored') return { ignored: true }
        if (payload === 'valid') {
          return { ignored: false, active: true, expiresAt: 9999, appAccountToken: TOKEN }
        }
        return null
      },
    }
    const adapter = new AppStoreBillingAdapter(client)

    expect(
      await adapter.verifyClient({
        kind: 'play',
        accountId: 'acc',
        billingAccountToken: TOKEN,
        packageName: 'p',
        productId: 'prod',
        purchaseToken: 'pt',
      }),
    ).toBeNull()

    expect(
      await adapter.verifyClient({
        kind: 'app_store',
        accountId: 'acc',
        billingAccountToken: TOKEN,
        signedTransaction: 'valid',
      }),
    ).toEqual({
      provider: 'app_store',
      accountId: 'acc',
      active: true,
      expiresAt: 9999,
    })

    expect(
      await adapter.verifyClient({
        kind: 'app_store',
        accountId: 'acc',
        billingAccountToken: TOKEN,
        signedTransaction: 'mismatch',
      }),
    ).toBeNull()

    await expect(
      adapter.verifyClient({
        kind: 'app_store',
        accountId: 'acc',
        billingAccountToken: TOKEN,
        signedTransaction: 'throw-raw',
      }),
    ).rejects.toBeInstanceOf(BillingUnavailable)

    expect(
      await adapter.verifyNotification({
        rawBody: JSON.stringify({ signedPayload: 'valid' }),
        signature: null,
      }),
    ).toEqual({
      provider: 'app_store',
      billingAccountToken: TOKEN,
      active: true,
      expiresAt: 9999,
    })
    expect(
      await adapter.verifyNotification({
        rawBody: JSON.stringify({ signedPayload: 'ignored' }),
        signature: null,
      }),
    ).toEqual({ ignored: true })
    expect(await adapter.verifyNotification({ rawBody: '{bad', signature: null })).toBeNull()
  })
})
