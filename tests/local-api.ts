/**
 * End-to-end smoke test for a locally running API.
 *
 * Bun run dev:api # terminal 1 (port 3000) API_BASE=http://127.0.0.1:3000 bun run
 * tests/local-api.ts
 *
 * Development only: it uses the dev routes /v1/billing/dev and /v1/ads/dev-earn. It creates a real
 * Firebase Auth user and a Firestore document, then deletes them.
 */
import {
  decodeInfo,
  finalizeToken,
  importPublicKeyPem,
  prepareAndBlind,
  verifyToken,
} from '../packages/token/src/index'

const base = process.env.API_BASE ?? 'http://127.0.0.1:3000'
let passed = 0

function ok(label: string, condition: boolean, detail?: unknown) {
  if (!condition) {
    console.error(`\nFAIL  ${label}`)
    if (detail !== undefined) {
      console.error(JSON.stringify(detail, null, 2))
    }
    process.exit(1)
  }
  passed += 1
  console.log(`ok    ${label}`)
}

type Call = {
  method?: string
  body?: unknown
  token?: string
  expected?: number
}

async function call(path: string, options: Call = {}) {
  const method = options.method ?? (options.body === undefined ? 'GET' : 'POST')
  const expected = options.expected ?? 200
  const headers: Record<string, string> = {}
  if (options.body !== undefined) {
    headers['content-type'] = 'application/json'
  }
  if (options.token) {
    headers.authorization = `Bearer ${options.token}`
  }
  const response = await fetch(`${base}${path}`, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
  const text = await response.text()
  const parsed = text ? JSON.parse(text) : null
  if (response.status !== expected) {
    throw new Error(`${method} ${path} -> ${response.status} (expected ${expected}): ${text}`)
  }
  return parsed
}

const toBase64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64')
const fromBase64 = (value: string) => new Uint8Array(Buffer.from(value, 'base64'))

console.log(`API base: ${base}\n`)

// 1. Health + signing key.
const health = await call('/healthz')
ok('GET /healthz', health?.ok === true, health)
const tokenKey = await call('/v1/token-key')
ok('GET /v1/token-key returns kid + publicKey', Boolean(tokenKey?.kid && tokenKey?.publicKey))

// 2. Sign up (Firebase Auth user + Firestore account) and get a session.
const email = `local-${Date.now()}@example.com`
const password = 'correct-horse-battery'
const signup = await call('/v1/accounts', {
  body: { email, password },
  expected: 201,
})
ok('POST /v1/accounts -> 201 free account', signup?.account?.plan === 'free', signup)
let session: string = signup.token

// 3. Server list with a session.
const before = await call('/v1/servers', { token: session })
ok('GET /v1/servers returns an array', Array.isArray(before?.servers), before)

// 4. Rewarded ad: nonce -> dev-earn.
const { nonce } = await call('/v1/ads/nonce', {
  method: 'POST',
  token: session,
})
ok('POST /v1/ads/nonce', typeof nonce === 'string' && nonce.length >= 16)
const pending = await call(`/v1/ads/nonce/${nonce}`, { token: session })
ok('GET /v1/ads/nonce/:id is pending', pending?.status === 'pending', pending)
const earned = await call('/v1/ads/dev-earn', {
  body: { nonce },
  token: session,
})
ok('POST /v1/ads/dev-earn earns the nonce', earned?.status === 'earned', earned)

// 5. Free grant + blind signature round trip.
const freeGrant = await call('/v1/tokens/grant', {
  body: { nonce },
  token: session,
})
ok('POST /v1/tokens/grant (free)', freeGrant?.info && freeGrant?.grantId, freeGrant)
const freeInfo = decodeInfo(fromBase64(freeGrant.info))
ok(
  'grant info decodes as free',
  freeInfo.tier === 'free' && freeInfo.kid === tokenKey.kid,
  freeInfo,
)

const publicKey = await importPublicKeyPem(tokenKey.publicKey)
const message = crypto.getRandomValues(new Uint8Array(32))
const { prepared, blindedMsg, inv } = await prepareAndBlind(
  publicKey,
  message,
  fromBase64(freeGrant.info),
)
const signed = await call('/v1/tokens/sign', {
  body: { grantId: freeGrant.grantId, blindedMsg: toBase64(blindedMsg) },
  token: session,
})
ok('POST /v1/tokens/sign returns blindSig', typeof signed?.blindSig === 'string', signed)
const signature = await finalizeToken(publicKey, fromBase64(signed.blindSig), inv)
ok(
  'signature verifies against the public key',
  await verifyToken(publicKey, signature, prepared, fromBase64(freeGrant.info)),
)

// 6. A second grant inside the same window is refused.
const windowActive = await call('/v1/tokens/grant', {
  body: {},
  token: session,
  expected: 409,
})
ok(
  'POST /v1/tokens/grant -> 409 window_active',
  windowActive?.error === 'window_active',
  windowActive,
)

// 7. Log in on a fresh session and go paid (dev only).
const login = await call('/v1/sessions', { body: { email, password } })
ok('POST /v1/sessions returns a session', typeof login?.token === 'string', login)
session = login.token
const paid = await call('/v1/billing/dev', {
  body: { days: 30 },
  token: session,
})
ok('POST /v1/billing/dev upgrades to paid', paid?.plan === 'paid', paid)
const paidServers = await call('/v1/servers', { token: session })
ok('GET /v1/servers works for a paid account', Array.isArray(paidServers?.servers), paidServers)
const paidGrant = await call('/v1/tokens/grant', { body: {}, token: session })
const paidInfo = decodeInfo(fromBase64(paidGrant.info))
ok('paid grant needs no nonce and reports paid', paidInfo.tier === 'paid', paidInfo)

// 8. Wrong password is rejected.
const wrong = await call('/v1/sessions', {
  body: { email, password: 'not-the-password-1' },
  expected: 401,
})
ok('POST /v1/sessions with a bad password -> 401', wrong?.error === 'invalid_credentials', wrong)

// 9. Delete the account (also removes the Firebase Auth user).
const removed = await call('/v1/account', {
  method: 'DELETE',
  body: { password },
  token: session,
})
ok('DELETE /v1/account', removed?.ok === true, removed)
const gone = await call('/v1/sessions', {
  body: { email, password },
  expected: 401,
})
ok('deleted account can no longer log in', gone?.error === 'invalid_credentials', gone)

console.log(`\nAll ${passed} checks passed.`)
