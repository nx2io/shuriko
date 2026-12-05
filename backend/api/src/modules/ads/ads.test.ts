// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { call, createTestApi } from '../../testing'
import { AD_TRANSACTION_TTL, newNonce, NONCE_TTL } from './ads.service'

describe('ads module', () => {
  test('newNonce generates unique 32-byte base64url strings and exports expected TTLs', () => {
    const a = newNonce()
    const b = newNonce()
    expect(a).not.toBe(b)
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(NONCE_TTL).toBe(900)
    expect(AD_TRANSACTION_TTL).toBe(48 * 3600)
  })

  test('disables ad nonce endpoint when ADS_ENABLED=false (default ad-free mode)', async () => {
    const { app } = await createTestApi()
    const signup = await call(app, 'POST', '/v1/accounts', {
      body: { email: 'adfree@example.com', password: 'strong-password-123' },
    })
    const { token } = (await signup.json()) as { token: string }

    const res = await call(app, 'POST', '/v1/ads/nonce', { token })
    expect(res.status).toBe(503)
  })

  test('issues an unlinkable nonce and supports dev-earn when ADS_ENABLED=true in development', async () => {
    const { app, kv } = await createTestApi({
      env: { ADS_ENABLED: 'true', ADS_MODE: 'stub' },
    })
    const signup = await call(app, 'POST', '/v1/accounts', {
      body: { email: 'ads-user@example.com', password: 'strong-password-123' },
    })
    const { token, account } = (await signup.json()) as {
      token: string
      account: { id: string }
    }

    const nonceRes = await call(app, 'POST', '/v1/ads/nonce', { token })
    expect(nonceRes.status).toBe(200)
    const { nonce } = (await nonceRes.json()) as { nonce: string }
    expect(nonce).toMatch(/^[A-Za-z0-9_-]{43}$/)

    // Stored nonce must NOT contain the account ID (unlinkable)
    const stored = await kv.get(`nonce:${nonce}`)
    expect(stored).toBeTruthy()
    expect(stored).not.toContain(account.id)

    const earnRes = await call(app, 'POST', '/v1/ads/dev-earn', {
      token,
      body: { nonce },
    })
    expect(earnRes.status).toBe(200)
  })
})
