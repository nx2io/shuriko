import { exportPublicKeyPem } from '@vpn/token'
import { loadTestSigningKey } from '@vpn/token/test-key'

import { createApi } from './app'
import { loadConfig } from './config'
import type { ApiDeps } from './deps'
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
