import { createHash, timingSafeEqual } from 'node:crypto'

import type { AppConfig } from '../../config'
import type { ApiDeps } from '../../deps'
import type { GoogleIdTokenPayload } from '../../infra/google'
import {
  allowAppCheck,
  clientHash,
  isGuestAccount,
  rateLimited,
  sessionFrom,
} from '../../shared/access'
import { fail, type Status } from '../../shared/http'
import { signInWithGoogle, upgradeGuestAccountWithGoogle } from '../accounts/accounts.service'
import {
  desktopGoogleCompleteSchema,
  type DesktopGooglePurpose,
  desktopGoogleStartSchema,
} from './sessions.schema'
import { revokeAllSessions } from './sessions.service'

const DESKTOP_OAUTH_STATE_PREFIX = 'oauth:desktop:state:'
const DESKTOP_OAUTH_HANDOFF_PREFIX = 'oauth:desktop:handoff:'
const DESKTOP_OAUTH_STATE_TTL_SECONDS = 300
const DESKTOP_OAUTH_HANDOFF_TTL_SECONDS = 60
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,128}$/
const SAFE_HOST_PATTERN = /^[a-z0-9.-]+(?::\d{1,5})?$/i

type StoredOAuthState = {
  purpose: DesktopGooglePurpose
  loopbackPort: number
  codeChallenge: string
  clientState: string
  nonce: string
  redirectUri: string
  accountId?: string
}

type StoredHandoff = {
  purpose: DesktopGooglePurpose
  codeChallenge: string
  accountId?: string
  identity: {
    sub: string
    email: string
    emailVerified: boolean
    aud: string
  }
}

function randomBase64Url(bytes = 32): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString('base64url')
}

function sha256Base64Url(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('base64url')
}

function constantTimeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  if (bufA.length !== bufB.length) {
    return false
  }
  return timingSafeEqual(bufA, bufB)
}

export function resolvePublicApiBaseUrl(config: AppConfig, request: Request): string {
  if (config.publicApiBaseUrl) {
    return config.publicApiBaseUrl
  }
  const url = new URL(request.url)
  const rawProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase()
  const protocol =
    rawProto === 'https' || rawProto === 'http'
      ? `${rawProto}:`
      : url.protocol === 'https:' || url.protocol === 'http:'
        ? url.protocol
        : 'https:'
  const rawHost =
    request.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
    request.headers.get('host')?.trim() ||
    url.host
  const host = rawHost && SAFE_HOST_PATTERN.test(rawHost) ? rawHost : url.host
  return `${protocol}//${host}`
}

function loopbackRedirect(port: number, params: Record<string, string>): Response {
  const query = new URLSearchParams(params).toString()
  const location = `http://127.0.0.1:${port}/callback?${query}`
  return new Response(null, {
    status: 302,
    headers: {
      location,
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
    },
  })
}

function staticCallbackErrorPage(status: number, title: string, message: string): Response {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${title} — Shuriko VPN</title>
<style>
:root{color-scheme:dark light;--bg:#0E0D0C;--card:#1B1816;--border:#332D28;--text:#F4EFE6;--muted:#948B7E;--accent:#D4382A;}
@media (prefers-color-scheme:light){:root{--bg:#F5F1E8;--card:#FCFBF7;--border:#D3C9B6;--text:#1C1917;--muted:#6E665C;--accent:#BF2D1F;}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:var(--bg);color:var(--text);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;}
.card{max-width:420px;width:100%;background:var(--card);border:1px solid var(--border);border-radius:18px;padding:28px 24px;text-align:center;}
.seal{width:44px;height:44px;margin:0 auto 14px;border-radius:12px;border:1px solid var(--accent);display:grid;place-items:center;color:var(--accent);font-weight:700;font-size:20px;}
h1{margin:0 0 10px;font-size:20px;line-height:1.3;}p{margin:0;color:var(--muted);font-size:14px;line-height:1.5;}
</style>
</head>
<body>
<main class="card">
<div class="seal" aria-hidden="true">護</div>
<h1>${title}</h1>
<p>${message}</p>
</main>
</body>
</html>`
  return new Response(html, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
    },
  })
}

export async function startDesktopGoogleOAuth(
  deps: ApiDeps,
  input: { body: unknown; request: Request; set: Status },
) {
  const parsed = desktopGoogleStartSchema.safeParse(input.body)
  if (!parsed.success) {
    return fail(input.set, 400, 'invalid_request')
  }
  const bucket = clientHash(input.request, deps.config.ipSalt)
  if (await rateLimited(deps.kv, `rate:google:desktop:start:${bucket}`, 20, 900)) {
    return fail(input.set, 429, 'rate_limited')
  }
  if (!(await allowAppCheck(deps, input.request, input.set))) {
    return { error: 'app_check_required' }
  }
  if (!deps.googleAuth.isConfigured || !deps.googleOAuth.isConfigured) {
    return fail(input.set, 503, 'google_auth_unavailable')
  }

  let accountId: string | undefined
  if (parsed.data.purpose === 'upgrade') {
    const session = await sessionFrom(deps, input.request)
    if (!session) {
      return fail(input.set, 401, 'unauthorized')
    }
    if (!isGuestAccount(session.account)) {
      return fail(input.set, 409, 'already_registered')
    }
    accountId = session.account.id
  } else if (parsed.data.purpose === 'delete') {
    const session = await sessionFrom(deps, input.request)
    if (!session) {
      return fail(input.set, 401, 'unauthorized')
    }
    if (isGuestAccount(session.account)) {
      return fail(input.set, 400, 'invalid_request')
    }
    accountId = session.account.id
  }

  const state = randomBase64Url(32)
  const nonce = randomBase64Url(32)
  const publicBase = resolvePublicApiBaseUrl(deps.config, input.request)
  const redirectUri = `${publicBase}/v1/sessions/google/desktop/callback`
  const stored: StoredOAuthState = {
    purpose: parsed.data.purpose,
    loopbackPort: parsed.data.loopbackPort,
    codeChallenge: parsed.data.codeChallenge,
    clientState: parsed.data.clientState,
    nonce,
    redirectUri,
    ...(accountId ? { accountId } : {}),
  }
  await deps.kv.set(
    `${DESKTOP_OAUTH_STATE_PREFIX}${state}`,
    JSON.stringify(stored),
    DESKTOP_OAUTH_STATE_TTL_SECONDS,
  )

  const authorizeParams = new URLSearchParams({
    client_id: deps.googleOAuth.clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    nonce,
    prompt: 'select_account',
  })
  const authorizeUrl = `https://accounts.google.com/o/oauth2/v2/auth?${authorizeParams.toString()}`
  return {
    authorizeUrl,
    expiresAt: deps.clock.now() + DESKTOP_OAUTH_STATE_TTL_SECONDS * 1000,
  }
}

export async function handleDesktopGoogleOAuthCallback(deps: ApiDeps, request: Request) {
  const url = new URL(request.url)
  const state = url.searchParams.get('state')?.trim() ?? ''
  const code = url.searchParams.get('code')?.trim() ?? ''
  const oauthError = url.searchParams.get('error')?.trim() ?? ''

  if (!TOKEN_PATTERN.test(state)) {
    return staticCallbackErrorPage(
      400,
      'Sign-In Link Invalid',
      'This Google sign-in session is invalid or has expired. Return to Shuriko VPN and try again.',
    )
  }

  const kvKey = `${DESKTOP_OAUTH_STATE_PREFIX}${state}`
  const raw = await deps.kv.get(kvKey)
  await deps.kv.del(kvKey)
  if (!raw) {
    return staticCallbackErrorPage(
      400,
      'Sign-In Link Expired',
      'This Google sign-in session has expired or was already used. Return to Shuriko VPN and start again.',
    )
  }

  let tx: StoredOAuthState
  try {
    tx = JSON.parse(raw) as StoredOAuthState
  } catch {
    return staticCallbackErrorPage(
      400,
      'Sign-In Session Error',
      'Could not resume this sign-in session. Return to Shuriko VPN and try again.',
    )
  }

  if (
    !Number.isInteger(tx.loopbackPort) ||
    tx.loopbackPort < 1024 ||
    tx.loopbackPort > 65535 ||
    !TOKEN_PATTERN.test(tx.clientState)
  ) {
    return staticCallbackErrorPage(
      400,
      'Sign-In Session Error',
      'Could not return to Shuriko VPN. Please close this tab and try again in the app.',
    )
  }

  if (oauthError) {
    const mappedError =
      oauthError === 'access_denied' || oauthError === 'user_cancelled'
        ? 'cancelled'
        : 'oauth_failed'
    return loopbackRedirect(tx.loopbackPort, {
      state: tx.clientState,
      error: mappedError,
    })
  }

  if (!code || !deps.googleOAuth.isConfigured || !deps.googleAuth.isConfigured) {
    return loopbackRedirect(tx.loopbackPort, {
      state: tx.clientState,
      error: 'oauth_failed',
    })
  }

  const exchanged = await deps.googleOAuth.exchangeCode({
    code,
    redirectUri: tx.redirectUri,
  })
  if (!exchanged) {
    return loopbackRedirect(tx.loopbackPort, {
      state: tx.clientState,
      error: 'oauth_failed',
    })
  }

  const verified = await deps.googleAuth.verify(exchanged.idToken)
  if (!verified || !verified.nonce || !constantTimeEquals(verified.nonce, tx.nonce)) {
    return loopbackRedirect(tx.loopbackPort, {
      state: tx.clientState,
      error: 'oauth_failed',
    })
  }

  const handoffCode = randomBase64Url(32)
  const handoff: StoredHandoff = {
    purpose: tx.purpose,
    codeChallenge: tx.codeChallenge,
    ...(tx.accountId ? { accountId: tx.accountId } : {}),
    identity: {
      sub: verified.sub,
      email: verified.email,
      emailVerified: verified.emailVerified,
      aud: verified.aud,
    },
  }
  await deps.kv.set(
    `${DESKTOP_OAUTH_HANDOFF_PREFIX}${handoffCode}`,
    JSON.stringify(handoff),
    DESKTOP_OAUTH_HANDOFF_TTL_SECONDS,
  )

  return loopbackRedirect(tx.loopbackPort, {
    state: tx.clientState,
    code: handoffCode,
  })
}

export async function completeDesktopGoogleOAuth(
  deps: ApiDeps,
  input: { body: unknown; request: Request; set: Status },
) {
  const parsed = desktopGoogleCompleteSchema.safeParse(input.body)
  if (!parsed.success) {
    return fail(input.set, 400, 'invalid_request')
  }
  const bucket = clientHash(input.request, deps.config.ipSalt)
  if (await rateLimited(deps.kv, `rate:google:desktop:complete:${bucket}`, 20, 900)) {
    return fail(input.set, 429, 'rate_limited')
  }
  if (!(await allowAppCheck(deps, input.request, input.set))) {
    return { error: 'app_check_required' }
  }

  const kvKey = `${DESKTOP_OAUTH_HANDOFF_PREFIX}${parsed.data.handoffCode}`
  const raw = await deps.kv.get(kvKey)
  await deps.kv.del(kvKey)
  if (!raw) {
    return fail(input.set, 401, 'invalid_credentials')
  }

  let handoff: StoredHandoff
  try {
    handoff = JSON.parse(raw) as StoredHandoff
  } catch {
    return fail(input.set, 401, 'invalid_credentials')
  }

  const computedChallenge = sha256Base64Url(parsed.data.codeVerifier)
  if (!constantTimeEquals(computedChallenge, handoff.codeChallenge)) {
    return fail(input.set, 401, 'invalid_credentials')
  }

  const identity: GoogleIdTokenPayload = handoff.identity

  if (handoff.purpose === 'login') {
    const result = await signInWithGoogle(deps, identity)
    if ('error' in result) {
      return fail(input.set, 401, result.error)
    }
    if (result.created) {
      input.set.status = 201
    }
    return {
      token: result.token,
      account: result.account,
      quota: result.quota,
    }
  }

  const session = await sessionFrom(deps, input.request)
  if (!session || !handoff.accountId || session.account.id !== handoff.accountId) {
    return fail(input.set, 401, 'unauthorized')
  }

  if (handoff.purpose === 'upgrade') {
    const upgraded = await upgradeGuestAccountWithGoogle(
      deps,
      session.account,
      identity,
      session.token,
    )
    if ('error' in upgraded) {
      return fail(input.set, 409, upgraded.error)
    }
    return upgraded
  }

  // purpose === 'delete'
  const matchesAccount = session.account.googleSub
    ? identity.sub === session.account.googleSub
    : identity.emailVerified && identity.email === session.account.email.trim().toLowerCase()
  if (!matchesAccount) {
    return fail(input.set, 401, 'invalid_credentials')
  }
  await revokeAllSessions(deps.kv, session.account.id)
  await deps.accounts.delete(session.account.id)
  await deps.identity.remove(session.account.id)
  return { ok: true }
}
