// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'
import { decodeInfo, finalizeToken, prepareAndBlind, verifyToken } from '@vpn/token'

import { call, createSignedInAccount, createTestApi, mintUnlinkableToken } from '../../testing'

describe('tokens.controller (grant & sign)', () => {
  test('ad-free default grants free blind token directly, enforces 5 GB hard cap, and resets on UTC month rollover', async () => {
    const local = await createTestApi()
    expect(local.config.adsEnabled).toBe(false)
    const { token } = await createSignedInAccount(local.app, { email: 'adfree-quota@example.com' })

    const grantRes = await call(local.app, 'POST', '/v1/tokens/grant', {
      token,
      body: {},
    })
    expect(grantRes.status).toBe(200)

    const reportRes = await call(local.app, 'POST', '/v1/quota/report', {
      token,
      body: { deltaBytes: 5 * 1024 * 1024 * 1024 },
    })
    expect(reportRes.status).toBe(200)
    const quota = (await reportRes.json()) as {
      month: string
      usedBytes: number
      remainingBytes: number
      exceeded: boolean
    }
    expect(quota.month).toBe('2026-10')
    expect(quota.usedBytes).toBe(5 * 1024 * 1024 * 1024)
    expect(quota.remainingBytes).toBe(0)
    expect(quota.exceeded).toBe(true)

    const blockedGrant = await call(local.app, 'POST', '/v1/tokens/grant', {
      token,
      body: {},
    })
    expect(blockedGrant.status).toBe(403)
    expect(await blockedGrant.json()).toMatchObject({
      error: 'quota_exceeded',
      quota: { exceeded: true },
    })

    // Advancing clock into next UTC month resets quota and allows connecting again
    local.clock.set(Date.parse('2026-11-01T00:00:01Z'))
    const afterReset = await call(local.app, 'GET', '/v1/quota', { token })
    expect(afterReset.status).toBe(200)
    expect(await afterReset.json()).toMatchObject({
      month: '2026-11',
      usedBytes: 0,
      exceeded: false,
    })

    const freshGrant = await call(local.app, 'POST', '/v1/tokens/grant', {
      token,
      body: {},
    })
    expect(freshGrant.status).toBe(200)
  })

  test('when ADS_ENABLED=true, free grant requires an earned nonce and refuses a second grant', async () => {
    const adApi = await createTestApi({ env: { ADS_ENABLED: 'true', ADS_MODE: 'stub' } })
    const { token } = await createSignedInAccount(adApi.app, { email: 'free@example.com' })

    expect(
      (await call(adApi.app, 'POST', '/v1/tokens/grant', { token, body: {} })).status,
    ).toBe(403)

    const { nonce } = (await (
      await call(adApi.app, 'POST', '/v1/ads/nonce', { token })
    ).json()) as { nonce: string }
    const pending = await call(adApi.app, 'GET', `/v1/ads/nonce/${nonce}`, { token })
    expect(((await pending.json()) as { status: string }).status).toBe('pending')

    await call(adApi.app, 'POST', '/v1/ads/dev-earn', { token, body: { nonce } })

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

  test('allows ad reward renewal within final 15 minutes and resets to 6 hours from grant', async () => {
    const local = await createTestApi({ env: { ADS_ENABLED: 'true', ADS_MODE: 'stub' } })
    const { token } = await createSignedInAccount(local.app, { email: 'renew@example.com' })
    const t0 = local.clock.now()

    const { nonce: firstNonce } = (await (
      await call(local.app, 'POST', '/v1/ads/nonce', { token })
    ).json()) as { nonce: string }
    await call(local.app, 'POST', '/v1/ads/dev-earn', { token, body: { nonce: firstNonce } })
    const firstGrant = (await (
      await call(local.app, 'POST', '/v1/tokens/grant', { token, body: { nonce: firstNonce } })
    ).json()) as { rewardStartedAt: number; expiresAt: number }
    expect(firstGrant.rewardStartedAt).toBe(t0)
    expect(firstGrant.expiresAt).toBe(t0 + 21_600 * 1000)

    // 1 hour before expiry -> still blocked with 409
    local.clock.set(t0 + (21_600 - 3600) * 1000)
    expect((await call(local.app, 'POST', '/v1/ads/nonce', { token })).status).toBe(409)

    // 10 minutes before expiry (inside 15m WARN_SOON window) -> allowed
    const renewTime = t0 + (21_600 - 600) * 1000
    local.clock.set(renewTime)
    const { nonce: renewNonce } = (await (
      await call(local.app, 'POST', '/v1/ads/nonce', { token })
    ).json()) as { nonce: string }
    await call(local.app, 'POST', '/v1/ads/dev-earn', { token, body: { nonce: renewNonce } })
    const polled = await call(local.app, 'GET', `/v1/ads/nonce/${renewNonce}`, { token })
    expect(await polled.json()).toEqual({ status: 'earned', rewardStartedAt: renewTime })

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

  test('supports no-fill fallback grant, active-window token recovery, and dev ADS_SSV_BYPASS', async () => {
    const local = await createTestApi({ env: { ADS_ENABLED: 'true', ADS_MODE: 'stub' } })
    const { token } = await createSignedInAccount(local.app, { guest: true })
    const t0 = local.clock.now()

    const { nonce } = (await (
      await call(local.app, 'POST', '/v1/ads/nonce', { token })
    ).json()) as { nonce: string }
    expect(
      (await call(local.app, 'POST', '/v1/ads/no-fill', { token, body: { nonce } })).status,
    ).toBe(200)

    const grantRes = await call(local.app, 'POST', '/v1/tokens/grant', {
      token,
      body: { nonce, noFill: true },
    })
    expect(grantRes.status).toBe(200)
    const grant = (await grantRes.json()) as { grantId: string; expiresAt: number }
    expect(grant.expiresAt).toBe(t0 + 21_600 * 1000)

    // Active-window recovery when local token is lost
    local.clock.set(t0 + 1800 * 1000)
    const recoverRes = await call(local.app, 'POST', '/v1/tokens/grant', {
      token,
      body: { recover: true },
    })
    expect(recoverRes.status).toBe(200)
    const recovered = (await recoverRes.json()) as { grantId: string; expiresAt: number }
    expect(recovered.grantId).not.toBe(grant.grantId)
    expect(recovered.expiresAt).toBe(grant.expiresAt)

    // ADS_SSV_BYPASS=true in dev grants from issued nonce while still blocking second nonce and unauth
    const bypassApi = await createTestApi({
      appEnv: 'development',
      env: { ADS_ENABLED: 'true', ADS_MODE: 'stub', ADS_SSV_BYPASS: 'true' },
    })
    const bypassGuest = await createSignedInAccount(bypassApi.app, { guest: true })
    const { nonce: bypassNonce } = (await (
      await call(bypassApi.app, 'POST', '/v1/ads/nonce', { token: bypassGuest.token })
    ).json()) as { nonce: string }
    const bypassGrant = await call(bypassApi.app, 'POST', '/v1/tokens/grant', {
      token: bypassGuest.token,
      body: { nonce: bypassNonce },
    })
    expect(bypassGrant.status).toBe(200)
    expect(await bypassApi.kv.get(`nonce:${bypassNonce}`)).toBeNull()
    expect(
      (await call(bypassApi.app, 'POST', '/v1/ads/nonce', { token: bypassGuest.token })).status,
    ).toBe(409)
    expect(
      (await call(bypassApi.app, 'POST', '/v1/tokens/grant', { body: { nonce: bypassNonce } })).status,
    ).toBe(401)
  })

  test('paid grant needs no nonce, verifies cryptographically, and leaves zero token material in KV/accounts', async () => {
    const api = await createTestApi()
    const { token } = await createSignedInAccount(api.app, { email: 'paid@example.com' })
    await call(api.app, 'POST', '/v1/billing/dev', { token, body: {} })

    const minted = await mintUnlinkableToken(api, token)
    expect(decodeInfo(minted.infoBytes).tier).toBe('paid')
    expect(await verifyToken(api.publicKey, minted.signature, minted.prepared, minted.infoBytes)).toBe(
      true,
    )

    const stored = [...(await api.kv.values()), ...(await api.accounts.values())].join('\n')
    expect(stored).not.toContain(Buffer.from(minted.prepared).toString('base64'))
    expect(stored).not.toContain(minted.blindSig)
    expect(await api.kv.get(`grant:${minted.grant.grantId}`)).toBeNull()
  }, 20_000)

  test('two tokens minted in the same UTC slot share identical info bytes and avoid exact account timestamps', async () => {
    const slotSeconds = 6 * 3600
    const local = await createTestApi({ env: { TOKEN_EXP_SLOT_SECONDS: String(slotSeconds) } })
    const slotStartMs = Date.UTC(2026, 10, 15, 6, 0, 0)

    local.clock.set(slotStartMs + 12_000)
    const userA = await createSignedInAccount(local.app, { email: 'slot-a@example.com' })
    const mintedA = await mintUnlinkableToken(local, userA.token)
    expect(local.log.text()).not.toContain('/v1/tokens/sign')

    local.clock.set(slotStartMs + 4 * 3600 * 1000 + 51 * 60 * 1000 + 37_000)
    const userB = await createSignedInAccount(local.app, { email: 'slot-b@example.com' })
    const grantBRes = await call(local.app, 'POST', '/v1/tokens/grant', {
      token: userB.token,
      body: {},
    })
    const grantB = (await grantBRes.json()) as { info: string }

    expect(mintedA.grant.info).toBe(grantB.info)
    expect(decodeInfo(mintedA.infoBytes).exp % slotSeconds).toBe(0)

    expect((await local.accounts.findById(userA.account.id))?.accessExpiresAt).toBeNull()
    expect((await local.accounts.findById(userB.account.id))?.accessExpiresAt).toBeNull()

    // Paid tokens in the same slot also share byte-identical info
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
    const owner = await createSignedInAccount(local.app, { email: 'grant-owner@example.com' })
    const intruder = await createSignedInAccount(local.app, { email: 'grant-intruder@example.com' })

    const grantRes = await call(local.app, 'POST', '/v1/tokens/grant', {
      token: owner.token,
      body: {},
    })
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
    expect([first.status, second.status].sort((a, b) => a - b)).toEqual([200, 400])
    expect(await local.kv.get(`grant:${grant.grantId}`)).toBeNull()
  }, 20_000)

  test('supports v2 batch spare minting, enforces Option 3A monthly free budget, and separates buckets', async () => {
    const api = await createTestApi({
      env: { FREE_16M_MONTHLY_TOKENS: '4', FREE_256M_MONTHLY_TOKENS: '2' },
    })
    const { token } = await createSignedInAccount(api.app, { email: 'v2free@example.com' })

    // Batch grant 3 x free_16m tokens
    const grantRes = await call(api.app, 'POST', '/v1/tokens/grant', {
      token,
      body: { tokenVersion: 2, tierHint: 'free_16m', count: 3 },
    })
    expect(grantRes.status).toBe(200)
    const grant = (await grantRes.json()) as {
      grantId: string
      info: string
      tokenVersion: number
      count: number
      tokenBudget: { free_16m: { used: number; limit: number; remaining: number } }
    }
    expect(grant.tokenVersion).toBe(2)
    expect(grant.count).toBe(3)
    expect(grant.tokenBudget.free_16m).toEqual({ used: 0, limit: 4, remaining: 4 })

    const infoBytes = new Uint8Array(Buffer.from(grant.info, 'base64'))
    expect(decodeInfo(infoBytes).v).toBe(2)
    expect(decodeInfo(infoBytes).tier).toBe('free_16m')

    const b0 = await prepareAndBlind(
      api.publicKey,
      crypto.getRandomValues(new Uint8Array(32)),
      infoBytes,
    )
    // Mismatched batch length rejected
    const wrongLen = await call(api.app, 'POST', '/v1/tokens/sign', {
      token,
      body: {
        grantId: grant.grantId,
        blindedMsgs: [Buffer.from(b0.blindedMsg).toString('base64')],
      },
    })
    expect(wrongLen.status).toBe(400)

    // Mint and sign 3 x free_16m batch
    const batch = await mintUnlinkableToken(api, token, {
      tokenVersion: 2,
      tierHint: 'free_16m',
      count: 3,
    })
    expect(batch.tokens).toHaveLength(3)
    for (const item of batch.tokens) {
      expect(await verifyToken(api.publicKey, item.signature, item.prepared, batch.infoBytes)).toBe(
        true,
      )
    }

    // Requesting 2 more free_16m exceeds remaining budget (1 left out of 4)
    const overBudget = await call(api.app, 'POST', '/v1/tokens/grant', {
      token,
      body: { tokenVersion: 2, tierHint: 'free_16m', count: 2 },
    })
    expect(overBudget.status).toBe(403)
    expect(await overBudget.json()).toMatchObject({ error: 'token_budget_exceeded' })

    // free_256m bucket is separate and still has 2 remaining
    const largeGrant = await call(api.app, 'POST', '/v1/tokens/grant', {
      token,
      body: { tokenVersion: 2, tierHint: 'free_256m', count: 1 },
    })
    expect(largeGrant.status).toBe(200)
    const largeBody = (await largeGrant.json()) as { info: string }
    expect(decodeInfo(new Uint8Array(Buffer.from(largeBody.info, 'base64'))).tier).toBe('free_256m')
    expect(api.config.free16mMonthlyTokens).toBe(4)
  }, 20_000)

  test('enforces LEGACY_V1_SUNSET_AT on grant and sign while keeping v2 working, and enforces sign rate limit', async () => {
    const sunsetAtMs = 1_800_000_000_000
    const { app, clock, publicKey } = await createTestApi({
      env: { LEGACY_V1_SUNSET_AT: String(sunsetAtMs) },
    })
    clock.set(sunsetAtMs - 10_000)
    const { token } = await createSignedInAccount(app, { email: 'sunset@example.com' })

    const beforeGrant = await call(app, 'POST', '/v1/tokens/grant', { token })
    expect(beforeGrant.status).toBe(200)
    const grantedBefore = (await beforeGrant.json()) as { grantId: string; info: string }

    clock.set(sunsetAtMs + 1000)
    const afterV1Grant = await call(app, 'POST', '/v1/tokens/grant', { token })
    expect(afterV1Grant.status).toBe(403)
    expect(await afterV1Grant.json()).toEqual({ error: 'legacy_token_sunset' })

    // Pre-sunset v1 grant cannot be signed post-sunset either
    const blinded = await prepareAndBlind(
      publicKey,
      crypto.getRandomValues(new Uint8Array(32)),
      new Uint8Array(Buffer.from(grantedBefore.info, 'base64')),
    )
    const afterV1Sign = await call(app, 'POST', '/v1/tokens/sign', {
      token,
      body: {
        grantId: grantedBefore.grantId,
        blindedMsg: Buffer.from(blinded.blindedMsg).toString('base64'),
      },
    })
    expect(afterV1Sign.status).toBe(403)
    expect(await afterV1Sign.json()).toEqual({ error: 'legacy_token_sunset' })

    // v2 grant still works after v1 sunset
    expect(
      (await call(app, 'POST', '/v1/tokens/grant', { token, body: { tokenVersion: 2 } })).status,
    ).toBe(200)

    // Sign rate limit (60/hour)
    const { app: rlApp, kv: rlKv } = await createTestApi()
    const rlUser = await createSignedInAccount(rlApp, { email: 'sign-rl@example.com' })
    await rlKv.incrBy(`rate:sign:${rlUser.account.id}`, 60, 3600)
    const rlSign = await call(rlApp, 'POST', '/v1/tokens/sign', {
      token: rlUser.token,
      body: {
        grantId: 'g'.repeat(16),
        blindedMsg: Buffer.alloc(256, 1).toString('base64'),
      },
    })
    expect(rlSign.status).toBe(429)
  })
})
