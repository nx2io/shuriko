import { X509Certificate } from 'node:crypto'

import { BillingUnavailable } from '../shared/billing'

/**
 * Apple Root CA - G3 (public). SHA-256 fingerprint
 * 63:34:3A:BF:B8:9A:6A:03:EB:B5:7E:9B:3F:5F:A7:BE:7C:4F:5C:75:6F:30:17:B3:A8:C4:88:C3:65:3E:91:79
 */
const APPLE_ROOT_CA_G3 = `-----BEGIN CERTIFICATE-----
MIICQzCCAcmgAwIBAgIILcX8iNLFS5UwCgYIKoZIzj0EAwMwZzEbMBkGA1UEAwwS
QXBwbGUgUm9vdCBDQSAtIEczMSYwJAYDVQQLDB1BcHBsZSBDZXJ0aWZpY2F0aW9u
IEF1dGhvcml0eTETMBEGA1UECgwKQXBwbGUgSW5jLjELMAkGA1UEBhMCVVMwHhcN
MTQwNDMwMTgxOTA2WhcNMzkwNDMwMTgxOTA2WjBnMRswGQYDVQQDDBJBcHBsZSBS
b290IENBIC0gRzMxJjAkBgNVBAsMHUFwcGxlIENlcnRpZmljYXRpb24gQXV0aG9y
aXR5MRMwEQYDVQQKDApBcHBsZSBJbmMuMQswCQYDVQQGEwJVUzB2MBAGByqGSM49
AgEGBSuBBAAiA2IABJjpLz1AcqTtkyJygRMc3RCV8cWjTnHcFBbZDuWmBSp3ZHtf
TjjTuxxEtX/1H7YyYl3J6YRbTzBPEVoA/VhYDKX1DyxNB0cTddqXl5dvMVztK517
IDvYuVTZXpmkOlEKMaNCMEAwHQYDVR0OBBYEFLuw3qFYM4iapIqZ3r6966/ayySr
MA8GA1UdEwEB/wQFMAMBAf8wDgYDVR0PAQH/BAQDAgEGMAoGCCqGSM49BAMDA2gA
MGUCMQCD6cHEFl4aXTQY2e3v9GwOAEZLuN+yRhHFD/3meoyhpmvOwgPUnPWTxnS4
at+qIxUCMG1mihDK1A3UT82NQz60imOlM27jbdoXt2QfyFMm+YhidDkLF1vLUagM
6BgD56KyKA==
-----END CERTIFICATE-----`

const ACTIVATE = new Set(['SUBSCRIBED', 'DID_RENEW', 'DID_RECOVER'])
const FORCE_INACTIVE = new Set(['EXPIRED', 'GRACE_PERIOD_EXPIRED', 'REFUND', 'REVOKE'])
const HANDLED = new Set([...ACTIVATE, ...FORCE_INACTIVE, 'DID_FAIL_TO_RENEW'])

export type AppleTransaction = {
  transactionId: string
  bundleId: string
  productId: string
  expiresDate: number
  environment: string | null
  appAccountToken: string | null
  revocationDate: number | null
}

export type AppStoreEntitlement = {
  active: boolean
  expiresAt: number | null
  appAccountToken: string | null
}

export type AppStoreNotice =
  | { ignored: true }
  | {
      ignored: false
      active: boolean
      expiresAt: number | null
      appAccountToken: string
    }

export interface AppStoreClient {
  verifyTransaction(input: {
    signedTransaction: string
    billingAccountToken: string
  }): Promise<AppStoreEntitlement | null>
  verifyNotification(signedPayload: string): Promise<AppStoreNotice | null>
}

export function appleRootCertificates(): X509Certificate[] {
  return [new X509Certificate(APPLE_ROOT_CA_G3)]
}

export async function readPrivateKeyPem(value: string): Promise<string> {
  let trimmed = value.trim()
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    trimmed = trimmed.slice(1, -1).trim()
  }
  if (trimmed.includes('BEGIN')) {
    return trimmed.replace(/\\r\\n/g, '\n').replace(/\\n/g, '\n')
  }
  return Bun.file(trimmed).text()
}

export class StubAppStoreClient implements AppStoreClient {
  constructor(private readonly now: () => number) {}

  async verifyTransaction(input: {
    signedTransaction: string
  }): Promise<AppStoreEntitlement | null> {
    if (input.signedTransaction === 'dev-valid') {
      return {
        active: true,
        expiresAt: this.now() + 30 * 86_400_000,
        appAccountToken: null,
      }
    }
    if (input.signedTransaction === 'dev-expired') {
      return {
        active: false,
        expiresAt: this.now() - 1000,
        appAccountToken: null,
      }
    }
    return null
  }

  async verifyNotification(signedPayload: string): Promise<AppStoreNotice | null> {
    if (signedPayload === 'dev-ignored') {
      return { ignored: true }
    }
    const paid = signedPayload.startsWith('dev-valid:')
    const expired = signedPayload.startsWith('dev-expired:')
    if (!paid && !expired) {
      return null
    }
    const appAccountToken = signedPayload.slice(signedPayload.indexOf(':') + 1).toLowerCase()
    if (!appAccountToken) {
      return null
    }
    return {
      ignored: false,
      active: paid,
      expiresAt: paid ? this.now() + 30 * 86_400_000 : null,
      appAccountToken,
    }
  }
}

export class LiveAppStoreClient implements AppStoreClient {
  private signingKey: CryptoKey | null = null

  constructor(
    private readonly options: {
      bundleId: string
      productId: string
      issuerId: string
      keyId: string
      privateKeyPem: string
      roots: X509Certificate[]
      now: () => number
      fetchImpl?: typeof fetch
    },
  ) {}

  async verifyTransaction(input: {
    signedTransaction: string
    billingAccountToken: string
  }): Promise<AppStoreEntitlement | null> {
    const claim = await verifyAppleJws(
      input.signedTransaction,
      this.options.roots,
      this.options.now(),
    )
    const presented = claim ? readTransaction(claim) : null
    if (!presented || !this.matchesProduct(presented)) {
      return null
    }
    if (
      presented.appAccountToken &&
      !sameToken(presented.appAccountToken, input.billingAccountToken)
    ) {
      return null
    }
    const confirmed = await this.latestTransaction(presented.transactionId, presented.environment)
    if (!confirmed) {
      return null
    }
    return entitlementFromStatus(confirmed.status, confirmed.tx, this.options.now())
  }

  async verifyNotification(signedPayload: string): Promise<AppStoreNotice | null> {
    const outer = await verifyAppleJws(signedPayload, this.options.roots, this.options.now())
    if (!outer) {
      return null
    }
    const type = typeof outer.notificationType === 'string' ? outer.notificationType : ''
    if (!HANDLED.has(type)) {
      return { ignored: true }
    }
    const data = outer.data
    if (data === null || typeof data !== 'object') {
      return null
    }
    const record = data as {
      bundleId?: unknown
      signedTransactionInfo?: unknown
    }
    if (typeof record.bundleId === 'string' && record.bundleId !== this.options.bundleId) {
      return { ignored: true }
    }
    if (typeof record.signedTransactionInfo !== 'string') {
      return null
    }
    const inner = await verifyAppleJws(
      record.signedTransactionInfo,
      this.options.roots,
      this.options.now(),
    )
    const transaction = inner ? readTransaction(inner) : null
    if (!transaction || !this.matchesProduct(transaction)) {
      return null
    }
    if (!transaction.appAccountToken) {
      return { ignored: true }
    }
    const revoked = FORCE_INACTIVE.has(type) || transaction.revocationDate !== null
    const active = !revoked && transaction.expiresDate > this.options.now()
    return {
      ignored: false,
      active,
      expiresAt: active ? transaction.expiresDate : null,
      appAccountToken: transaction.appAccountToken.toLowerCase(),
    }
  }

  private matchesProduct(transaction: AppleTransaction): boolean {
    return (
      transaction.bundleId === this.options.bundleId &&
      transaction.productId === this.options.productId
    )
  }

  private async latestTransaction(
    transactionId: string,
    environment: string | null,
  ): Promise<{ status: number; tx: AppleTransaction } | null> {
    const host =
      environment === 'Sandbox'
        ? 'https://api.storekit-sandbox.itunes.apple.com'
        : 'https://api.storekit.itunes.apple.com'
    const response = await (this.options.fetchImpl ?? fetch)(
      `${host}/inApps/v1/subscriptions/${encodeURIComponent(transactionId)}`,
      {
        headers: {
          authorization: `Bearer ${await this.appStoreJwt()}`,
          accept: 'application/json',
        },
        redirect: 'error',
      },
    )
    if (response.status === 404 || response.status === 400) {
      return null
    }
    if (!response.ok) {
      throw new BillingUnavailable()
    }
    const body = (await response.json()) as {
      data?: {
        lastTransactions?: {
          status?: number
          signedTransactionInfo?: string
        }[]
      }[]
    }
    let best: { status: number; tx: AppleTransaction } | null = null
    for (const group of body.data ?? []) {
      for (const item of group.lastTransactions ?? []) {
        if (typeof item.status !== 'number' || typeof item.signedTransactionInfo !== 'string') {
          continue
        }
        const inner = await verifyAppleJws(
          item.signedTransactionInfo,
          this.options.roots,
          this.options.now(),
        )
        const tx = inner ? readTransaction(inner) : null
        if (!tx || !this.matchesProduct(tx)) {
          continue
        }
        if (!best || tx.expiresDate > best.tx.expiresDate) {
          best = { status: item.status, tx }
        }
      }
    }
    return best
  }

  private async appStoreJwt(): Promise<string> {
    const now = Math.floor(this.options.now() / 1000)
    const header = base64Url(
      JSON.stringify({
        alg: 'ES256',
        kid: this.options.keyId,
        typ: 'JWT',
      }),
    )
    const payload = base64Url(
      JSON.stringify({
        iss: this.options.issuerId,
        iat: now,
        exp: now + 1200,
        aud: 'appstoreconnect-v1',
        bid: this.options.bundleId,
      }),
    )
    const key = await this.privateKey()
    const signature = new Uint8Array(
      await crypto.subtle.sign(
        { name: 'ECDSA', hash: 'SHA-256' },
        key,
        new TextEncoder().encode(`${header}.${payload}`),
      ),
    )
    return `${header}.${payload}.${base64UrlBytes(signature)}`
  }

  private async privateKey(): Promise<CryptoKey> {
    if (this.signingKey) {
      return this.signingKey
    }
    this.signingKey = await crypto.subtle.importKey(
      'pkcs8',
      pemToDer(this.options.privateKeyPem),
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign'],
    )
    return this.signingKey
  }
}

function entitlementFromStatus(
  status: number,
  transaction: AppleTransaction,
  nowMs: number,
): AppStoreEntitlement {
  const revoked = status === 5 || transaction.revocationDate !== null
  const active =
    !revoked &&
    status !== 2 &&
    (status === 1 || status === 3 || status === 4) &&
    transaction.expiresDate > nowMs
  return {
    active,
    expiresAt: active ? transaction.expiresDate : null,
    appAccountToken: transaction.appAccountToken?.toLowerCase() ?? null,
  }
}

export async function verifyAppleJws(
  compact: string,
  roots: X509Certificate[],
  nowMs: number,
): Promise<Record<string, unknown> | null> {
  const parts = compact.split('.')
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    return null
  }
  let header: { alg?: string; x5c?: unknown }
  let payload: unknown
  try {
    header = JSON.parse(Buffer.from(parts[0], 'base64url').toString()) as {
      alg?: string
      x5c?: unknown
    }
    payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString())
  } catch {
    return null
  }
  if (header.alg !== 'ES256' || !Array.isArray(header.x5c)) {
    return null
  }
  if (payload === null || typeof payload !== 'object') {
    return null
  }
  let certs: X509Certificate[]
  try {
    certs = header.x5c.map((entry) => {
      if (typeof entry !== 'string' || entry.length === 0) {
        throw new Error('x5c')
      }
      return new X509Certificate(Buffer.from(entry, 'base64'))
    })
  } catch {
    return null
  }
  if (!chainTrusted(certs, roots, nowMs)) {
    return null
  }
  const leaf = certs[0]
  if (!leaf) {
    return null
  }
  try {
    const key = await crypto.subtle.importKey(
      'spki',
      leaf.publicKey.export({ format: 'der', type: 'spki' }),
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify'],
    )
    const ok = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      Buffer.from(parts[2], 'base64url'),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
    )
    return ok ? (payload as Record<string, unknown>) : null
  } catch {
    return null
  }
}

function chainTrusted(certs: X509Certificate[], roots: X509Certificate[], nowMs: number): boolean {
  const leaf = certs[0]
  if (!leaf || roots.length === 0) {
    return false
  }
  for (const cert of certs) {
    if (!certCurrent(cert, nowMs)) {
      return false
    }
  }
  for (let index = 0; index < certs.length - 1; index++) {
    const child = certs[index]
    const parent = certs[index + 1]
    if (!child || !parent || !safeVerify(child, parent)) {
      return false
    }
  }
  const last = certs[certs.length - 1]
  if (!last) {
    return false
  }
  for (const root of roots) {
    if (!certCurrent(root, nowMs)) {
      continue
    }
    if (last.fingerprint256 === root.fingerprint256 || safeVerify(last, root)) {
      return true
    }
  }
  return false
}

function safeVerify(child: X509Certificate, parent: X509Certificate): boolean {
  try {
    return child.verify(parent.publicKey)
  } catch {
    return false
  }
}

function certCurrent(cert: X509Certificate, nowMs: number): boolean {
  const from = Date.parse(cert.validFrom)
  const to = Date.parse(cert.validTo)
  return Number.isFinite(from) && Number.isFinite(to) && from <= nowMs && to >= nowMs
}

function readTransaction(payload: Record<string, unknown>): AppleTransaction | null {
  const { transactionId, bundleId, productId, expiresDate } = payload
  if (
    typeof transactionId !== 'string' ||
    transactionId.length === 0 ||
    typeof bundleId !== 'string' ||
    bundleId.length === 0 ||
    typeof productId !== 'string' ||
    productId.length === 0 ||
    typeof expiresDate !== 'number' ||
    !Number.isFinite(expiresDate)
  ) {
    return null
  }
  const appAccountToken = payload.appAccountToken
  const revocationDate = payload.revocationDate
  const environment = payload.environment
  return {
    transactionId,
    bundleId,
    productId,
    expiresDate,
    environment: typeof environment === 'string' ? environment : null,
    appAccountToken: typeof appAccountToken === 'string' ? appAccountToken : null,
    revocationDate: typeof revocationDate === 'number' ? revocationDate : null,
  }
}

function sameToken(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase()
}

function pemToDer(pem: string): ArrayBuffer {
  const body = pem
    .replace(/-----BEGIN [^-]+-----/g, '')
    .replace(/-----END [^-]+-----/g, '')
    .replace(/\s+/g, '')
  const decoded = Buffer.from(body, 'base64')
  return decoded.buffer.slice(decoded.byteOffset, decoded.byteOffset + decoded.byteLength)
}

function base64Url(value: string): string {
  return Buffer.from(value).toString('base64url')
}

function base64UrlBytes(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url')
}
