// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'
import { exportPrivateKeyPem } from '@vpn/token'
import { loadTestSigningKey } from '@vpn/token/test-key'

import { DEFAULT_FREE_MONTHLY_QUOTA_BYTES, loadConfig } from './config'
import { parseServiceAccount, readServiceAccount } from './infra/google'

const VALID_PROD_ENV = {
  APP_ENV: 'production',
  TOKEN_SIGNING_KEY_PEM: '-----BEGIN PRIVATE KEY-----\nA\n-----END PRIVATE KEY-----',
  PLAY_BILLING_MODE: 'live',
  ADS_MODE: 'live',
  GOOGLE_SERVICE_ACCOUNT: '{}',
  APP_CHECK_PROJECT_NUMBER: '123',
  REDIS_URL: 'redis://127.0.0.1:6379',
  FIREBASE_PROJECT_ID: 'vpn-test',
  FIREBASE_API_KEY: 'test-web-api-key',
  NODE_SECRET: 'production-node-secret-must-be-long',
} as const

describe('config', () => {
  test('provides safe development defaults', () => {
    const config = loadConfig({})
    expect(config.appEnv).toBe('development')
    expect(config.adsEnabled).toBe(false)
    expect(config.adsMode).toBe('disabled')
    expect(config.adsSsvBypass).toBe(false)
    expect(config.argon2).toEqual({ memoryCost: 8, timeCost: 1 })
    expect(config.freeMonthlyQuotaBytes).toBe(DEFAULT_FREE_MONTHLY_QUOTA_BYTES)
    expect(config.legacyV1SunsetAtMs).toBeNull()
    expect(config.nodeSecret).toBe('dev-node-secret')
    expect(config.revenueCatWebCurrency).toBe('USD')
  })

  test('rejects FIRESTORE_EMULATOR_HOST', () => {
    expect(() => loadConfig({ FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' })).toThrow(
      'self-hosted Firestore',
    )
  })

  test('production refuses stub billing or ads and ADS_SSV_BYPASS=true', () => {
    expect(() =>
      loadConfig({
        APP_ENV: 'production',
        TOKEN_SIGNING_KEY_PEM: '-----BEGIN PRIVATE KEY-----\nA\n-----END PRIVATE KEY-----',
        PLAY_BILLING_MODE: 'stub',
        ADS_MODE: 'stub',
      }),
    ).toThrow('production refuses stub billing or ads')

    expect(() =>
      loadConfig({
        ...VALID_PROD_ENV,
        ADS_ENABLED: 'true',
        ADS_MODE: 'stub',
      }),
    ).toThrow('production refuses stub billing or ads')

    expect(() =>
      loadConfig({
        ...VALID_PROD_ENV,
        ADS_ENABLED: 'true',
        ADS_SSV_BYPASS: 'TRUE',
      }),
    ).toThrow('ADS_SSV_BYPASS=true is refused in production')

    expect(loadConfig({ ADS_SSV_BYPASS: '1' }).adsSsvBypass).toBe(true)
  })

  test('production argon2id uses 64 MiB and three iterations', () => {
    const config = loadConfig(VALID_PROD_ENV)
    expect(config.argon2).toEqual({ memoryCost: 65_536, timeCost: 3 })
  })

  test('production enforces required secrets per live billing provider and core infra', () => {
    expect(() =>
      loadConfig({
        ...VALID_PROD_ENV,
        TOKEN_SIGNING_KEY_PEM: undefined,
      }),
    ).toThrow('TOKEN_SIGNING_KEY_PEM')

    expect(() =>
      loadConfig({
        ...VALID_PROD_ENV,
        PLAY_BILLING_MODE: 'stub',
        APP_STORE_BILLING_MODE: 'live',
      }),
    ).toThrow('APPLE_PRIVATE_KEY')

    const appStoreOnly = loadConfig({
      ...VALID_PROD_ENV,
      PLAY_BILLING_MODE: 'stub',
      STRIPE_BILLING_MODE: 'stub',
      APP_STORE_BILLING_MODE: 'live',
      APPLE_BUNDLE_ID: 'dev.shuriko.vpn',
      APPLE_ISSUER_ID: 'issuer',
      APPLE_KEY_ID: 'KEY123',
      APPLE_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\nA\n-----END PRIVATE KEY-----',
    })
    expect(appStoreOnly.appStoreMode).toBe('live')
    expect(appStoreOnly.playMode).toBe('stub')
    expect(appStoreOnly.stripeMode).toBe('stub')

    expect(() =>
      loadConfig({
        ...VALID_PROD_ENV,
        STRIPE_BILLING_MODE: 'live',
      }),
    ).toThrow('STRIPE_SECRET_KEY')

    expect(() =>
      loadConfig({
        ...VALID_PROD_ENV,
        REVENUECAT_BILLING_MODE: 'live',
      }),
    ).toThrow('REVENUECAT_WEBHOOK_AUTH')

    expect(() =>
      loadConfig({
        ...VALID_PROD_ENV,
        NODE_SECRET: 'short',
      }),
    ).toThrow('NODE_SECRET')

    expect(() =>
      loadConfig({
        ...VALID_PROD_ENV,
        REDIS_URL: undefined,
      }),
    ).toThrow('REDIS_URL')

    expect(() =>
      loadConfig({
        ...VALID_PROD_ENV,
        FIREBASE_API_KEY: undefined,
      }),
    ).toThrow('FIREBASE_API_KEY')
  })

  test('normalizes single-line escaped PEM and service account JSON from container env vars', async () => {
    const { importPrivateKeyPem } = await import('@vpn/token')
    const { privateKey } = await loadTestSigningKey()
    const testPem = await exportPrivateKeyPem(privateKey)
    const singleLineQuotedPem = `"${testPem.trim().replace(/\n/g, '\\n')}"`

    const config = loadConfig({
      APP_ENV: '"production"',
      TOKEN_SIGNING_KEY_PEM: singleLineQuotedPem,
      STRIPE_BILLING_MODE: 'live',
      STRIPE_SECRET_KEY: ' "sk_live_test" ',
      STRIPE_WEBHOOK_SECRET: 'whsec_test',
      STRIPE_PRICE_ID: 'price_test',
      ADS_MODE: 'live',
      GOOGLE_SERVICE_ACCOUNT: `"{\\"project_id\\":\\"vpn-prod\\",\\"client_email\\":\\"api@vpn-prod.iam.gserviceaccount.com\\",\\"private_key\\":\\"${testPem.trim().replace(/\n/g, '\\\\n')}\\"}"`,
      APP_CHECK_PROJECT_NUMBER: '123456',
      REDIS_URL: ' "redis://127.0.0.1:6379" ',
      FIREBASE_PROJECT_ID: 'vpn-prod',
      FIREBASE_API_KEY: 'web-key',
      NODE_SECRET: 'production-node-secret-must-be-long',
    })

    expect(config.appEnv).toBe('production')
    expect(config.redisUrl).toBe('redis://127.0.0.1:6379')
    expect(config.stripeSecretKey).toBe('sk_live_test')
    expect(config.signingKeyPem).toContain('-----BEGIN PRIVATE KEY-----\n')
    expect(config.signingKeyPem).not.toContain('\\n')

    const importedKey = await importPrivateKeyPem(singleLineQuotedPem)
    expect(importedKey.type).toBe('private')

    const sa = await readServiceAccount(config.serviceAccountJson!)
    expect(sa.projectId).toBe('vpn-prod')
    expect(sa.clientEmail).toBe('api@vpn-prod.iam.gserviceaccount.com')
    expect(sa.privateKey).toContain('-----BEGIN PRIVATE KEY-----\n')
    expect(sa.privateKey).not.toContain('\\n')

    // Also accepts service account JSON where raw newlines appear inside private_key
    const rawNewlineJson = `{"project_id":"vpn-prod","client_email":"api@vpn-prod.iam.gserviceaccount.com","private_key":"${testPem.trim()}"}`
    const parsedRaw = parseServiceAccount(rawNewlineJson)
    expect(parsedRaw.privateKey).toContain('-----BEGIN PRIVATE KEY-----\n')
  })

  test('derives stable deviceQuotaSalt across restarts and parses timestamps/URLs/currencies', () => {
    const cfg1 = loadConfig({
      FIREBASE_PROJECT_ID: 'proj-stable-test',
      NODE_SECRET: 's'.repeat(40),
    })
    const cfg2 = loadConfig({
      FIREBASE_PROJECT_ID: 'proj-stable-test',
      NODE_SECRET: 's'.repeat(40),
    })
    expect(cfg1.deviceQuotaSalt).toBe(cfg2.deviceQuotaSalt)
    expect(cfg1.deviceQuotaSalt.length).toBeGreaterThanOrEqual(32)

    expect(
      loadConfig({ DEVICE_QUOTA_SALT: 'custom-salt', IP_HASH_SALT: 'ip-salt' }).deviceQuotaSalt,
    ).toBe('custom-salt')
    expect(loadConfig({ IP_HASH_SALT: 'ip-salt' }).deviceQuotaSalt).toBe('ip-salt')

    expect(loadConfig({ LEGACY_V1_SUNSET_AT: '1800000000' }).legacyV1SunsetAtMs).toBe(
      1_800_000_000_000,
    )
    expect(loadConfig({ LEGACY_V1_SUNSET_AT: '1800000000000' }).legacyV1SunsetAtMs).toBe(
      1_800_000_000_000,
    )
    expect(loadConfig({ LEGACY_V1_SUNSET_AT: '2027-01-01T00:00:00Z' }).legacyV1SunsetAtMs).toBe(
      Date.parse('2027-01-01T00:00:00Z'),
    )
    expect(() => loadConfig({ LEGACY_V1_SUNSET_AT: 'not-a-timestamp' })).toThrow()
    expect(() => loadConfig({ REWARD_SECONDS: '0' })).toThrow('expected a positive integer')

    const urls = loadConfig({
      PUBLIC_API_BASE_URL: 'https://api.shuriko.test///',
      PUBLIC_WEB_BASE_URL: 'ftp://bad.example.com',
      REVENUECAT_WEB_CURRENCY: 'eur',
    })
    expect(urls.publicApiBaseUrl).toBe('https://api.shuriko.test')
    expect(urls.publicWebBaseUrl).toBeUndefined()
    expect(urls.revenueCatWebCurrency).toBe('EUR')
  })
})
