import { createHash } from 'node:crypto'

import {
  exportPublicKeyPem,
  finalizeToken,
  prepareAndBlind,
  type TokenVersion,
} from '@vpn/token'
import { loadTestSigningKey } from '@vpn/token/test-key'

import { createApi } from './app'
import { loadConfig } from './config'
import type { ApiDeps, NodeRecord } from './deps'
import { AllowAppCheck, type AppCheckVerifier } from './infra/app-check'
import type { AppStoreClient } from './infra/app-store'
import {
  DisabledGoogleIdTokenVerifier,
  DisabledGoogleOAuthCodeExchanger,
  type GoogleIdTokenVerifier,
  type GoogleOAuthCodeExchanger,
} from './infra/google'
import { type Identity, LocalIdentity } from './infra/identity'
import { StaticLimits } from './infra/limits'
import type { PlayVerifier } from './infra/play'
import type { RevenueCatVerifier } from './infra/revenuecat'
import { type AdVerifier, KeyedAdVerifier } from './infra/ssv'
import { type Kv, MemoryAccounts, MemoryKv } from './infra/store'
import type { Telemetry } from './infra/telemetry'
import type { StripeVerifier } from './infra/stripe'
import { BillingProviderFactory } from './modules/billing/billing.factory'
import { AccountEntitlementRepository } from './modules/billing/entitlement.repository'
import { signerFromPrivateKey } from './modules/tokens/tokens.service'
import type { Clock } from './shared/clock'
import { Logger } from './shared/log'
import { Metrics } from './shared/metrics'
import { hashPassword } from './shared/password'

export function manualClock(start: number): Clock & { set(value: number): void } {
  let now = start
  return {
    now: () => now,
    set: (value: number) => {
      now = value
    },
  }
}

export async function createTestApi(options?: {
  appCheck?: AppCheckVerifier
  play?: PlayVerifier
  stripe?: StripeVerifier
  appStore?: AppStoreClient
  revenuecat?: RevenueCatVerifier
  ads?: AdVerifier
  identity?: Identity
  googleAuth?: GoogleIdTokenVerifier
  googleOAuth?: GoogleOAuthCodeExchanger
  appEnv?: 'development' | 'production'
  env?: Record<string, string | undefined>
  kv?: Kv
  telemetry?: Telemetry
}) {
  const clock = manualClock(Date.parse('2026-10-16T00:00:00Z'))
  const config = loadConfig({
    APP_ENV: options?.appEnv ?? 'development',
    NODE_SECRET: 'dev-node-secret',
    IP_HASH_SALT: 'test-salt',
    ARGON2_MEMORY_KIB: '8',
    ARGON2_TIME: '1',
    ...(options?.appEnv === 'production'
      ? {
          PLAY_BILLING_MODE: 'live',
          ADS_MODE: 'live',
          TOKEN_SIGNING_KEY_PEM: '-----BEGIN PRIVATE KEY-----\nTEST\n-----END PRIVATE KEY-----',
          GOOGLE_SERVICE_ACCOUNT: '{}',
          APP_CHECK_PROJECT_NUMBER: '123',
          REDIS_URL: 'redis://127.0.0.1:6379',
          FIREBASE_PROJECT_ID: 'vpn-test',
          FIREBASE_API_KEY: 'test-web-api-key',
          NODE_SECRET: 'production-node-secret-must-be-long',
        }
      : {}),
    ...options?.env,
  })
  const { privateKey, publicKey } = await loadTestSigningKey()
  const publicKeyPem = await exportPublicKeyPem(publicKey)
  const signer = await signerFromPrivateKey(privateKey, publicKeyPem, config.kid)
  const log = new Logger()
  const metrics = new Metrics()
  const kv = options?.kv ?? new MemoryKv(clock)
  const accounts = new MemoryAccounts()
  const dummyPasswordHash = await hashPassword('not-a-user-password', config.argon2)
  const deps: ApiDeps = {
    config,
    accounts,
    kv,
    clock,
    signer,
    billing: BillingProviderFactory.getInstance().gateway(
      config,
      {
        now: () => clock.now(),
        serviceAccount: null,
        applePrivateKeyPem: null,
        play: options?.play,
        stripe: options?.stripe,
        appStore: options?.appStore,
        revenuecat: options?.revenuecat,
      },
      log,
      metrics,
    ),
    entitlements: new AccountEntitlementRepository(accounts, clock),
    ads: options?.ads ?? new KeyedAdVerifier(async () => new Map()),
    limits: new StaticLimits({
      rewardSeconds: config.rewardSeconds,
      paidTokenCapSeconds: config.paidTokenCapSeconds,
      freeMonthlyQuotaBytes: config.freeMonthlyQuotaBytes,
    }),
    appCheck: options?.appCheck ?? new AllowAppCheck(),
    log,
    metrics,
    telemetry: options?.telemetry,
    identity: options?.identity ?? new LocalIdentity(config.argon2, dummyPasswordHash),
    googleAuth: options?.googleAuth ?? new DisabledGoogleIdTokenVerifier(),
    googleOAuth: options?.googleOAuth ?? new DisabledGoogleOAuthCodeExchanger(),
  }
  return {
    app: createApi(deps),
    clock,
    log,
    metrics,
    kv,
    accounts,
    publicKey,
    privateKey,
    signer,
    config,
  }
}

export function call(
  app: { handle: (request: Request) => Promise<Response> },
  method: string,
  path: string,
  input?: {
    token?: string
    body?: unknown
    headers?: Record<string, string>
  },
) {
  const headers = new Headers(input?.headers)
  if (input?.body !== undefined) {
    headers.set('content-type', 'application/json')
  }
  if (input?.token) {
    headers.set('authorization', `Bearer ${input.token}`)
  }
  return app.handle(
    new Request(`http://vpn.local${path}`, {
      method,
      headers,
      body: input?.body !== undefined ? JSON.stringify(input.body) : undefined,
    }),
  )
}

let accountFixtureSeq = 0

export type SignedInAccountResult = {
  token: string
  account: {
    id: string
    email: string
    plan: 'free' | 'paid'
    accessExpiresAt: number | null
    isGuest: boolean
    hasPassword: boolean
    googleLinked: boolean
  }
  quota?: {
    month: string
    usedBytes: number
    limitBytes: number
    remainingBytes: number
    resetsAt: number
    exceeded: boolean
    unlimited: boolean
  }
}

export async function createSignedInAccount(
  app: { handle: (request: Request) => Promise<Response> },
  opts?: {
    email?: string
    password?: string
    guest?: boolean
    deviceId?: string
    headers?: Record<string, string>
  },
): Promise<SignedInAccountResult> {
  accountFixtureSeq += 1
  const forwardedFor = opts?.headers?.['x-forwarded-for'] ?? `198.51.100.${(accountFixtureSeq % 250) + 1}-${accountFixtureSeq}`
  const headers: Record<string, string> = {
    ...opts?.headers,
    'x-forwarded-for': forwardedFor,
  }
  if (opts?.guest) {
    const res = await call(app, 'POST', '/v1/accounts/guest', {
      headers,
      body: opts.deviceId ? { deviceId: opts.deviceId } : {},
    })
    if (res.status !== 200 && res.status !== 201) {
      throw new Error(`createSignedInAccount(guest) failed with ${res.status}`)
    }
    return (await res.json()) as SignedInAccountResult
  }
  const email = opts?.email ?? `user-${accountFixtureSeq}@example.com`
  const password = opts?.password ?? 'correct-horse'
  const res = await call(app, 'POST', '/v1/accounts', {
    headers,
    body: { email, password },
  })
  if (res.status !== 201) {
    throw new Error(`createSignedInAccount(${email}) failed with ${res.status}`)
  }
  return (await res.json()) as SignedInAccountResult
}

export type MintedToken = {
  prepared: Uint8Array
  signature: Uint8Array
  tokenHash: string
  blindSig: string
  blindedMsg: string
}

export async function mintUnlinkableToken(
  api: {
    app: { handle: (request: Request) => Promise<Response> }
    publicKey: CryptoKey
  },
  sessionToken: string,
  opts?: {
    nonce?: string
    recover?: boolean
    noFill?: boolean
    tokenVersion?: TokenVersion
    tierHint?: 'free_16m' | 'free_256m'
    count?: number
    headers?: Record<string, string>
  },
) {
  const grantBody: Record<string, unknown> = {}
  if (opts?.nonce !== undefined) grantBody.nonce = opts.nonce
  if (opts?.recover !== undefined) grantBody.recover = opts.recover
  if (opts?.noFill !== undefined) grantBody.noFill = opts.noFill
  if (opts?.tokenVersion !== undefined) grantBody.tokenVersion = opts.tokenVersion
  if (opts?.tierHint !== undefined) grantBody.tierHint = opts.tierHint
  if (opts?.count !== undefined) grantBody.count = opts.count

  const grantRes = await call(api.app, 'POST', '/v1/tokens/grant', {
    token: sessionToken,
    headers: opts?.headers,
    body: grantBody,
  })
  if (grantRes.status !== 200) {
    throw new Error(`mintUnlinkableToken grant failed with ${grantRes.status}`)
  }
  const grant = (await grantRes.json()) as {
    grantId: string
    info: string
    publicKey: string
    kid: string
    tokenVersion?: TokenVersion
    count?: number
    rewardStartedAt?: number
    expiresAt?: number
  }
  const infoBytes = new Uint8Array(Buffer.from(grant.info, 'base64'))
  const count = grant.count ?? 1
  const blindedItems = await Promise.all(
    Array.from({ length: count }, () =>
      prepareAndBlind(api.publicKey, crypto.getRandomValues(new Uint8Array(32)), infoBytes),
    ),
  )

  const useBatch = count > 1
  const signRes = await call(api.app, 'POST', '/v1/tokens/sign', {
    token: sessionToken,
    headers: opts?.headers,
    body: useBatch
      ? {
          grantId: grant.grantId,
          blindedMsgs: blindedItems.map((b) => Buffer.from(b.blindedMsg).toString('base64')),
        }
      : {
          grantId: grant.grantId,
          blindedMsg: Buffer.from(blindedItems[0].blindedMsg).toString('base64'),
        },
  })
  if (signRes.status !== 200) {
    throw new Error(`mintUnlinkableToken sign failed with ${signRes.status}`)
  }
  const signBody = (await signRes.json()) as { blindSig?: string; blindSigs?: string[] }
  const blindSigs = useBatch ? (signBody.blindSigs ?? []) : [signBody.blindSig ?? '']

  const tokens: MintedToken[] = await Promise.all(
    blindedItems.map(async (item, index) => {
      const blindSig = blindSigs[index] ?? ''
      const signature = await finalizeToken(
        api.publicKey,
        new Uint8Array(Buffer.from(blindSig, 'base64')),
        item.inv,
      )
      return {
        prepared: item.prepared,
        signature,
        tokenHash: createHash('sha256').update(item.prepared).digest('hex'),
        blindSig,
        blindedMsg: Buffer.from(item.blindedMsg).toString('base64'),
      }
    }),
  )

  return {
    grant,
    infoBytes,
    tokens,
    ...tokens[0],
  }
}

export function makeTestNodeRecord(overrides?: Partial<NodeRecord>): NodeRecord {
  return {
    id: 'eu-ie-01',
    label: 'Dublin',
    region: 'Europe',
    country: 'IE',
    endpoint: '198.51.100.10:51820',
    publicKey: `${'A'.repeat(43)}=`,
    load: 12,
    freeTier: true,
    agentUrl: 'https://198.51.100.10:3001',
    protocols: {
      wireguard: { enabled: true, healthy: true, port: 51820 },
      vless: {
        enabled: true,
        healthy: true,
        port: 443,
        flow: 'xtls-rprx-vision',
        realityPublicKey: 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG',
        shortIds: ['a1b2c3d4', 'deadbeef'],
        sni: 'www.cloudflare.com',
        fingerprint: 'chrome',
      },
      hysteria2: {
        enabled: true,
        healthy: true,
        port: 443,
        sni: '198.51.100.10',
        obfs: 'none',
        certMode: 'acme',
      },
    },
    ...overrides,
  }
}
