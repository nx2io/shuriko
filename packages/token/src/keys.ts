const HASH = 'SHA-384'

export function normalizePem(pem: string): string {
  let text = pem.trim()
  if (
    (text.startsWith('"') && text.endsWith('"')) ||
    (text.startsWith("'") && text.endsWith("'"))
  ) {
    text = text.slice(1, -1).trim()
  }
  return text.replace(/\\r\\n/g, '\n').replace(/\\n/g, '\n')
}

function pemToDer(pem: string): ArrayBuffer {
  const body = normalizePem(pem)
    .replace(/-----BEGIN [^-]+-----/g, '')
    .replace(/-----END [^-]+-----/g, '')
    .replace(/\s+/g, '')
  const decoded = Buffer.from(body, 'base64')
  return decoded.buffer.slice(decoded.byteOffset, decoded.byteOffset + decoded.byteLength)
}

function toPem(label: string, der: ArrayBuffer): string {
  const lines =
    Buffer.from(der)
      .toString('base64')
      .match(/.{1,64}/g) ?? []
  return `-----BEGIN ${label}-----\n${lines.join('\n')}\n-----END ${label}-----\n`
}

function jwkPart(value: string): bigint {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/')
  const pad = padded.length % 4 === 0 ? '' : '='.repeat(4 - (padded.length % 4))
  const bytes = Buffer.from(padded + pad, 'base64')
  return BigInt(`0x${bytes.toString('hex') || '0'}`)
}

const PUBLIC_EXPONENT = 65537n

/**
 * 2048-bit RSA with safe-prime factors. Partially blind signing derives a fresh exponent and
 * inverts it modulo phi(n). WebCrypto's generateKey does not use safe primes, so that inverse does
 * not exist for some metadata. p = 2_p'+1 and q = 2_q'+1 keep every odd derived exponent smaller
 * than p' and q' invertible. Native prime search takes about a minute. Callers cache the PEM. Bun's
 * crypto has no safe-prime generator, so this one call uses node:crypto.
 */
export async function generateSigningKeyPair(): Promise<CryptoKeyPair> {
  const { generatePrimeSync } = await import('node:crypto')
  for (let attempt = 1; attempt <= 12; attempt++) {
    console.error(`generating safe primes (attempt ${attempt})`)
    const left = generatePrimeSync(1024, {
      safe: true,
      bigint: true,
    }) as bigint
    const right = generatePrimeSync(1024, {
      safe: true,
      bigint: true,
    }) as bigint
    if (left === right) {
      continue
    }
    const modulus = left * right
    if (modulus.toString(2).length !== 2048) {
      continue
    }
    const primeP = left > right ? left : right
    const primeQ = left > right ? right : left
    const phi = (primeP - 1n) * (primeQ - 1n)
    const privateExponent = modInverse(PUBLIC_EXPONENT, phi)
    const jwk = privateJwk(modulus, privateExponent, primeP, primeQ)
    const privateKey = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSA-PSS', hash: HASH },
      true,
      ['sign'],
    )
    const publicKey = await crypto.subtle.importKey(
      'jwk',
      {
        kty: 'RSA',
        n: jwk.n,
        e: jwk.e,
        alg: 'PS384',
        ext: true,
        key_ops: ['verify'],
      },
      { name: 'RSA-PSS', hash: HASH },
      true,
      ['verify'],
    )
    return { privateKey, publicKey }
  }
  throw new Error('could not generate a 2048-bit safe-prime modulus')
}

export async function keyPairFromPrivatePem(pem: string): Promise<CryptoKeyPair> {
  const privateKey = await importPrivateKeyPem(pem)
  const jwk = await crypto.subtle.exportKey('jwk', privateKey)
  const publicKey = await crypto.subtle.importKey(
    'jwk',
    {
      kty: 'RSA',
      n: jwk.n,
      e: jwk.e,
      alg: 'PS384',
      ext: true,
      key_ops: ['verify'],
    },
    { name: 'RSA-PSS', hash: HASH },
    true,
    ['verify'],
  )
  return { privateKey, publicKey }
}

function privateJwk(
  modulus: bigint,
  privateExponent: bigint,
  primeP: bigint,
  primeQ: bigint,
): JsonWebKey {
  const dp = privateExponent % (primeP - 1n)
  const dq = privateExponent % (primeQ - 1n)
  const qi = modInverse(primeQ, primeP)
  return {
    kty: 'RSA',
    n: unsignedB64(modulus),
    e: unsignedB64(PUBLIC_EXPONENT),
    d: unsignedB64(privateExponent),
    p: unsignedB64(primeP),
    q: unsignedB64(primeQ),
    dp: unsignedB64(dp),
    dq: unsignedB64(dq),
    qi: unsignedB64(qi),
    alg: 'PS384',
    ext: true,
    key_ops: ['sign'],
  }
}

function unsignedB64(value: bigint): string {
  let hex = value.toString(16)
  if (hex.length % 2 === 1) {
    hex = `0${hex}`
  }
  return Buffer.from(hex, 'hex').toString('base64url')
}

function modInverse(value: bigint, modulus: bigint): bigint {
  let oldR = value
  let r = modulus
  let oldS = 1n
  let s = 0n
  while (r !== 0n) {
    const quotient = oldR / r
    ;[oldR, r] = [r, oldR - quotient * r]
    ;[oldS, s] = [s, oldS - quotient * s]
  }
  if (oldR !== 1n) {
    throw new Error('public exponent is not invertible')
  }
  return ((oldS % modulus) + modulus) % modulus
}

export async function exportPrivateKeyPem(key: CryptoKey): Promise<string> {
  return toPem('PRIVATE KEY', await crypto.subtle.exportKey('pkcs8', key))
}

export async function exportPublicKeyPem(key: CryptoKey): Promise<string> {
  return toPem('PUBLIC KEY', await crypto.subtle.exportKey('spki', key))
}

export async function importPrivateKeyPem(pem: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('pkcs8', pemToDer(pem), { name: 'RSA-PSS', hash: HASH }, true, [
    'sign',
  ])
}

export async function importPublicKeyPem(pem: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('spki', pemToDer(pem), { name: 'RSA-PSS', hash: HASH }, true, [
    'verify',
  ])
}

export async function publicModulus(key: CryptoKey): Promise<bigint> {
  const jwk = await crypto.subtle.exportKey('jwk', key)
  if (!jwk.n) {
    throw new Error('public key has no modulus')
  }
  return jwkPart(jwk.n)
}

/**
 * SHA-256 hex fingerprint of the canonical unsigned big-endian RSA public modulus. Identical for
 * matching private and public CryptoKeys regardless of PEM encoding.
 */
export async function publicModulusFingerprint(key: CryptoKey): Promise<string> {
  const modulus = await publicModulus(key)
  let hex = modulus.toString(16)
  if (hex.length % 2 === 1) {
    hex = `0${hex}`
  }
  const digest = await crypto.subtle.digest('SHA-256', Buffer.from(hex, 'hex'))
  return Buffer.from(digest).toString('hex')
}

/** SHA-256 modulus fingerprint of the committed packages/token/testdata/signing-key.pem fixture. */
export const TEST_SIGNING_KEY_MODULUS_SHA256 =
  '0682526db29d61fdd926ccef070d70793d2b514569f957b5ccc6684567fbca3f'
