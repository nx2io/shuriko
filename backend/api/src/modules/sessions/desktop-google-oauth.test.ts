// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'

import { loadConfig } from '../../config'
import type { GoogleIdTokenVerifier, GoogleOAuthCodeExchanger } from '../../infra/google'
import { call, createTestApi } from '../../testing'
import { resolvePublicApiBaseUrl } from './desktop-google-oauth'

function pkcePair(seed: string) {
  const codeVerifier = `${seed}_${'a'.repeat(44)}`.slice(0, 64)
  const codeChallenge = createHash('sha256').update(codeVerifier, 'utf8').digest('base64url')
  const clientState = `state_${seed}_${'b'.repeat(24)}`.slice(0, 32)
  return { codeVerifier, codeChallenge, clientState }
}

function createStubGoogleDesktopAuth(options?: {
  sub?: string
  email?: string
  overrideNonce?: string
}) {
  let lastNonce: string | undefined
  const sub = options?.sub ?? 'google-desktop-sub-1'
  const email = options?.email ?? 'desktop.user@example.com'

  const googleOAuth: GoogleOAuthCodeExchanger = {
    isConfigured: true,
    clientId: 'desktop-web-client-id.apps.googleusercontent.com',
    async exchangeCode({ code, redirectUri }) {
      if (code === 'bad-code' || !redirectUri.endsWith('/v1/sessions/google/desktop/callback')) {
        return null
      }
      return { idToken: `id-token-for:${code}` }
    },
  }

  const googleAuth: GoogleIdTokenVerifier = {
    isConfigured: true,
    async verify(idToken) {
      if (!idToken.startsWith('id-token-for:')) {
        return null
      }
      return {
        sub,
        email,
        emailVerified: true,
        aud: googleOAuth.clientId,
        nonce: options?.overrideNonce ?? lastNonce,
      }
    },
  }

  return {
    googleOAuth,
    googleAuth,
    captureNonceFromAuthorizeUrl(authorizeUrl: string) {
      const parsed = new URL(authorizeUrl)
      lastNonce = parsed.searchParams.get('nonce') ?? undefined
      return {
        state: parsed.searchParams.get('state') ?? '',
        nonce: lastNonce ?? '',
        redirectUri: parsed.searchParams.get('redirect_uri') ?? '',
        clientId: parsed.searchParams.get('client_id') ?? '',
      }
    },
  }
}

describe('desktop browser Google OAuth flow', () => {
  test('resolvePublicApiBaseUrl honors config override and sanitized forwarded headers', () => {
    const withConfigured = loadConfig({ PUBLIC_API_BASE_URL: 'https://api.shuriko.test/' })
    expect(
      resolvePublicApiBaseUrl(withConfigured, new Request('http://internal.local/start')),
    ).toBe('https://api.shuriko.test')

    const fallbackCfg = loadConfig({})
    expect(
      resolvePublicApiBaseUrl(
        fallbackCfg,
        new Request('http://internal.local/start', {
          headers: {
            'x-forwarded-proto': 'https',
            'x-forwarded-host': 'edge.shuriko.test:8443',
          },
        }),
      ),
    ).toBe('https://edge.shuriko.test:8443')
  })

  test('returns 503 google_auth_unavailable when backend OAuth client secret is not configured', async () => {
    const { app } = await createTestApi()
    const pkce = pkcePair('unconfigured')
    const res = await call(app, 'POST', '/v1/sessions/google/desktop/start', {
      body: {
        purpose: 'login',
        loopbackPort: 45123,
        codeChallenge: pkce.codeChallenge,
        clientState: pkce.clientState,
      },
    })
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'google_auth_unavailable' })
  })

  test('completes full backend-brokered login with PKCE, nonce verification, and zero-PII logs', async () => {
    const stub = createStubGoogleDesktopAuth()
    const { app, log } = await createTestApi({
      googleAuth: stub.googleAuth,
      googleOAuth: stub.googleOAuth,
      env: { PUBLIC_API_BASE_URL: 'https://api.shuriko.test' },
    })
    const pkce = pkcePair('login1')

    const startRes = await call(app, 'POST', '/v1/sessions/google/desktop/start', {
      body: {
        purpose: 'login',
        loopbackPort: 49210,
        codeChallenge: pkce.codeChallenge,
        clientState: pkce.clientState,
      },
    })
    expect(startRes.status).toBe(200)
    const started = (await startRes.json()) as { authorizeUrl: string; expiresAt: number }
    const captured = stub.captureNonceFromAuthorizeUrl(started.authorizeUrl)
    expect(captured.clientId).toBe('desktop-web-client-id.apps.googleusercontent.com')
    expect(captured.redirectUri).toBe(
      'https://api.shuriko.test/v1/sessions/google/desktop/callback',
    )

    const callbackRes = await call(
      app,
      'GET',
      `/v1/sessions/google/desktop/callback?state=${encodeURIComponent(captured.state)}&code=google-auth-code-123`,
    )
    expect(callbackRes.status).toBe(302)
    const location = callbackRes.headers.get('location') ?? ''
    expect(location.startsWith('http://127.0.0.1:49210/callback?')).toBe(true)
    const loopbackUrl = new URL(location)
    expect(loopbackUrl.searchParams.get('state')).toBe(pkce.clientState)
    const handoffCode = loopbackUrl.searchParams.get('code') ?? ''
    expect(handoffCode.length).toBeGreaterThan(20)

    // State replay must be rejected with a static HTML error page
    const replayCallback = await call(
      app,
      'GET',
      `/v1/sessions/google/desktop/callback?state=${encodeURIComponent(captured.state)}&code=google-auth-code-123`,
    )
    expect(replayCallback.status).toBe(400)
    expect(replayCallback.headers.get('content-security-policy')).toContain("default-src 'none'")

    // Wrong PKCE verifier fails and consumes the single-use handoff code
    const wrongVerifier = await call(app, 'POST', '/v1/sessions/google/desktop/complete', {
      body: {
        handoffCode,
        codeVerifier: 'wrong_verifier_value_that_does_not_match_1234567890',
      },
    })
    expect(wrongVerifier.status).toBe(401)

    // Start a fresh flow and redeem with the valid PKCE verifier
    const pkce2 = pkcePair('login2')
    const start2 = await call(app, 'POST', '/v1/sessions/google/desktop/start', {
      body: {
        purpose: 'login',
        loopbackPort: 49211,
        codeChallenge: pkce2.codeChallenge,
        clientState: pkce2.clientState,
      },
    })
    const captured2 = stub.captureNonceFromAuthorizeUrl(
      ((await start2.json()) as { authorizeUrl: string }).authorizeUrl,
    )
    const cb2 = await call(
      app,
      'GET',
      `/v1/sessions/google/desktop/callback?state=${encodeURIComponent(captured2.state)}&code=google-auth-code-456`,
    )
    const handoff2 = new URL(cb2.headers.get('location') ?? '').searchParams.get('code') ?? ''

    const completeRes = await call(app, 'POST', '/v1/sessions/google/desktop/complete', {
      body: { handoffCode: handoff2, codeVerifier: pkce2.codeVerifier },
    })
    expect(completeRes.status).toBe(201)
    const completed = (await completeRes.json()) as {
      token: string
      account: { email: string; hasPassword: boolean; googleLinked: boolean; isGuest: boolean }
    }
    expect(completed.token.length).toBeGreaterThan(20)
    expect(completed.account.email).toBe('desktop.user@example.com')
    expect(completed.account.isGuest).toBe(false)
    expect(completed.account.hasPassword).toBe(false)
    expect(completed.account.googleLinked).toBe(true)

    // Replay of consumed handoff code is rejected
    const replayComplete = await call(app, 'POST', '/v1/sessions/google/desktop/complete', {
      body: { handoffCode: handoff2, codeVerifier: pkce2.codeVerifier },
    })
    expect(replayComplete.status).toBe(401)

    // Privacy log allowlist: logs must never contain email, auth code, handoff code, or token
    const logText = log.text()
    expect(logText).not.toContain('desktop.user@example.com')
    expect(logText).not.toContain('google-auth-code-456')
    expect(logText).not.toContain(handoff2)
    expect(logText).not.toContain(completed.token)
  })

  test('rejects invalid loopback ports, maps browser cancellation, and enforces OIDC nonce match', async () => {
    const stub = createStubGoogleDesktopAuth({ overrideNonce: 'mismatched-nonce' })
    const { app } = await createTestApi({
      googleAuth: stub.googleAuth,
      googleOAuth: stub.googleOAuth,
    })
    const pkce = pkcePair('guards')

    const badPort = await call(app, 'POST', '/v1/sessions/google/desktop/start', {
      body: {
        purpose: 'login',
        loopbackPort: 80,
        codeChallenge: pkce.codeChallenge,
        clientState: pkce.clientState,
      },
    })
    expect(badPort.status).toBe(400)

    // Cancellation redirect
    const startCancel = await call(app, 'POST', '/v1/sessions/google/desktop/start', {
      body: {
        purpose: 'login',
        loopbackPort: 51234,
        codeChallenge: pkce.codeChallenge,
        clientState: pkce.clientState,
      },
    })
    const cancelMeta = stub.captureNonceFromAuthorizeUrl(
      ((await startCancel.json()) as { authorizeUrl: string }).authorizeUrl,
    )
    const cancelCb = await call(
      app,
      'GET',
      `/v1/sessions/google/desktop/callback?state=${encodeURIComponent(cancelMeta.state)}&error=access_denied`,
    )
    expect(cancelCb.status).toBe(302)
    const cancelLoc = new URL(cancelCb.headers.get('location') ?? '')
    expect(cancelLoc.searchParams.get('error')).toBe('cancelled')
    expect(cancelLoc.searchParams.get('state')).toBe(pkce.clientState)

    // OIDC nonce mismatch redirects with oauth_failed (never issues handoff code)
    const startNonce = await call(app, 'POST', '/v1/sessions/google/desktop/start', {
      body: {
        purpose: 'login',
        loopbackPort: 51235,
        codeChallenge: pkce.codeChallenge,
        clientState: pkce.clientState,
      },
    })
    const nonceMeta = stub.captureNonceFromAuthorizeUrl(
      ((await startNonce.json()) as { authorizeUrl: string }).authorizeUrl,
    )
    const nonceCb = await call(
      app,
      'GET',
      `/v1/sessions/google/desktop/callback?state=${encodeURIComponent(nonceMeta.state)}&code=valid-code`,
    )
    expect(nonceCb.status).toBe(302)
    const nonceLoc = new URL(nonceCb.headers.get('location') ?? '')
    expect(nonceLoc.searchParams.get('error')).toBe('oauth_failed')
    expect(nonceLoc.searchParams.get('code')).toBeNull()
  })

  test('supports guest-to-Google upgrade and Google-verified account deletion with mismatch guard', async () => {
    let activeSub = 'google-sub-owner'
    let activeEmail = 'owner@example.com'
    let lastNonce: string | undefined

    const googleOAuth: GoogleOAuthCodeExchanger = {
      isConfigured: true,
      clientId: 'desktop-web-client-id.apps.googleusercontent.com',
      async exchangeCode({ code }) {
        return { idToken: `tok:${code}` }
      },
    }
    const googleAuth: GoogleIdTokenVerifier = {
      isConfigured: true,
      async verify() {
        return {
          sub: activeSub,
          email: activeEmail,
          emailVerified: true,
          aud: googleOAuth.clientId,
          nonce: lastNonce,
        }
      },
    }

    const { app, accounts } = await createTestApi({ googleAuth, googleOAuth })

    // 1. Create guest session
    const guestRes = await call(app, 'POST', '/v1/accounts/guest', { body: {} })
    expect(guestRes.status).toBe(201)
    const guest = (await guestRes.json()) as { token: string; account: { id: string } }

    // 2. Upgrade guest with Google via desktop browser flow
    const upgradePkce = pkcePair('upgrade')
    const startUpgrade = await call(app, 'POST', '/v1/sessions/google/desktop/start', {
      token: guest.token,
      body: {
        purpose: 'upgrade',
        loopbackPort: 52001,
        codeChallenge: upgradePkce.codeChallenge,
        clientState: upgradePkce.clientState,
      },
    })
    expect(startUpgrade.status).toBe(200)
    const upgradeUrl = new URL(
      ((await startUpgrade.json()) as { authorizeUrl: string }).authorizeUrl,
    )
    lastNonce = upgradeUrl.searchParams.get('nonce') ?? undefined
    const upgradeCb = await call(
      app,
      'GET',
      `/v1/sessions/google/desktop/callback?state=${encodeURIComponent(upgradeUrl.searchParams.get('state') ?? '')}&code=upgrade-code`,
    )
    const upgradeHandoff =
      new URL(upgradeCb.headers.get('location') ?? '').searchParams.get('code') ?? ''

    const upgradedRes = await call(app, 'POST', '/v1/sessions/google/desktop/complete', {
      token: guest.token,
      body: { handoffCode: upgradeHandoff, codeVerifier: upgradePkce.codeVerifier },
    })
    expect(upgradedRes.status).toBe(200)
    const upgraded = (await upgradedRes.json()) as {
      token: string
      account: {
        id: string
        email: string
        isGuest: boolean
        hasPassword: boolean
        googleLinked: boolean
      }
    }
    expect(upgraded.token).toBe(guest.token)
    expect(upgraded.account.id).toBe(guest.account.id)
    expect(upgraded.account.email).toBe('owner@example.com')
    expect(upgraded.account.isGuest).toBe(false)
    expect(upgraded.account.hasPassword).toBe(false)
    expect(upgraded.account.googleLinked).toBe(true)

    // 3. Delete with mismatched Google account must fail with 401 and keep account intact
    activeSub = 'google-sub-other'
    activeEmail = 'other@example.com'
    const badDelPkce = pkcePair('baddel')
    const startBadDel = await call(app, 'POST', '/v1/sessions/google/desktop/start', {
      token: guest.token,
      body: {
        purpose: 'delete',
        loopbackPort: 52002,
        codeChallenge: badDelPkce.codeChallenge,
        clientState: badDelPkce.clientState,
      },
    })
    const badDelUrl = new URL(((await startBadDel.json()) as { authorizeUrl: string }).authorizeUrl)
    lastNonce = badDelUrl.searchParams.get('nonce') ?? undefined
    const badDelCb = await call(
      app,
      'GET',
      `/v1/sessions/google/desktop/callback?state=${encodeURIComponent(badDelUrl.searchParams.get('state') ?? '')}&code=baddel-code`,
    )
    const badDelHandoff =
      new URL(badDelCb.headers.get('location') ?? '').searchParams.get('code') ?? ''

    const badDelRes = await call(app, 'POST', '/v1/sessions/google/desktop/complete', {
      token: guest.token,
      body: { handoffCode: badDelHandoff, codeVerifier: badDelPkce.codeVerifier },
    })
    expect(badDelRes.status).toBe(401)
    expect(await accounts.findById(guest.account.id)).not.toBeNull()

    // 4. Delete with matching Google account permanently erases account and revokes session
    activeSub = 'google-sub-owner'
    activeEmail = 'owner@example.com'
    const delPkce = pkcePair('gooddel')
    const startDel = await call(app, 'POST', '/v1/sessions/google/desktop/start', {
      token: guest.token,
      body: {
        purpose: 'delete',
        loopbackPort: 52003,
        codeChallenge: delPkce.codeChallenge,
        clientState: delPkce.clientState,
      },
    })
    const delUrl = new URL(((await startDel.json()) as { authorizeUrl: string }).authorizeUrl)
    lastNonce = delUrl.searchParams.get('nonce') ?? undefined
    const delCb = await call(
      app,
      'GET',
      `/v1/sessions/google/desktop/callback?state=${encodeURIComponent(delUrl.searchParams.get('state') ?? '')}&code=del-code`,
    )
    const delHandoff = new URL(delCb.headers.get('location') ?? '').searchParams.get('code') ?? ''

    const delRes = await call(app, 'POST', '/v1/sessions/google/desktop/complete', {
      token: guest.token,
      body: { handoffCode: delHandoff, codeVerifier: delPkce.codeVerifier },
    })
    expect(delRes.status).toBe(200)
    expect(await delRes.json()).toEqual({ ok: true })
    expect(await accounts.findById(guest.account.id)).toBeNull()
  })
})
