import { beforeAll, describe, expect, test } from 'bun:test'
import { X509Certificate } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { type AppleTransaction, LiveAppStoreClient } from '../../infra/app-store'
import { verifyGoogleOidc } from '../../infra/google'
import { GooglePlayVerifier } from '../../infra/play'
import { LiveRevenueCatVerifier, validateSafeHttpsUrl } from '../../infra/revenuecat'
import { BillingUnavailable } from '../../shared/billing'
import { Logger } from '../../shared/log'
import { Metrics } from '../../shared/metrics'
import { AuditedBillingProvider } from './billing.decorator'
import { BillingProviderFactory } from './billing.factory'
import type { BillingProvider, ClientProof } from './billing.provider'

const NOW = Date.parse('2026-10-16T00:00:00Z')
const ACCOUNT = '11111111-1111-4111-8111-111111111111'

describe('billing providers', () => {
  test('factory singleton returns one instance', () => {
    expect(BillingProviderFactory.getInstance()).toBe(BillingProviderFactory.getInstance())
  })

  test('decorator records the outcome and drops the purchase proof', async () => {
    const secret = 'super-secret-jws-value'
    const inner: BillingProvider = {
      id: 'app_store',
      verifyClient: async () => ({
        provider: 'app_store',
        accountId: 'acc',
        active: true,
        expiresAt: NOW + 1000,
      }),
      verifyNotification: async () => ({ ignored: true }),
    }
    const log = new Logger()
    const metrics = new Metrics()
    const audited = new AuditedBillingProvider(inner, log, metrics)
    const proof: ClientProof = {
      kind: 'app_store',
      accountId: 'acc',
      billingAccountToken: ACCOUNT,
      signedTransaction: secret,
    }
    expect((await audited.verifyClient(proof))?.active).toBe(true)
    expect(log.text()).not.toContain(secret)
    expect(log.text()).toContain('"provider":"app_store"')
    expect(log.text()).toContain('"outcome":"paid"')
    expect(metrics.text()).toContain('billing_events_total{provider="app_store",outcome="paid"} 1')
  })

  test('play acknowledge runs only while the subscription is pending', async () => {
    const calls: string[] = []
    const subscription = {
      subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
      acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
      externalAccountIdentifiers: { obfuscatedExternalAccountId: ACCOUNT },
      lineItems: [{ productId: 'vpn_monthly', expiryTime: '2026-11-16T00:00:00Z' }],
    }
    const fetchImpl = (async (url: string | URL, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      calls.push(`${method} ${url.toString()}`)
      if (url.toString().endsWith(':acknowledge')) {
        return new Response('{}', { status: 200 })
      }
      return Response.json(subscription)
    }) as typeof fetch
    const verifier = new GooglePlayVerifier(
      async () => 'ya29.test',
      () => NOW,
      fetchImpl,
    )
    const pending = await verifier.verify({
      packageName: 'dev.shuriko.vpn',
      productId: 'vpn_monthly',
      purchaseToken: 'purchase-token',
    })
    expect(pending?.active).toBe(true)
    expect(pending?.obfuscatedAccountId).toBe(ACCOUNT)
    expect(calls.filter((call) => call.startsWith('POST'))).toHaveLength(1)

    calls.length = 0
    subscription.acknowledgementState = 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED'
    await verifier.verify({
      packageName: 'dev.shuriko.vpn',
      productId: 'vpn_monthly',
      purchaseToken: 'purchase-token',
    })
    expect(calls.some((call) => call.startsWith('POST'))).toBe(false)

    const failing = new GooglePlayVerifier(
      async () => 'ya29.test',
      () => NOW,
      (async (url: string | URL) =>
        url.toString().endsWith(':acknowledge')
          ? new Response('no', { status: 500 })
          : Response.json({
              ...subscription,
              acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
            })) as typeof fetch,
    )
    await expect(
      failing.verify({
        packageName: 'dev.shuriko.vpn',
        productId: 'vpn_monthly',
        purchaseToken: 'purchase-token',
      }),
    ).rejects.toBeInstanceOf(BillingUnavailable)
  })

  test('google oidc accepts the configured audience and rejects a different one', async () => {
    const pair = await crypto.subtle.generateKey(
      {
        name: 'RSASSA-PKCS1-v1_5',
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: 'SHA-256',
      },
      true,
      ['sign', 'verify'],
    )
    const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey)
    jwk.kid = 'test-key'
    jwk.alg = 'RS256'
    const fetchImpl = (async () => Response.json({ keys: [jwk] })) as typeof fetch
    const audience = 'https://api.example/v1/billing/play/rtdn'
    const matching = await signedOidc(pair.privateKey, audience)
    const other = await signedOidc(pair.privateKey, 'https://wrong.example/rtdn')
    expect(
      await verifyGoogleOidc({
        authorization: `Bearer ${matching}`,
        audience,
        nowMs: NOW,
        fetchImpl,
      }),
    ).toBe(true)
    expect(
      await verifyGoogleOidc({
        authorization: `Bearer ${other}`,
        audience,
        nowMs: NOW,
        fetchImpl,
      }),
    ).toBe(false)
  })

  test('revenuecat web billing loads live offerings, builds purchase links, and returns managementUrl', async () => {
    const requests: string[] = []
    const fetchImpl = (async (url: string | URL) => {
      const urlStr = url.toString()
      requests.push(urlStr)
      if (urlStr.includes('/offerings')) {
        return Response.json({
          current_offering_id: 'default',
          offerings: [
            {
              identifier: 'default',
              packages: [
                {
                  identifier: '$rc_monthly',
                  platform_product_identifier: 'shuriko_pro_monthly',
                  package_type: 'MONTHLY',
                },
                {
                  identifier: '$rc_annual',
                  platform_product_identifier: 'shuriko_pro_yearly',
                  package_type: 'ANNUAL',
                },
              ],
            },
          ],
        })
      }
      if (urlStr.includes('/rcbilling/v1/subscribers/') && urlStr.includes('/products')) {
        return Response.json({
          product_details: [
            {
              identifier: 'shuriko_pro_monthly',
              default_purchase_option_id: 'base_option',
              subscription_options: {
                base_option: {
                  base: {
                    period_duration: 'P1M',
                    price: {
                      amount_micros: 5_000_000,
                      currency: 'USD',
                      formatted_price: '$5.00',
                    },
                  },
                },
              },
            },
            {
              identifier: 'shuriko_pro_yearly',
              default_purchase_option_id: 'base_option',
              subscription_options: {
                base_option: {
                  base: {
                    period_duration: 'P1Y',
                    price: {
                      amount_micros: 36_000_000,
                      currency: 'USD',
                      formatted_price: '$36.00',
                    },
                  },
                },
              },
            },
          ],
        })
      }
      if (urlStr.includes(`/subscribers/${ACCOUNT}`)) {
        return Response.json({
          subscriber: {
            management_url: 'https://billing.revenuecat.com/portal/session_abc',
            entitlements: {
              shuriko_pro: {
                expires_date: '2026-11-16T00:00:00Z',
                product_identifier: 'shuriko_pro_yearly',
              },
            },
          },
        })
      }
      return new Response('not found', { status: 404 })
    }) as typeof fetch

    const verifier = new LiveRevenueCatVerifier({
      secretKey: 'sk_test_rc',
      webhookAuth: 'rc_hook_secret',
      webAppId: 'app810024ec97',
      webApiKey: 'rcb_test_web_key',
      webPurchaseLinkUrl: 'https://pay.rev.cat/shuriko_token',
      now: () => NOW,
      fetchImpl,
    })

    const plans = await verifier.listWebPlans()
    expect(plans).toEqual([
      {
        id: 'shuriko_pro_monthly',
        packageId: '$rc_monthly',
        interval: 'month',
        unitAmount: 500,
        currency: 'usd',
        formattedPrice: '$5.00',
      },
      {
        id: 'shuriko_pro_yearly',
        packageId: '$rc_annual',
        interval: 'year',
        unitAmount: 3600,
        currency: 'usd',
        formattedPrice: '$36.00',
        equivalentMonthlyFormatted: '$3.00',
      },
    ])

    // Second call hits 5-minute TTL cache
    const countBefore = requests.length
    expect(await verifier.listWebPlans()).toHaveLength(2)
    expect(requests.length).toBe(countBefore)

    const checkout = await verifier.createWebCheckoutSession({
      billingAccountToken: ACCOUNT,
      interval: 'yearly',
    })
    expect(checkout?.provider).toBe('revenuecat_web')
    expect(checkout?.checkoutUrl).toBe(
      `https://pay.rev.cat/shuriko_token/${ACCOUNT}?package_id=%24rc_annual`,
    )

    const subscriber = await verifier.verifySubscriber(ACCOUNT)
    expect(subscriber.active).toBe(true)
    expect(subscriber.managementUrl).toBe('https://billing.revenuecat.com/portal/session_abc')

    // Rejects unsafe schemes and non-RevenueCat hosts for Web Purchase Links
    expect(validateSafeHttpsUrl('http://pay.rev.cat/tok', ['rev.cat'])).toBeNull()
    expect(validateSafeHttpsUrl('https://evil.example/tok', ['rev.cat'])).toBeNull()
    expect(validateSafeHttpsUrl('https://127.0.0.1/portal')).toBeNull()
  })
})

describe('app store signed transactions', () => {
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
      }) as typeof fetch,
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
      }) as typeof fetch,
    })
    const result = await revoked.verifyTransaction({
      signedTransaction: await signTransaction(leafPem, leafDer, sampleTransaction()),
      billingAccountToken: ACCOUNT,
    })
    expect(result?.active).toBe(false)

    const down = new LiveAppStoreClient({
      ...optionsOf(leafPem, leafDer, root),
      fetchImpl: (async () => new Response('down', { status: 503 })) as typeof fetch,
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

async function signedOidc(privateKey: CryptoKey, audience: string): Promise<string> {
  const now = Math.floor(NOW / 1000)
  const header = Buffer.from(
    JSON.stringify({ alg: 'RS256', kid: 'test-key', typ: 'JWT' }),
  ).toString('base64url')
  const payload = Buffer.from(
    JSON.stringify({
      iss: 'https://accounts.google.com',
      aud: audience,
      iat: now,
      exp: now + 600,
    }),
  ).toString('base64url')
  const signature = Buffer.from(
    await crypto.subtle.sign(
      'RSASSA-PKCS1-v1_5',
      privateKey,
      new TextEncoder().encode(`${header}.${payload}`),
    ),
  ).toString('base64url')
  return `${header}.${payload}.${signature}`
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
