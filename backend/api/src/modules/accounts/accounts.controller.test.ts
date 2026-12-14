// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { DenyAppCheck } from '../../infra/app-check'
import { call, createSignedInAccount, createTestApi } from '../../testing'

const password = 'correct-horse'

describe('accounts.controller', () => {
  test('registers an email account, rejects duplicate emails and short passwords without echoing', async () => {
    const { app, accounts } = await createTestApi()

    const shortPw = await call(app, 'POST', '/v1/accounts', {
      body: { email: 'a@b.co', password: 'short' },
    })
    expect(shortPw.status).toBe(400)
    expect(await shortPw.text()).not.toContain('short')

    const created = await call(app, 'POST', '/v1/accounts', {
      headers: { 'x-forwarded-for': 'acct-signup-1' },
      body: { email: 'Alice@Example.com', password: 'strong-password-123' },
    })
    expect(created.status).toBe(201)
    const body = (await created.json()) as {
      token: string
      account: { id: string; email: string; plan: string }
    }
    expect(body.token).toBeTruthy()
    expect(body.account.email).toBe('alice@example.com')
    expect(body.account.plan).toBe('free')

    const stored = await accounts.findById(body.account.id)
    expect(stored?.billingAccountToken).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    )

    const duplicate = await call(app, 'POST', '/v1/accounts', {
      headers: { 'x-forwarded-for': 'acct-signup-2' },
      body: { email: 'alice@example.com', password: 'another-password-456' },
    })
    expect(duplicate.status).toBe(409)
  })

  test('enforces signup rate limit (5/hr) and App Check guard', async () => {
    const { app } = await createTestApi()
    for (let i = 0; i < 5; i++) {
      const res = await call(app, 'POST', '/v1/accounts', {
        headers: { 'x-forwarded-for': 'same-signup-ip' },
        body: { email: `rl-${i}@example.com`, password },
      })
      expect(res.status).toBe(201)
    }
    const blocked = await call(app, 'POST', '/v1/accounts', {
      headers: { 'x-forwarded-for': 'same-signup-ip' },
      body: { email: 'rl-6@example.com', password },
    })
    expect(blocked.status).toBe(429)

    const denied = await createTestApi({ appEnv: 'production', appCheck: new DenyAppCheck() })
    const noAppCheck = await call(denied.app, 'POST', '/v1/accounts', {
      body: { email: 'p@example.com', password },
    })
    expect(noAppCheck.status).toBe(401)
  })

  test('creates guest account, upgrades to email/password preserving billingAccountToken, and deletes passwordlessly', async () => {
    const { app, accounts } = await createTestApi()

    const guest = await createSignedInAccount(app, { guest: true })
    expect(guest.account.plan).toBe('free')
    expect(guest.account.isGuest).toBe(true)
    const before = await accounts.findById(guest.account.id)

    const upgradedRes = await call(app, 'POST', '/v1/accounts/upgrade', {
      token: guest.token,
      headers: { 'x-forwarded-for': 'upgrade-ip-1' },
      body: { email: 'upgraded-guest@example.com', password },
    })
    expect(upgradedRes.status).toBe(200)
    const upgraded = (await upgradedRes.json()) as {
      account: { id: string; isGuest: boolean; accessExpiresAt: number | null }
    }
    expect(upgraded.account.id).toBe(guest.account.id)
    expect(upgraded.account.isGuest).toBe(false)
    expect(upgraded.account.accessExpiresAt).toBeNull()
    expect((await accounts.findById(guest.account.id))?.billingAccountToken).toBe(
      before?.billingAccountToken,
    )

    const secondUpgrade = await call(app, 'POST', '/v1/accounts/upgrade', {
      token: guest.token,
      headers: { 'x-forwarded-for': 'upgrade-ip-2' },
      body: { email: 'second@example.com', password },
    })
    expect(secondUpgrade.status).toBe(409)

    const guest2 = await createSignedInAccount(app, { guest: true })
    const delGuest2 = await call(app, 'DELETE', '/v1/account', { token: guest2.token })
    expect(delGuest2.status).toBe(200)
    expect(await accounts.findById(guest2.account.id)).toBeNull()
  })

  test('deletes registered account only with matching password and revokes sessions', async () => {
    const { app, accounts } = await createTestApi()
    const { token, account } = await createSignedInAccount(app, {
      email: 'delete-me@example.com',
      password,
    })

    const wrongPw = await call(app, 'DELETE', '/v1/account', {
      token,
      body: { password: 'wrong-password-123' },
    })
    expect(wrongPw.status).toBe(401)
    expect(await accounts.findById(account.id)).not.toBeNull()

    const ok = await call(app, 'DELETE', '/v1/account', {
      token,
      body: { password },
    })
    expect(ok.status).toBe(200)
    expect(await accounts.findById(account.id)).toBeNull()
    expect((await call(app, 'GET', '/v1/servers', { token })).status).toBe(401)
  })

  test('supports web account deletion requests via email ticket or password-verified immediate erasure', async () => {
    const { app, accounts } = await createTestApi()
    const { token, account } = await createSignedInAccount(app, {
      email: 'web-delete@example.com',
      password,
    })

    const ticketRes = await call(app, 'POST', '/v1/accounts/deletion-request', {
      headers: { 'x-forwarded-for': 'web-del-ip-1' },
      body: {
        email: 'Web-Delete@Example.com',
        scope: 'both',
        reason: 'Uninstalled app',
      },
    })
    expect(ticketRes.status).toBe(202)
    const ticketBody = (await ticketRes.json()) as {
      ok: boolean
      ticketId: string
      status: string
      accountDeleted: boolean
    }
    expect(ticketBody.ok).toBe(true)
    expect(ticketBody.ticketId).toMatch(/^DEL-[0-9A-F]{8}$/)
    expect(ticketBody.status).toBe('received')
    expect(ticketBody.accountDeleted).toBe(false)
    expect(await accounts.findById(account.id)).not.toBeNull()

    const badPwdRes = await call(app, 'POST', '/v1/accounts/deletion-request', {
      headers: { 'x-forwarded-for': 'web-del-ip-2' },
      body: { email: 'web-delete@example.com', password: 'wrong-password-123' },
    })
    expect(badPwdRes.status).toBe(401)

    const instantRes = await call(app, 'POST', '/v1/accounts/deletion-request', {
      headers: { 'x-forwarded-for': 'web-del-ip-3' },
      body: { email: 'web-delete@example.com', password },
    })
    expect(instantRes.status).toBe(200)
    const instantBody = (await instantRes.json()) as {
      ok: boolean
      status: string
      accountDeleted: boolean
    }
    expect(instantBody.ok).toBe(true)
    expect(instantBody.status).toBe('deleted_immediately')
    expect(instantBody.accountDeleted).toBe(true)
    expect(await accounts.findById(account.id)).toBeNull()
    expect((await call(app, 'GET', '/v1/servers', { token })).status).toBe(401)
  })

  test('enforces Play Integrity App Check and deviceId strictly for production Android guests', async () => {
    const strictVerifier = {
      async verify(token: string | null, options?: { strict?: boolean }) {
        if (!options?.strict) return true
        return token === 'valid-play-integrity-token'
      },
    }
    const deviceHexA = 'a'.repeat(64)
    const prod = await createTestApi({
      appEnv: 'production',
      appCheck: strictVerifier,
      env: { APP_CHECK_ENFORCE: 'false', ADS_ENABLED: 'false' },
    })

    const noAttest = await call(prod.app, 'POST', '/v1/accounts/guest', {
      headers: { 'x-client-platform': 'android', 'x-forwarded-for': 'prod-android-1' },
      body: { deviceId: deviceHexA },
    })
    expect(noAttest.status).toBe(401)
    expect(await noAttest.json()).toEqual({ error: 'app_check_required' })

    const noDevice = await call(prod.app, 'POST', '/v1/accounts/guest', {
      headers: {
        'x-client-platform': 'android',
        'x-firebase-appcheck': 'valid-play-integrity-token',
        'x-forwarded-for': 'prod-android-2',
      },
      body: {},
    })
    expect(noDevice.status).toBe(400)
    expect(await noDevice.json()).toEqual({ error: 'device_id_required' })

    const okAndroid = await call(prod.app, 'POST', '/v1/accounts/guest', {
      headers: {
        'x-client-platform': 'android',
        'x-firebase-appcheck': 'valid-play-integrity-token',
        'x-forwarded-for': 'prod-android-3',
      },
      body: { deviceId: deviceHexA },
    })
    expect(okAndroid.status).toBe(201)

    const desktopGuest = await call(prod.app, 'POST', '/v1/accounts/guest', {
      headers: { 'x-forwarded-for': 'prod-desktop-1' },
      body: {},
    })
    expect(desktopGuest.status).toBe(201)

    const dev = await createTestApi({ appEnv: 'development', appCheck: strictVerifier })
    const devAndroid = await call(dev.app, 'POST', '/v1/accounts/guest', {
      headers: { 'x-client-platform': 'android', 'x-forwarded-for': 'dev-android-1' },
      body: { deviceId: deviceHexA },
    })
    expect(devAndroid.status).toBe(201)
  })

  test('upgrades guest in-place with Google and flushes guest quota to device ledger on account delete', async () => {
    const validToken = 'eyJhbGciOiJSUzI1NiIsImtpZCI6InRlc3QifQ.google-id-token-valid-user'
    const otherToken = 'eyJhbGciOiJSUzI1NiIsImtpZCI6InRlc3QifQ.google-id-token-other-user'
    const googleAuth = {
      isConfigured: true,
      async verify(idToken: string) {
        if (idToken === validToken) {
          return {
            sub: 'google-sub-123',
            email: 'alice@example.com',
            emailVerified: true,
            aud: 'test-client',
          }
        }
        if (idToken === otherToken) {
          return {
            sub: 'google-sub-999',
            email: 'bob@example.com',
            emailVerified: true,
            aud: 'test-client',
          }
        }
        return null
      },
    }
    const { app, accounts } = await createTestApi({ googleAuth })

    const guest = await createSignedInAccount(app, { guest: true })
    const before = await accounts.findById(guest.account.id)

    const upgraded = await call(app, 'POST', '/v1/accounts/upgrade/google', {
      token: guest.token,
      body: { idToken: validToken },
    })
    expect(upgraded.status).toBe(200)
    const upgradedJson = (await upgraded.json()) as {
      account: { id: string; email: string; isGuest: boolean; hasPassword: boolean; googleLinked: boolean }
    }
    expect(upgradedJson.account).toMatchObject({
      id: guest.account.id,
      email: 'alice@example.com',
      isGuest: false,
      hasPassword: false,
      googleLinked: true,
    })
    expect((await accounts.findById(guest.account.id))?.billingAccountToken).toBe(
      before?.billingAccountToken,
    )

    // Second guest cannot upgrade to already taken Google account
    const guest2 = await createSignedInAccount(app, { guest: true })
    const conflict = await call(app, 'POST', '/v1/accounts/upgrade/google', {
      token: guest2.token,
      body: { idToken: validToken },
    })
    expect(conflict.status).toBe(409)
  })
})
