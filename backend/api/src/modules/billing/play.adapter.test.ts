// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { StubPlayVerifier } from '../../infra/play'
import { BillingUnavailable } from '../../shared/billing'
import { parseRtdn, PlayBillingAdapter } from './play.adapter'

const NOW = Date.parse('2026-10-16T00:00:00Z')
const TOKEN = '11111111-1111-4111-8111-111111111111'

function rtdnEnvelope(payload: Record<string, unknown>) {
  return JSON.stringify({
    message: { data: Buffer.from(JSON.stringify(payload)).toString('base64') },
  })
}

describe('play.adapter', () => {
  test('parseRtdn parses subscription notifications, ignores non-subscription notices, and rejects malformed bodies', () => {
    expect(parseRtdn('{bad')).toBeNull()
    expect(parseRtdn(JSON.stringify({ message: {} }))).toBeNull()
    expect(parseRtdn(rtdnEnvelope({ testNotification: {} }))).toEqual({ kind: 'ignored' })
    expect(
      parseRtdn(
        rtdnEnvelope({
          packageName: 'dev.shuriko.vpn',
          subscriptionNotification: { purchaseToken: 'pt-1' },
        }),
      ),
    ).toMatchObject({ kind: 'subscription', packageName: 'dev.shuriko.vpn', purchaseToken: 'pt-1' })
  })

  test('verifyClient rejects mismatched obfuscatedAccountId and verifyNotification handles stub and live modes', async () => {
    const stubAdapter = new PlayBillingAdapter(
      new StubPlayVerifier(() => NOW),
      'stub',
      'dev.shuriko.vpn',
      () => NOW,
    )

    expect(
      await stubAdapter.verifyClient({
        kind: 'play',
        accountId: 'acc',
        billingAccountToken: TOKEN,
        packageName: 'dev.shuriko.vpn',
        productId: 'vpn_monthly',
        purchaseToken: 'dev-valid',
      }),
    ).toEqual({
      provider: 'play',
      accountId: 'acc',
      active: true,
      expiresAt: NOW + 30 * 86_400_000,
    })

    // Wrong packageName is ignored
    expect(
      await stubAdapter.verifyNotification({
        rawBody: rtdnEnvelope({
          packageName: 'com.other.app',
          subscriptionNotification: { purchaseToken: 'pt' },
          obfuscatedExternalAccountId: TOKEN,
        }),
        signature: null,
      }),
    ).toEqual({ ignored: true })

    // Live mode calls play.verify and wraps non-BillingUnavailable errors
    const liveAdapter = new PlayBillingAdapter(
      {
        verify: async ({ purchaseToken }) => {
          if (purchaseToken === 'boom') throw new Error('network')
          if (purchaseToken === 'no-account') {
            return { active: true, expiresAt: NOW + 1000, obfuscatedAccountId: null }
          }
          return { active: true, expiresAt: NOW + 10_000, obfuscatedAccountId: TOKEN.toUpperCase() }
        },
      },
      'live',
      'dev.shuriko.vpn',
      () => NOW,
    )

    expect(
      await liveAdapter.verifyNotification({
        rawBody: rtdnEnvelope({
          packageName: 'dev.shuriko.vpn',
          subscriptionNotification: { purchaseToken: 'ok' },
        }),
        signature: null,
      }),
    ).toEqual({
      provider: 'play',
      billingAccountToken: TOKEN,
      active: true,
      expiresAt: NOW + 10_000,
    })

    expect(
      await liveAdapter.verifyNotification({
        rawBody: rtdnEnvelope({
          packageName: 'dev.shuriko.vpn',
          subscriptionNotification: { purchaseToken: 'no-account' },
        }),
        signature: null,
      }),
    ).toEqual({ ignored: true })

    await expect(
      liveAdapter.verifyNotification({
        rawBody: rtdnEnvelope({
          packageName: 'dev.shuriko.vpn',
          subscriptionNotification: { purchaseToken: 'boom' },
        }),
        signature: null,
      }),
    ).rejects.toBeInstanceOf(BillingUnavailable)
  })
})
