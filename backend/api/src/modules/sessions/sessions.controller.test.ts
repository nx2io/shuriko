// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { call, createSignedInAccount, createTestApi } from '../../testing'

const password = 'strong-password-123'

describe('sessions.controller', () => {
  test('POST /v1/sessions logs in with case-insensitive email, rejects bad credentials, and revokes single session on DELETE', async () => {
    const { app } = await createTestApi()
    await createSignedInAccount(app, { email: 'sess@example.com', password })

    const badLogin = await call(app, 'POST', '/v1/sessions', {
      body: { email: 'sess@example.com', password: 'wrong-password' },
    })
    expect(badLogin.status).toBe(401)

    const missing = await call(app, 'POST', '/v1/sessions', {
      body: { email: 'missing@example.com', password },
    })
    expect(missing.status).toBe(401)
    expect(await missing.json()).toEqual({ error: 'invalid_credentials' })

    const login1 = await call(app, 'POST', '/v1/sessions', {
      body: { email: 'Sess@Example.com', password },
    })
    expect(login1.status).toBe(200)
    const { token: token1 } = (await login1.json()) as { token: string }

    const login2 = await call(app, 'POST', '/v1/sessions', {
      body: { email: 'sess@example.com', password },
    })
    expect(login2.status).toBe(200)
    const { token: token2 } = (await login2.json()) as { token: string }

    // Revoking token1 leaves token2 active
    const logout = await call(app, 'DELETE', '/v1/sessions', { token: token1 })
    expect(logout.status).toBe(200)
    expect((await call(app, 'GET', '/v1/billing/status', { token: token1 })).status).toBe(401)
    expect((await call(app, 'GET', '/v1/billing/status', { token: token2 })).status).toBe(200)
  })

  test('enforces login rate limits per IP and per email', async () => {
    const { app } = await createTestApi()
    await createSignedInAccount(app, { email: 'ratelim@example.com', password })

    for (let i = 0; i < 10; i++) {
      const res = await call(app, 'POST', '/v1/sessions', {
        headers: { 'x-forwarded-for': `login-ip-${i}` },
        body: { email: 'ratelim@example.com', password: 'wrong-password' },
      })
      expect(res.status).toBe(401)
    }
    const emailBlocked = await call(app, 'POST', '/v1/sessions', {
      headers: { 'x-forwarded-for': 'login-ip-11' },
      body: { email: 'ratelim@example.com', password },
    })
    expect(emailBlocked.status).toBe(429)
  })

  test('persists registered account bandwidth across logout and re-login including final logout deltaBytes flush', async () => {
    const local = await createTestApi()
    const email = 'persist-bandwidth@example.com'

    const signup = await createSignedInAccount(local.app, { email, password })
    expect(signup.quota?.usedBytes).toBe(0)

    const reportRes = await call(local.app, 'POST', '/v1/quota/report', {
      token: signup.token,
      body: { deltaBytes: 300_000_000 },
    })
    expect(reportRes.status).toBe(200)
    expect(((await reportRes.json()) as { usedBytes: number }).usedBytes).toBe(300_000_000)

    // Logout with unacknowledged final deltaBytes persisted atomically before revocation
    const logoutRes = await call(local.app, 'DELETE', '/v1/sessions', {
      token: signup.token,
      body: { deltaBytes: 150_000_000 },
    })
    expect(logoutRes.status).toBe(200)
    const logoutBody = (await logoutRes.json()) as {
      ok: boolean
      quota?: { usedBytes: number }
    }
    expect(logoutBody.ok).toBe(true)
    expect(logoutBody.quota?.usedBytes).toBe(450_000_000)

    expect((await call(local.app, 'GET', '/v1/quota', { token: signup.token })).status).toBe(401)

    const loginRes = await call(local.app, 'POST', '/v1/sessions', {
      body: { email, password },
    })
    expect(loginRes.status).toBe(200)
    const loginBody = (await loginRes.json()) as {
      token: string
      quota: { usedBytes: number; exceeded: boolean }
    }
    expect(loginBody.quota.usedBytes).toBe(450_000_000)
    expect(loginBody.quota.exceeded).toBe(false)

    const quotaAfterLogin = await call(local.app, 'GET', '/v1/quota', {
      token: loginBody.token,
    })
    expect(quotaAfterLogin.status).toBe(200)
    expect(((await quotaAfterLogin.json()) as { usedBytes: number }).usedBytes).toBe(450_000_000)
  })

  test('persists guest quota across logout, account deletion, and app-data reset while keeping registered accounts isolated', async () => {
    const local = await createTestApi()
    const deviceHexA = 'a'.repeat(64)
    const deviceHexB = 'b'.repeat(64)
    const oneGiB = 1024 * 1024 * 1024
    const fiveGiB = 5 * oneGiB

    const guest1 = await createSignedInAccount(local.app, {
      guest: true,
      deviceId: deviceHexA,
      headers: { 'x-client-platform': 'android' },
    })
    expect(guest1.account.isGuest).toBe(true)
    expect(guest1.quota?.usedBytes).toBe(0)

    const reported = await call(local.app, 'POST', '/v1/quota/report', {
      token: guest1.token,
      headers: { 'x-client-platform': 'android' },
      body: { deltaBytes: Math.floor(1.5 * oneGiB) },
    })
    expect(reported.status).toBe(200)

    // Logout + re-entering Guest Mode resumes same guest & usage
    expect((await call(local.app, 'DELETE', '/v1/sessions', { token: guest1.token })).status).toBe(
      200,
    )
    const resumedRes = await call(local.app, 'POST', '/v1/accounts/guest', {
      headers: { 'x-client-platform': 'android', 'x-forwarded-for': 'guest-quota-ip-2' },
      body: { deviceId: deviceHexA },
    })
    expect(resumedRes.status).toBe(200)
    const resumed = (await resumedRes.json()) as {
      token: string
      account: { id: string }
      quota: { usedBytes: number; exceeded: boolean }
    }
    expect(resumed.account.id).toBe(guest1.account.id)
    expect(resumed.quota.usedBytes).toBe(Math.floor(1.5 * oneGiB))
    expect(resumed.quota.exceeded).toBe(false)

    // Hit 5 GiB cap then delete guest account
    const capReport = await call(local.app, 'POST', '/v1/quota/report', {
      token: resumed.token,
      headers: { 'x-client-platform': 'android' },
      body: { deltaBytes: fiveGiB - Math.floor(1.5 * oneGiB) },
    })
    expect(((await capReport.json()) as { exceeded: boolean }).exceeded).toBe(true)
    expect(
      (await call(local.app, 'DELETE', '/v1/account', { token: resumed.token, body: {} })).status,
    ).toBe(200)

    // Fresh guest on same device inherits 5 GiB used
    const fresh = await createSignedInAccount(local.app, {
      guest: true,
      deviceId: deviceHexA,
      headers: { 'x-client-platform': 'android' },
    })
    expect(fresh.account.id).not.toBe(guest1.account.id)
    expect(fresh.quota?.usedBytes).toBe(fiveGiB)
    expect(fresh.quota?.exceeded).toBe(true)

    // Separate registered account on same device keeps its own 0-byte quota
    const reg = await createSignedInAccount(local.app, {
      email: 'separate-registered@example.com',
      password,
      headers: { 'x-client-platform': 'android', 'x-device-id': deviceHexA },
    })
    expect(reg.quota?.usedBytes).toBe(0)

    // Another device starts with 0 bytes
    const other = await createSignedInAccount(local.app, {
      guest: true,
      deviceId: deviceHexB,
      headers: { 'x-client-platform': 'android' },
    })
    expect(other.quota?.usedBytes).toBe(0)
  })

  test('backfills guestDeviceKey from X-Device-Id during quota report and carries guest usage forward on upgrade', async () => {
    const local = await createTestApi()
    const deviceHex = 'd'.repeat(64)
    const guest = await createSignedInAccount(local.app, { guest: true })

    const reportRes = await call(local.app, 'POST', '/v1/quota/report', {
      token: guest.token,
      headers: { 'x-device-id': deviceHex },
      body: { deltaBytes: 600_000_000 },
    })
    expect(reportRes.status).toBe(200)
    expect(((await reportRes.json()) as { usedBytes: number }).usedBytes).toBe(600_000_000)

    await call(local.app, 'DELETE', '/v1/sessions', { token: guest.token })
    const resumedRes = await call(local.app, 'POST', '/v1/accounts/guest', {
      headers: { 'x-forwarded-for': 'backfill-guest-ip-2' },
      body: { deviceId: deviceHex },
    })
    expect(resumedRes.status).toBe(200)
    const resumed = (await resumedRes.json()) as {
      token: string
      account: { id: string }
      quota: { usedBytes: number }
    }
    expect(resumed.account.id).toBe(guest.account.id)
    expect(resumed.quota.usedBytes).toBe(600_000_000)

    // Upgrading carries usage forward while preserving device ledger for subsequent guests
    const upgradeRes = await call(local.app, 'POST', '/v1/accounts/upgrade', {
      token: resumed.token,
      body: { email: 'upgraded-backfill@example.com', password },
    })
    expect(upgradeRes.status).toBe(200)
    expect(((await upgradeRes.json()) as { quota: { usedBytes: number } }).quota.usedBytes).toBe(
      600_000_000,
    )

    const nextGuest = await createSignedInAccount(local.app, { guest: true, deviceId: deviceHex })
    expect(nextGuest.account.id).not.toBe(guest.account.id)
    expect(nextGuest.quota?.usedBytes).toBe(600_000_000)
  })

  test('Google Sign-In creates passwordless accounts, auto-links email accounts, and deletes only with matching Google token', async () => {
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

    const login = await call(app, 'POST', '/v1/sessions/google', {
      body: { idToken: validToken },
    })
    expect(login.status).toBe(201)
    const created = (await login.json()) as {
      token: string
      account: { id: string; email: string; isGuest: boolean; hasPassword: boolean; googleLinked: boolean }
    }
    expect(created.account).toMatchObject({
      email: 'alice@example.com',
      isGuest: false,
      hasPassword: false,
      googleLinked: true,
    })

    expect(
      (
        await call(app, 'POST', '/v1/sessions', {
          body: { email: 'alice@example.com', password: 'not-a-real-password-123' },
        })
      ).status,
    ).toBe(401)

    expect(
      (
        await call(app, 'DELETE', '/v1/account', {
          token: created.token,
          body: { googleIdToken: otherToken },
        })
      ).status,
    ).toBe(401)

    expect(
      (
        await call(app, 'DELETE', '/v1/account', {
          token: created.token,
          body: { googleIdToken: validToken },
        })
      ).status,
    ).toBe(200)
    expect(await accounts.findById(created.account.id)).toBeNull()

    // Auto-links verified Google identity onto an existing email/password account
    const { account: emailAcct } = await createSignedInAccount(app, {
      email: 'alice@example.com',
      password,
    })
    const linkedRes = await call(app, 'POST', '/v1/sessions/google', {
      body: { idToken: validToken },
    })
    expect(linkedRes.status).toBe(200)
    expect(await linkedRes.json()).toMatchObject({
      account: { id: emailAcct.id, hasPassword: true, googleLinked: true },
    })
  })
})
