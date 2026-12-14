// SPDX-License-Identifier: AGPL-3.0-only
import { beforeAll, describe, expect, test } from 'bun:test'
import { X509Certificate } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { BillingUnavailable } from '../shared/billing'
import {
  type AppleTransaction,
  appleRootCertificates,
  LiveAppStoreClient,
  readPrivateKeyPem,
  StubAppStoreClient,
  verifyAppleJws,
} from './app-store'

const NOW = Date.parse('2026-10-16T00:00:00Z')
const ACCOUNT = '11111111-1111-4111-8111-111111111111'

describe('infra/app-store', () => {
  test('appleRootCertificates loads Apple Root CA G3 and readPrivateKeyPem handles inline or file paths', async () => {
    const roots = appleRootCertificates()
    expect(roots).toHaveLength(1)
    expect(roots[0]?.subject).toContain('Apple Root CA - G3')

    expect(await readPrivateKeyPem('"-----BEGIN PRIVATE KEY-----\\nABC\\n-----END PRIVATE KEY-----"')).toBe(
      '-----BEGIN PRIVATE KEY-----\nABC\n-----END PRIVATE KEY-----',
    )

    const dir = await mkdtemp(join(tmpdir(), 'shuriko-pem-'))
    try {
      const path = join(dir, 'apple.p8')
      await writeFile(path, '-----BEGIN PRIVATE KEY-----\nFILE\n-----END PRIVATE KEY-----\n')
      expect(await readPrivateKeyPem(path)).toContain('FILE')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  test('StubAppStoreClient handles dev transactions and notifications', async () => {
    const stub = new StubAppStoreClient(() => NOW)
    expect(await stub.verifyTransaction({ signedTransaction: 'dev-valid' })).toEqual({
      active: true,
      expiresAt: NOW + 30 * 86_400_000,
      appAccountToken: null,
    })
    expect(await stub.verifyTransaction({ signedTransaction: 'dev-expired' })).toEqual({
      active: false,
      expiresAt: NOW - 1000,
      appAccountToken: null,
    })
    expect(await stub.verifyTransaction({ signedTransaction: 'bad' })).toBeNull()

    expect(await stub.verifyNotification('dev-ignored')).toEqual({ ignored: true })
    expect(await stub.verifyNotification(`dev-valid:${ACCOUNT.toUpperCase()}`)).toEqual({
      ignored: false,
      active: true,
      expiresAt: NOW + 30 * 86_400_000,
      appAccountToken: ACCOUNT,
    })
    expect(await stub.verifyNotification(`dev-expired:${ACCOUNT}`)).toEqual({
      ignored: false,
      active: false,
      expiresAt: null,
      appAccountToken: ACCOUNT,
    })
    expect(await stub.verifyNotification('dev-valid:')).toBeNull()
  })
})

describe('infra/app-store LiveAppStoreClient JWS chain verification', () => {
  let leafPem = ''
  let leafDer = ''
  let root: X509Certificate
  let otherRoot: X509Certificate

  beforeAll(async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vpn-apple-'))
    try {
      await openssl(dir, [
        'openssl',
        'ecparam',
        '-name',
        'prime256v1',
        '-genkey',
        '-noout',
        '-out',
        'root.key',
      ])
      await openssl(dir, [
        'openssl',
        'req',
        '-x509',
        '-new',
        '-key',
        'root.key',
        '-sha256',
        '-not_before',
        '20200101000000Z',
        '-not_after',
        '20350101000000Z',
        '-subj',
        '/CN=Test Root',
        '-out',
        'root.crt',
      ])
      await openssl(dir, [
        'openssl',
        'ecparam',
        '-name',
        'prime256v1',
        '-genkey',
        '-noout',
        '-out',
        'leaf.key',
      ])
      await openssl(dir, [
        'openssl',
        'req',
        '-new',
        '-key',
        'leaf.key',
        '-sha256',
        '-subj',
        '/CN=Test Leaf',
        '-out',
        'leaf.csr',
      ])
      await openssl(dir, [
        'openssl',
        'x509',
        '-req',
        '-in',
        'leaf.csr',
        '-CA',
        'root.crt',
        '-CAkey',
        'root.key',
        '-CAcreateserial',
        '-sha256',
        '-not_before',
        '20200101000000Z',
        '-not_after',
        '20350101000000Z',
        '-out',
        'leaf.crt',
      ])
      await openssl(dir, [
        'openssl',
        'pkcs8',
        '-topk8',
        '-nocrypt',
        '-in',
        'leaf.key',
        '-out',
        'leaf.p8.pem',
      ])
      await openssl(dir, [
        'openssl',
        'x509',
        '-in',
        'leaf.crt',
        '-outform',
        'DER',
        '-out',
        'leaf.der',
      ])
      await openssl(dir, [
        'openssl',
        'ecparam',
        '-name',
        'prime256v1',
        '-genkey',
        '-noout',
        '-out',
        'other.key',
      ])
      await openssl(dir, [
        'openssl',
        'req',
        '-x509',
        '-new',
        '-key',
        'other.key',
        '-sha256',
        '-not_before',
        '20200101000000Z',
        '-not_after',
        '20350101000000Z',
        '-subj',
        '/CN=Other Root',
        '-out',
        'other.crt',
      ])
      leafPem = await readFile(join(dir, 'leaf.p8.pem'), 'utf8')
      leafDer = Buffer.from(await readFile(join(dir, 'leaf.der'))).toString('base64')
      root = new X509Certificate(await readFile(join(dir, 'root.crt')))
      otherRoot = new X509Certificate(await readFile(join(dir, 'other.crt')))
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  test('verifyAppleJws accepts trusted chain and rejects expired/invalid JWS', async () => {
    const jws = await signTransaction(leafPem, leafDer, sampleTransaction())
    expect(await verifyAppleJws(jws, [root], NOW)).not.toBeNull()
    expect(await verifyAppleJws(jws, [root], Date.parse('2040-01-01T00:00:00Z'))).toBeNull()
    expect(await verifyAppleJws('malformed', [root], NOW)).toBeNull()
  })

  test('accepts a chain signed by the injected root and rejects an unknown certificate', async () => {
    const calls: string[] = []
    const client = new LiveAppStoreClient({
      bundleId: 'dev.shuriko.vpn',
      productId: 'vpn_monthly',
      issuerId: 'issuer-1',
      keyId: 'KEY123',
      privateKeyPem: leafPem,
      roots: [root],
      now: () => NOW,
      fetchImpl: (async (url: string | URL, init?: RequestInit) => {
        calls.push(url.toString())
        const header = new Headers(init?.headers).get('authorization') ?? ''
        const payload = JSON.parse(
          Buffer.from(header.replace('Bearer ', '').split('.')[1] ?? '', 'base64url').toString(),
        ) as { aud?: string; bid?: string }
        expect(payload.aud).toBe('appstoreconnect-v1')
        expect(payload.bid).toBe('dev.shuriko.vpn')
        const renewed = await signTransaction(leafPem, leafDer, {
          ...sampleTransaction(),
          expiresDate: Date.parse('2026-12-16T00:00:00Z'),
        })
        return Response.json({
          data: [
            {
              lastTransactions: [{ status: 1, signedTransactionInfo: renewed }],
            },
          ],
        })
      }) as typeof fetch,
    })
    const presented = await signTransaction(leafPem, leafDer, sampleTransaction())
    const paid = await client.verifyTransaction({
      signedTransaction: presented,
      billingAccountToken: ACCOUNT,
    })
    expect(paid?.active).toBe(true)
    expect(paid?.expiresAt).toBe(Date.parse('2026-12-16T00:00:00Z'))
    expect(calls[0]).toContain('api.storekit-sandbox.itunes.apple.com')
    expect(calls[0]).toContain('/inApps/v1/subscriptions/tx-1')

    const unknown = new LiveAppStoreClient({
      bundleId: 'dev.shuriko.vpn',
      productId: 'vpn_monthly',
      issuerId: 'issuer-1',
      keyId: 'KEY123',
      privateKeyPem: leafPem,
      roots: [otherRoot],
      now: () => NOW,
      fetchImpl: (async () => {
        throw new Error('unknown certificate must not call Apple')
      }) as unknown as typeof fetch,
    })
    expect(
      await unknown.verifyTransaction({
        signedTransaction: presented,
        billingAccountToken: ACCOUNT,
      }),
    ).toBeNull()

    const mismatch = await client.verifyTransaction({
      signedTransaction: presented,
      billingAccountToken: '22222222-2222-4222-8222-222222222222',
    })
    expect(mismatch).toBeNull()
    expect(calls).toHaveLength(1)
  })

  test('a revoked server status is inactive and a server error is unavailable', async () => {
    const revoked = new LiveAppStoreClient({
      ...optionsOf(leafPem, leafDer, root),
      fetchImpl: (async () => {
        const info = await signTransaction(leafPem, leafDer, sampleTransaction())
        return Response.json({
          data: [{ lastTransactions: [{ status: 5, signedTransactionInfo: info }] }],
        })
      }) as unknown as typeof fetch,
    })
    const result = await revoked.verifyTransaction({
      signedTransaction: await signTransaction(leafPem, leafDer, sampleTransaction()),
      billingAccountToken: ACCOUNT,
    })
    expect(result?.active).toBe(false)

    const down = new LiveAppStoreClient({
      ...optionsOf(leafPem, leafDer, root),
      fetchImpl: (async () => new Response('down', { status: 503 })) as unknown as typeof fetch,
    })
    await expect(
      down.verifyTransaction({
        signedTransaction: await signTransaction(leafPem, leafDer, sampleTransaction()),
        billingAccountToken: ACCOUNT,
      }),
    ).rejects.toBeInstanceOf(BillingUnavailable)
  })

  test('notifications follow the signed transaction and ignore unknown types', async () => {
    const client = new LiveAppStoreClient(optionsOf(leafPem, leafDer, root))
    const renewed = await signTransaction(leafPem, leafDer, sampleTransaction())
    const notice = await signOuter(leafPem, leafDer, {
      notificationType: 'DID_RENEW',
      data: {
        bundleId: 'dev.shuriko.vpn',
        signedTransactionInfo: renewed,
      },
    })
    const applied = await client.verifyNotification(notice)
    expect(applied && !applied.ignored && applied.active).toBe(true)

    const refunded = await signOuter(leafPem, leafDer, {
      notificationType: 'REFUND',
      data: {
        bundleId: 'dev.shuriko.vpn',
        signedTransactionInfo: renewed,
      },
    })
    const refund = await client.verifyNotification(refunded)
    expect(refund && !refund.ignored && refund.active).toBe(false)

    const ignored = await client.verifyNotification(
      await signOuter(leafPem, leafDer, { notificationType: 'TEST', data: {} }),
    )
    expect(ignored).toEqual({ ignored: true })
    expect(await client.verifyNotification('not-a-jws')).toBeNull()
  })
})

function sampleTransaction(): AppleTransaction {
  return {
    transactionId: 'tx-1',
    bundleId: 'dev.shuriko.vpn',
    productId: 'vpn_monthly',
    expiresDate: Date.parse('2026-11-16T00:00:00Z'),
    environment: 'Sandbox',
    appAccountToken: ACCOUNT,
    revocationDate: null,
  }
}

function optionsOf(leafPem: string, _leafDer: string, root: X509Certificate) {
  return {
    bundleId: 'dev.shuriko.vpn',
    productId: 'vpn_monthly',
    issuerId: 'issuer-1',
    keyId: 'KEY123',
    privateKeyPem: leafPem,
    roots: [root],
    now: () => NOW,
  }
}

async function signTransaction(
  privateKeyPem: string,
  leafDer: string,
  transaction: AppleTransaction,
): Promise<string> {
  return signEs256(
    privateKeyPem,
    { alg: 'ES256', x5c: [leafDer] },
    {
      transactionId: transaction.transactionId,
      bundleId: transaction.bundleId,
      productId: transaction.productId,
      expiresDate: transaction.expiresDate,
      environment: transaction.environment,
      appAccountToken: transaction.appAccountToken,
    },
  )
}

async function signOuter(
  privateKeyPem: string,
  leafDer: string,
  payload: Record<string, unknown>,
): Promise<string> {
  return signEs256(privateKeyPem, { alg: 'ES256', x5c: [leafDer] }, payload)
}

async function signEs256(
  privateKeyPem: string,
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
): Promise<string> {
  const encodedHeader = Buffer.from(JSON.stringify(header)).toString('base64url')
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToDer(privateKeyPem),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  )
  const signature = Buffer.from(
    await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      new TextEncoder().encode(`${encodedHeader}.${encodedPayload}`),
    ),
  ).toString('base64url')
  return `${encodedHeader}.${encodedPayload}.${signature}`
}

function pemToDer(pem: string): ArrayBuffer {
  const body = pem
    .replace(/-----BEGIN [^-]+-----/g, '')
    .replace(/-----END [^-]+-----/g, '')
    .replace(/\s+/g, '')
  const decoded = Buffer.from(body, 'base64')
  return decoded.buffer.slice(decoded.byteOffset, decoded.byteOffset + decoded.byteLength)
}

async function openssl(cwd: string, command: string[]): Promise<void> {
  const proc = Bun.spawn(command, { cwd, stdout: 'pipe', stderr: 'pipe' })
  const code = await proc.exited
  if (code !== 0) {
    throw new Error(`${command.join(' ')} failed: ${await new Response(proc.stderr).text()}`)
  }
}
