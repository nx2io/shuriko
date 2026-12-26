import {
  exportPrivateKeyPem,
  exportPublicKeyPem,
  generateSigningKeyPair,
  importPrivateKeyPem,
  publicModulusFingerprint,
  TEST_SIGNING_KEY_MODULUS_SHA256,
} from '@vpn/token'
import { getAppCheck } from 'firebase-admin/app-check'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { getRemoteConfig } from 'firebase-admin/remote-config'

import { createApi } from './app'
import { loadConfig } from './config'
import { AdminAppCheck, AllowAppCheck } from './infra/app-check'
import { readPrivateKeyPem } from './infra/app-store'
import { initializeFirebase, reconnectFirestore } from './infra/firebase'
import { FirestoreAccounts } from './infra/firestore'
import {
  DisabledGoogleIdTokenVerifier,
  DisabledGoogleOAuthCodeExchanger,
  LiveGoogleIdTokenVerifier,
  LiveGoogleOAuthCodeExchanger,
  readServiceAccount,
} from './infra/google'
import { FirebaseIdentity, LocalIdentity } from './infra/identity'
import { CachingLimits, parseRemoteConfig, StaticLimits } from './infra/limits'
import { RedisKv } from './infra/redis'
import { googleAdKeyLoader, KeyedAdVerifier } from './infra/ssv'
import { MemoryAccounts, MemoryKv } from './infra/store'
import type { Telemetry } from './infra/telemetry'
import { BillingProviderFactory } from './modules/billing/billing.factory'
import { AccountEntitlementRepository } from './modules/billing/entitlement.repository'
import { signerFromPrivateKey } from './modules/tokens/tokens.service'
import { systemClock } from './shared/clock'
import { Logger } from './shared/log'
import { Metrics } from './shared/metrics'
import { hashPassword } from './shared/password'

export async function buildApi(
  env: Record<string, string | undefined> = process.env,
  telemetry?: Telemetry,
) {
  const config = loadConfig(env)
  const log = new Logger((line, record) => {
    console.log(line)
    telemetry?.log(record)
  })
  const metrics = new Metrics()
  const kv = config.redisUrl ? new RedisKv(config.redisUrl, { log }) : new MemoryKv(systemClock)
  const redeemKv = config.redeemRedisUrl
    ? new RedisKv(config.redeemRedisUrl, { log })
    : kv
  const serviceAccount = config.serviceAccountJson
    ? await readServiceAccount(config.serviceAccountJson)
    : null
  if (config.firebaseApiKey && (!serviceAccount || !config.firebaseProjectId)) {
    throw new Error('FIREBASE_API_KEY requires GOOGLE_SERVICE_ACCOUNT and FIREBASE_PROJECT_ID')
  }
  const firebaseProjectId = config.firebaseProjectId
  const firebase =
    serviceAccount && firebaseProjectId
      ? initializeFirebase(serviceAccount, firebaseProjectId)
      : null
  const accounts =
    firebase && serviceAccount && firebaseProjectId
      ? new FirestoreAccounts(getFirestore(firebase), {
          log,
          reconnectDb: () => reconnectFirestore(serviceAccount, firebaseProjectId),
        })
      : new MemoryAccounts()

  const signingPem = config.signingKeyPem ?? (await developmentKey())
  const privateKey = await importPrivateKeyPem(signingPem)
  await assertProductionSigningKey(config.appEnv, privateKey)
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
    { name: 'RSA-PSS', hash: 'SHA-384' },
    true,
    ['verify'],
  )
  const signer = await signerFromPrivateKey(
    privateKey,
    await exportPublicKeyPem(publicKey),
    config.kid,
  )
  if (config.appEnv === 'development') {
    await Bun.write('.data/dev-public-key.pem', signer.publicKeyPem)
  }
  const fallback = {
    rewardSeconds: config.rewardSeconds,
    paidTokenCapSeconds: config.paidTokenCapSeconds,
    freeMonthlyQuotaBytes: config.freeMonthlyQuotaBytes,
  }
  const limits = firebase
    ? new CachingLimits(
        fallback,
        async () => parseRemoteConfig(await getRemoteConfig(firebase).getTemplate(), fallback),
        () => systemClock.now(),
      )
    : new StaticLimits(fallback)

  const applePrivateKeyPem = config.applePrivateKey
    ? await readPrivateKeyPem(config.applePrivateKey)
    : null
  const billing = BillingProviderFactory.getInstance().gateway(
    config,
    {
      now: () => systemClock.now(),
      serviceAccount,
      applePrivateKeyPem,
    },
    log,
    metrics,
  )
  const app = createApi({
    config,
    accounts,
    kv,
    redeemKv,
    clock: systemClock,
    signer,
    billing,
    entitlements: new AccountEntitlementRepository(accounts, systemClock),
    ads: new KeyedAdVerifier(
      config.adsMode === 'live' ? googleAdKeyLoader() : async () => new Map(),
    ),
    limits,
    appCheck:
      config.appEnv === 'production' && firebase && config.appCheckProjectNumber
        ? new AdminAppCheck(
            getAppCheck(firebase),
            config.appCheckProjectNumber,
            config.appCheckEnforce ?? false,
          )
        : new AllowAppCheck(),
    log,
    metrics,
    telemetry,
    identity:
      firebase && config.firebaseApiKey
        ? new FirebaseIdentity(getAuth(firebase), config.firebaseApiKey, fetch, log)
        : new LocalIdentity(
            config.argon2,
            await hashPassword('not-a-user-password', config.argon2),
          ),
    googleAuth:
      config.googleClientIds.length > 0
        ? new LiveGoogleIdTokenVerifier(config.googleClientIds, () => systemClock.now())
        : new DisabledGoogleIdTokenVerifier(),
    googleOAuth:
      config.googleOAuthClientId && config.googleOAuthClientSecret
        ? new LiveGoogleOAuthCodeExchanger(
            config.googleOAuthClientId,
            config.googleOAuthClientSecret,
          )
        : new DisabledGoogleOAuthCodeExchanger(),
  })

  return { app, config, publicKeyPem: signer.publicKeyPem }
}

const TEST_FIXTURE_PATH = new URL(
  '../../../packages/token/testdata/signing-key.pem',
  import.meta.url,
)

export async function assertProductionSigningKey(appEnv: string, key: CryptoKey): Promise<void> {
  if (appEnv !== 'production') {
    return
  }
  const fingerprint = await publicModulusFingerprint(key)
  if (fingerprint === TEST_SIGNING_KEY_MODULUS_SHA256) {
    throw new Error(
      'Refusing to boot in production with the committed test signing key (packages/token/testdata/signing-key.pem)',
    )
  }
  const fixtureFile = Bun.file(TEST_FIXTURE_PATH)
  if (await fixtureFile.exists()) {
    const fixtureKey = await importPrivateKeyPem(await fixtureFile.text())
    const fixtureFingerprint = await publicModulusFingerprint(fixtureKey)
    if (fingerprint === fixtureFingerprint) {
      throw new Error(
        'Refusing to boot in production with the committed test signing key (packages/token/testdata/signing-key.pem)',
      )
    }
  }
}

async function developmentKey(): Promise<string> {
  const path = '.data/dev-signing-key.pem'
  const file = Bun.file(path)
  if (await file.exists()) {
    return file.text()
  }
  console.error('generating a dev signing key (safe primes, about a minute)')
  const pair = await generateSigningKeyPair()
  const pem = await exportPrivateKeyPem(pair.privateKey)
  await Bun.write(path, pem)
  return pem
}
