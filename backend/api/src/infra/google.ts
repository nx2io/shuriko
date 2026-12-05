import { normalizePem } from '@vpn/token'

/**
 * Service-account credentials and Google OAuth token minting for the one Google API without a
 * Firebase SDK: the Play Developer API. Firestore, Auth, App Check, and Remote Config all go
 * through firebase-admin (`./firebase.ts`).
 */
export type ServiceAccount = {
  projectId?: string
  clientEmail: string
  privateKey: string
}

function parseJsonFlexible(raw: string): Record<string, unknown> {
  let text = raw.trim()
  if (
    (text.startsWith('"') && text.endsWith('"')) ||
    (text.startsWith("'") && text.endsWith("'"))
  ) {
    try {
      const unwrapped = JSON.parse(text)
      if (typeof unwrapped === 'string') {
        text = unwrapped.trim()
      } else if (unwrapped && typeof unwrapped === 'object') {
        return unwrapped as Record<string, unknown>
      }
    } catch {
      text = text.slice(1, -1).trim()
    }
  }
  try {
    return JSON.parse(text) as Record<string, unknown>
  } catch {
    // Container dashboards sometimes convert "\n" inside "private_key" into literal line breaks
    // inside the JSON string literal, which JSON.parse rejects as unescaped control characters.
    const escapedNewlines = text.replace(/"((?:[^"\\]|\\.)*)"/gs, (match) =>
      match.replace(/\r?\n/g, '\\n'),
    )
    return JSON.parse(escapedNewlines) as Record<string, unknown>
  }
}

/** Accepts the downloaded key verbatim (`client_email`) or the camelCase form. */
export function parseServiceAccount(text: string): ServiceAccount {
  const parsed = parseJsonFlexible(text)
  const clientEmail = parsed.clientEmail ?? parsed.client_email
  const rawPrivateKey = parsed.privateKey ?? parsed.private_key
  const projectId = parsed.projectId ?? parsed.project_id
  if (typeof clientEmail !== 'string' || typeof rawPrivateKey !== 'string') {
    throw new Error('service account is missing clientEmail or privateKey')
  }
  return {
    clientEmail: clientEmail.trim(),
    privateKey: normalizePem(rawPrivateKey),
    projectId: typeof projectId === 'string' ? projectId.trim() : undefined,
  }
}

export async function readServiceAccount(value: string): Promise<ServiceAccount> {
  const trimmed = value.trim()
  if (
    trimmed.startsWith('{') ||
    (trimmed.startsWith('"') && trimmed.includes('{')) ||
    (trimmed.startsWith("'") && trimmed.includes('{'))
  ) {
    return parseServiceAccount(trimmed)
  }
  const text = await Bun.file(trimmed).text()
  return parseServiceAccount(text)
}

function pemToDer(pem: string): ArrayBuffer {
  const body = normalizePem(pem)
    .replace(/-----BEGIN [^-]+-----/g, '')
    .replace(/-----END [^-]+-----/g, '')
    .replace(/\s+/g, '')
  const decoded = Buffer.from(body, 'base64')
  return decoded.buffer.slice(decoded.byteOffset, decoded.byteOffset + decoded.byteLength)
}

function base64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url')
}

export async function signServiceAccountJwt(
  account: ServiceAccount,
  scope: string,
  nowSeconds: number,
): Promise<string> {
  const header = base64Url(new TextEncoder().encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })))
  const claim = base64Url(
    new TextEncoder().encode(
      JSON.stringify({
        iss: account.clientEmail,
        scope,
        aud: 'https://oauth2.googleapis.com/token',
        iat: nowSeconds,
        exp: nowSeconds + 3600,
      }),
    ),
  )
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToDer(account.privateKey),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = new Uint8Array(
    await crypto.subtle.sign(
      'RSASSA-PKCS1-v1_5',
      key,
      new TextEncoder().encode(`${header}.${claim}`),
    ),
  )
  return `${header}.${claim}.${base64Url(signature)}`
}

export async function googleAccessToken(account: ServiceAccount, scope: string): Promise<string> {
  const assertion = await signServiceAccountJwt(account, scope, Math.floor(Date.now() / 1000))
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  })
  if (!response.ok) {
    throw new Error('google token exchange failed')
  }
  const body = (await response.json()) as { access_token?: string }
  if (!body.access_token) {
    throw new Error('google token exchange failed')
  }
  return body.access_token
}

const GOOGLE_CERTS = 'https://www.googleapis.com/oauth2/v3/certs'
const GOOGLE_ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com'])

type CertJwk = JsonWebKey & { kid?: string }

let certCache: { keys: CertJwk[]; expiresAt: number } | null = null

/**
 * Checks a Pub/Sub push OIDC bearer. `aud` must be the configured push audience. The default
 * `fetch` caches Google's JWKS for an hour. An injected fetch does not.
 */
export async function verifyGoogleOidc(input: {
  authorization: string | null
  audience: string
  nowMs: number
  fetchImpl?: typeof fetch
}): Promise<boolean> {
  try {
    const token = bearerToken(input.authorization)
    if (!token) {
      return false
    }
    const parts = token.split('.')
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
      return false
    }
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString()) as {
      alg?: string
      kid?: string
    }
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString()) as {
      aud?: string | string[]
      iss?: string
      exp?: number
    }
    if (header.alg !== 'RS256' || !header.kid) {
      return false
    }
    if (typeof payload.exp !== 'number' || payload.exp <= Math.floor(input.nowMs / 1000)) {
      return false
    }
    const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud]
    if (!audiences.includes(input.audience)) {
      return false
    }
    if (!payload.iss || !GOOGLE_ISSUERS.has(payload.iss)) {
      return false
    }
    const fetchImpl = input.fetchImpl ?? fetch
    const jwk = (await googleCerts(fetchImpl, input.nowMs)).find((key) => key.kid === header.kid)
    if (!jwk) {
      return false
    }
    const key = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    )
    return crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      key,
      Buffer.from(parts[2], 'base64url'),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
    )
  } catch {
    return false
  }
}

function bearerToken(header: string | null): string | null {
  if (!header?.startsWith('Bearer ')) {
    return null
  }
  const token = header.slice('Bearer '.length).trim()
  return token.length > 0 ? token : null
}

async function googleCerts(
  fetchImpl: typeof fetch,
  nowMs: number,
  forceRefresh = false,
): Promise<CertJwk[]> {
  if (!forceRefresh && fetchImpl === fetch && certCache && certCache.expiresAt > nowMs) {
    return certCache.keys
  }
  const response = await fetchImpl(GOOGLE_CERTS)
  if (!response.ok) {
    return []
  }
  const body = (await response.json()) as { keys?: CertJwk[] }
  const keys = (body.keys ?? []).filter((key) => key.kty === 'RSA' && typeof key.kid === 'string')
  if (fetchImpl === fetch) {
    certCache = { keys, expiresAt: nowMs + 60 * 60 * 1000 }
  }
  return keys
}

export type GoogleIdTokenPayload = {
  sub: string
  email: string
  emailVerified: boolean
  aud: string
  nonce?: string
}

export interface GoogleIdTokenVerifier {
  readonly isConfigured: boolean
  verify(idToken: string): Promise<GoogleIdTokenPayload | null>
}

export interface GoogleOAuthCodeExchanger {
  readonly isConfigured: boolean
  readonly clientId: string
  exchangeCode(input: { code: string; redirectUri: string }): Promise<{ idToken: string } | null>
}

/**
 * Cryptographically verifies a Google Sign-In OIDC ID token against Google's JWKS. Enforces RS256,
 * trusted issuer, unexpired exp, matching OAuth Web Client ID audience, non-empty subject, and
 * email_verified === true.
 */
export async function verifyGoogleIdToken(input: {
  idToken: string
  audiences: readonly string[]
  nowMs: number
  fetchImpl?: typeof fetch
}): Promise<GoogleIdTokenPayload | null> {
  try {
    const token = input.idToken.trim()
    if (!token || input.audiences.length === 0) {
      return null
    }
    const parts = token.split('.')
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
      return null
    }
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString()) as {
      alg?: string
      kid?: string
    }
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString()) as {
      aud?: string | string[]
      iss?: string
      exp?: number
      nbf?: number
      sub?: string
      email?: string
      email_verified?: boolean | string
      nonce?: string
    }
    if (header.alg !== 'RS256' || !header.kid) {
      return null
    }
    const nowSeconds = Math.floor(input.nowMs / 1000)
    if (typeof payload.exp !== 'number' || payload.exp <= nowSeconds) {
      return null
    }
    if (typeof payload.nbf === 'number' && payload.nbf > nowSeconds + 300) {
      return null
    }
    if (!payload.iss || !GOOGLE_ISSUERS.has(payload.iss)) {
      return null
    }
    const tokenAudiences = Array.isArray(payload.aud)
      ? payload.aud
      : typeof payload.aud === 'string'
        ? [payload.aud]
        : []
    const matchedAud = tokenAudiences.find((aud) => input.audiences.includes(aud))
    if (!matchedAud) {
      return null
    }
    const sub = typeof payload.sub === 'string' ? payload.sub.trim() : ''
    const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : ''
    const emailVerified = payload.email_verified === true || payload.email_verified === 'true'
    if (!sub || !email || !emailVerified) {
      return null
    }

    const fetchImpl = input.fetchImpl ?? fetch
    let jwk = (await googleCerts(fetchImpl, input.nowMs, false)).find(
      (key) => key.kid === header.kid,
    )
    if (!jwk && fetchImpl === fetch) {
      jwk = (await googleCerts(fetchImpl, input.nowMs, true)).find((key) => key.kid === header.kid)
    }
    if (!jwk) {
      return null
    }
    const key = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    )
    const signatureValid = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      key,
      Buffer.from(parts[2], 'base64url'),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
    )
    if (!signatureValid) {
      return null
    }
    const nonce =
      typeof payload.nonce === 'string' && payload.nonce.trim().length > 0
        ? payload.nonce.trim()
        : undefined
    return {
      sub,
      email,
      emailVerified: true,
      aud: matchedAud,
      ...(nonce ? { nonce } : {}),
    }
  } catch {
    return null
  }
}

export class LiveGoogleIdTokenVerifier implements GoogleIdTokenVerifier {
  readonly isConfigured: boolean

  constructor(
    private readonly audiences: readonly string[],
    private readonly now: () => number,
    private readonly fetchImpl?: typeof fetch,
  ) {
    this.isConfigured = audiences.length > 0
  }

  verify(idToken: string): Promise<GoogleIdTokenPayload | null> {
    if (!this.isConfigured) {
      return Promise.resolve(null)
    }
    return verifyGoogleIdToken({
      idToken,
      audiences: this.audiences,
      nowMs: this.now(),
      fetchImpl: this.fetchImpl,
    })
  }
}

export class DisabledGoogleIdTokenVerifier implements GoogleIdTokenVerifier {
  readonly isConfigured = false

  verify(_idToken: string): Promise<GoogleIdTokenPayload | null> {
    return Promise.resolve(null)
  }
}

export class LiveGoogleOAuthCodeExchanger implements GoogleOAuthCodeExchanger {
  readonly isConfigured: boolean
  readonly clientId: string

  constructor(
    clientId: string,
    private readonly clientSecret: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    this.clientId = clientId.trim()
    this.isConfigured = this.clientId.length > 0 && this.clientSecret.trim().length > 0
  }

  async exchangeCode(input: {
    code: string
    redirectUri: string
  }): Promise<{ idToken: string } | null> {
    if (!this.isConfigured) {
      return null
    }
    const code = input.code.trim()
    if (!code || !input.redirectUri) {
      return null
    }
    try {
      const response = await this.fetchImpl('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: this.clientId,
          client_secret: this.clientSecret,
          redirect_uri: input.redirectUri,
          grant_type: 'authorization_code',
        }),
      })
      if (!response.ok) {
        return null
      }
      const body = (await response.json()) as { id_token?: unknown }
      if (typeof body.id_token !== 'string' || body.id_token.trim().length === 0) {
        return null
      }
      return { idToken: body.id_token.trim() }
    } catch {
      return null
    }
  }
}

export class DisabledGoogleOAuthCodeExchanger implements GoogleOAuthCodeExchanger {
  readonly isConfigured = false
  readonly clientId = ''

  exchangeCode(_input: { code: string; redirectUri: string }): Promise<{ idToken: string } | null> {
    return Promise.resolve(null)
  }
}
