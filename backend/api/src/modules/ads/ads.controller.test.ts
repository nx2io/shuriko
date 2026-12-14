// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { KeyedAdVerifier, signSsv, splitSsvQuery } from '../../infra/ssv'
import { call, createSignedInAccount, createTestApi } from '../../testing'

describe('ads.controller', () => {
  test('disables ad endpoints with 503 ads_disabled when ADS_ENABLED=false', async () => {
    const { app } = await createTestApi()
    const { token } = await createSignedInAccount(app)

    const nonceRes = await call(app, 'POST', '/v1/ads/nonce', { token })
    expect(nonceRes.status).toBe(503)
    expect(await nonceRes.json()).toEqual({ error: 'ads_disabled' })

    expect((await call(app, 'GET', '/v1/ads/nonce/missing-nonce-1234', { token })).status).toBe(503)
    expect(
      (await call(app, 'POST', '/v1/ads/dev-earn', { token, body: { nonce: 'x'.repeat(20) } }))
        .status,
    ).toBe(503)
    expect(
      (await call(app, 'POST', '/v1/ads/no-fill', { token, body: { nonce: 'x'.repeat(20) } }))
        .status,
    ).toBe(503)
  })

  test('issues unlinkable nonce, supports dev-earn, and enforces daily rate limit (60/day)', async () => {
    const { app, kv } = await createTestApi({
      env: { ADS_ENABLED: 'true', ADS_MODE: 'stub' },
    })
    const { token, account } = await createSignedInAccount(app)

    const nonceRes = await call(app, 'POST', '/v1/ads/nonce', { token })
    expect(nonceRes.status).toBe(200)
    const { nonce } = (await nonceRes.json()) as { nonce: string }
    expect(nonce).toMatch(/^[A-Za-z0-9_-]{43}$/)

    const stored = await kv.get(`nonce:${nonce}`)
    expect(stored).toBe('issued')
    expect(stored).not.toContain(account.id)

    const earnRes = await call(app, 'POST', '/v1/ads/dev-earn', {
      token,
      body: { nonce },
    })
    expect(earnRes.status).toBe(200)

    // Remaining 59 nonces succeed, 61st returns 429 rate_limited
    for (let i = 1; i < 60; i++) {
      const res = await call(app, 'POST', '/v1/ads/nonce', { token })
      expect(res.status).toBe(200)
    }
    const overLimit = await call(app, 'POST', '/v1/ads/nonce', { token })
    expect(overLimit.status).toBe(429)
  })

  test('dev-earn returns 404 in production', async () => {
    const { app } = await createTestApi({
      appEnv: 'production',
      env: { ADS_ENABLED: 'true', ADS_MODE: 'live' },
    })
    const hidden = await call(app, 'POST', '/v1/ads/dev-earn', {
      body: { nonce: 'x'.repeat(20) },
    })
    expect(hidden.status).toBe(404)
  })

  test('ssv marks a nonce earned once, supports AdMob Verify URL pings, and keeps account id off nonce', async () => {
    const key = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
      'sign',
      'verify',
    ])
    const verifier = new KeyedAdVerifier(async () => new Map([['7', key.publicKey]]))
    const local = await createTestApi({
      ads: verifier,
      env: { ADS_ENABLED: 'true', ADS_MODE: 'stub' },
    })
    const { token, account } = await createSignedInAccount(local.app)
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
    const bad = await call(
      local.app,
      'GET',
      `/v1/ads/ssv?${content}&signature=AAAA&key_id=7`,
    )
    expect(bad.status).toBe(400)
    expect(splitSsvQuery(query)?.customData).toBe(nonce)
    expect(await local.kv.get(`nonce:${nonce}`)).toBe('earned')
    const nonceKeys = await local.kv.keys('nonce:')
    expect(nonceKeys.some((k) => k.includes(account.id))).toBe(false)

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

  test('bypasses SSV polling only when ADS_SSV_BYPASS=true while keeping auth and window guards', async () => {
    const strictApi = await createTestApi({
      appEnv: 'production',
      env: { ADS_ENABLED: 'true', ADS_MODE: 'live' },
    })
    expect(strictApi.config.adsSsvBypass).toBe(false)
    const strictGuest = await createSignedInAccount(strictApi.app, { guest: true })
    const { nonce: strictNonce } = (await (
      await call(strictApi.app, 'POST', '/v1/ads/nonce', { token: strictGuest.token })
    ).json()) as { nonce: string }
    const strictStatus = await call(strictApi.app, 'GET', `/v1/ads/nonce/${strictNonce}`, {
      token: strictGuest.token,
    })
    expect(await strictStatus.json()).toEqual({ status: 'pending' })

    const bypassApi = await createTestApi({
      appEnv: 'development',
      env: { ADS_ENABLED: 'true', ADS_MODE: 'stub', ADS_SSV_BYPASS: 'true' },
    })
    const bypassGuest = await createSignedInAccount(bypassApi.app, { guest: true })
    const { nonce } = (await (
      await call(bypassApi.app, 'POST', '/v1/ads/nonce', { token: bypassGuest.token })
    ).json()) as { nonce: string }
    const polled = await call(bypassApi.app, 'GET', `/v1/ads/nonce/${nonce}`, {
      token: bypassGuest.token,
    })
    expect(polled.status).toBe(200)
    expect(await polled.json()).toEqual({
      status: 'earned',
      rewardStartedAt: bypassApi.clock.now(),
    })
  })
})
