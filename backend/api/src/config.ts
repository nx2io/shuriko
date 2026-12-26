import { createHash } from 'node:crypto'

import {
  DEFAULT_EXP_SLOT_SECONDS,
  DEFAULT_FREE_16M_MONTHLY_TOKENS,
  DEFAULT_FREE_256M_MONTHLY_TOKENS,
  normalizePem,
} from '@vpn/token'

export type AppMode = 'development' | 'production'

export type ArgonParams = {
  memoryCost: number
  timeCost: number
}

export const DEFAULT_FREE_MONTHLY_QUOTA_BYTES = 5 * 1024 * 1024 * 1024 // 5 GiB

export type AppConfig = {
  appEnv: AppMode
  adsEnabled: boolean
  adsMode: 'disabled' | 'stub' | 'live'
  adsSsvBypass: boolean
  playMode: 'stub' | 'live'
  stripeMode: 'stub' | 'live'
  appStoreMode: 'stub' | 'live'
  revenueCatMode: 'stub' | 'live'
  packageName: string
  kid: string
  tokenExpSlotSeconds: number
  rewardSeconds: number
  paidTokenCapSeconds: number
  freeMonthlyQuotaBytes: number
  /** Option 3A monthly free-tier token ceilings (base counts at 2 GiB, scaled up with the quota). */
  free16mMonthlyTokens: number
  free256mMonthlyTokens: number
  /** Optional UTC timestamp (ms) after which legacy v1 WireGuard tokens are rejected. */
  legacyV1SunsetAtMs: number | null
  /** Maximum remaining TTL (seconds) accepted by /v1/internal/tokens/redeem. */
  maxTokenRedeemTtlSeconds: number
  sessionTtlSeconds: number
  argon2: ArgonParams
  nodeSecret: string
  redisUrl?: string
  /** Optional dedicated Redis URL for spent:* token tombstones (falls back to REDIS_URL). */
  redeemRedisUrl?: string
  firebaseProjectId?: string
  firebaseApiKey?: string
  signingKeyPem?: string
  serviceAccountJson?: string
  appCheckProjectNumber?: string
  appCheckEnforce?: boolean
  stripeSecretKey?: string
  stripeWebhookSecret?: string
  stripePriceId?: string
  stripePriceIdMonthly?: string
  stripePriceIdYearly?: string
  stripeSuccessUrl: string
  stripeCancelUrl: string
  playRtdnAudience?: string
  appleBundleId: string
  appleIssuerId?: string
  appleKeyId?: string
  applePrivateKey?: string
  appleProductId: string
  revenueCatWebhookAuth?: string
  revenueCatSecretKey?: string
  revenueCatEntitlementId: string
  revenueCatWebAppId?: string
  revenueCatWebApiKey?: string
  revenueCatWebPurchaseLinkUrl?: string
  revenueCatWebOfferingId?: string
  revenueCatWebPackageMonthly?: string
  revenueCatWebPackageYearly?: string
  revenueCatWebCurrency: string
  revenueCatWebCustomerPortalUrl?: string
  googleClientIds: string[]
  googleOAuthClientId?: string
  googleOAuthClientSecret?: string
  publicApiBaseUrl?: string
  publicWebBaseUrl?: string
  ipSalt: string
  deviceQuotaSalt: string
}

function cleanEnv(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined
  }
  let trimmed = value.trim()
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      const parsed = JSON.parse(trimmed)
      if (typeof parsed === 'string') {
        trimmed = parsed.trim()
      }
    } catch {
      trimmed = trimmed.slice(1, -1).trim()
    }
  } else if (trimmed.startsWith("'") && trimmed.endsWith("'")) {
    trimmed = trimmed.slice(1, -1).trim()
  }
  return trimmed.length > 0 ? trimmed : undefined
}

function parseList(value: string | undefined): string[] {
  if (!value) {
    return []
  }
  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
}

function required(env: Record<string, string | undefined>, key: string): string {
  const value = cleanEnv(env[key])
  if (!value) {
    throw new Error(`${key} is required`)
  }
  return value
}

export function loadConfig(env: Record<string, string | undefined>): AppConfig {
  if (cleanEnv(env.FIRESTORE_EMULATOR_HOST)) {
    throw new Error(
      'self-hosted Firestore is not supported; use a Firebase project on firebase.google.com',
    )
  }
  const appEnv = cleanEnv(env.APP_ENV) === 'production' ? 'production' : 'development'
  const adsEnabled = isTruthy(cleanEnv(env.ADS_ENABLED))
  const rawAdsMode = cleanEnv(env.ADS_MODE)
  const adsMode: 'disabled' | 'stub' | 'live' = !adsEnabled
    ? 'disabled'
    : rawAdsMode === 'live'
      ? 'live'
      : 'stub'
  const adsSsvBypass = isTruthy(cleanEnv(env.ADS_SSV_BYPASS))
  const playMode = cleanEnv(env.PLAY_BILLING_MODE) === 'live' ? 'live' : 'stub'
  const stripeMode = cleanEnv(env.STRIPE_BILLING_MODE) === 'live' ? 'live' : 'stub'
  const appStoreMode = cleanEnv(env.APP_STORE_BILLING_MODE) === 'live' ? 'live' : 'stub'
  const revenueCatMode =
    cleanEnv(env.REVENUECAT_BILLING_MODE) === 'live' || cleanEnv(env.REVENUECAT_MODE) === 'live'
      ? 'live'
      : 'stub'
  const rawSigningKeyPem = cleanEnv(env.TOKEN_SIGNING_KEY_PEM)
  const stripePriceIdMonthly =
    cleanEnv(env.STRIPE_PRICE_ID_MONTHLY) ?? cleanEnv(env.STRIPE_PRICE_ID)
  const stripePriceIdYearly = cleanEnv(env.STRIPE_PRICE_ID_YEARLY)
  const explicitGoogleOAuthClientId = cleanEnv(env.GOOGLE_OAUTH_CLIENT_ID)
  const googleClientIds = [
    ...new Set([
      ...parseList(cleanEnv(env.GOOGLE_CLIENT_IDS)),
      ...parseList(cleanEnv(env.GOOGLE_WEB_CLIENT_ID)),
      ...(explicitGoogleOAuthClientId ? [explicitGoogleOAuthClientId] : []),
    ]),
  ]
  const googleOAuthClientId = explicitGoogleOAuthClientId ?? googleClientIds[0]
  const googleOAuthClientSecret = cleanEnv(env.GOOGLE_OAUTH_CLIENT_SECRET)
  const publicApiBaseUrl = normalizePublicBaseUrl(cleanEnv(env.PUBLIC_API_BASE_URL))
  const publicWebBaseUrl = normalizePublicBaseUrl(
    cleanEnv(env.PUBLIC_WEB_BASE_URL) ??
      cleanEnv(env.LANDING_BASE_URL) ??
      cleanEnv(env.WEB_PAYWALL_URL),
  )
  const explicitIpSalt = cleanEnv(env.IP_HASH_SALT)
  const ipSalt = explicitIpSalt ?? crypto.randomUUID()
  const firebaseProjectId = cleanEnv(env.FIREBASE_PROJECT_ID) ?? cleanEnv(env.FIRESTORE_PROJECT_ID)
  const nodeSecret = cleanEnv(env.NODE_SECRET) ?? 'dev-node-secret'
  const fallbackDeviceQuotaSalt = createHash('sha256')
    .update(`shuriko-device-quota:${firebaseProjectId ?? 'local'}:${nodeSecret}`)
    .digest('hex')
  const config: AppConfig = {
    appEnv,
    adsEnabled,
    adsMode,
    adsSsvBypass,
    playMode,
    stripeMode,
    appStoreMode,
    revenueCatMode,
    packageName: cleanEnv(env.PLAY_PACKAGE_NAME) ?? 'dev.shuriko.vpn',
    kid: cleanEnv(env.TOKEN_KEY_ID) ?? '1',
    tokenExpSlotSeconds: positive(cleanEnv(env.TOKEN_EXP_SLOT_SECONDS), DEFAULT_EXP_SLOT_SECONDS),
    rewardSeconds: positive(cleanEnv(env.REWARD_SECONDS), 21_600),
    paidTokenCapSeconds: positive(cleanEnv(env.PAID_TOKEN_CAP_SECONDS), 86_400),
    freeMonthlyQuotaBytes: positive(
      cleanEnv(env.FREE_MONTHLY_QUOTA_BYTES),
      DEFAULT_FREE_MONTHLY_QUOTA_BYTES,
    ),
    free16mMonthlyTokens: positive(
      cleanEnv(env.FREE_16M_MONTHLY_TOKENS),
      DEFAULT_FREE_16M_MONTHLY_TOKENS,
    ),
    free256mMonthlyTokens: positive(
      cleanEnv(env.FREE_256M_MONTHLY_TOKENS),
      DEFAULT_FREE_256M_MONTHLY_TOKENS,
    ),
    legacyV1SunsetAtMs: optionalTimestampMs(cleanEnv(env.LEGACY_V1_SUNSET_AT)),
    maxTokenRedeemTtlSeconds: positive(
      cleanEnv(env.MAX_TOKEN_REDEEM_TTL_SECONDS),
      48 * 3600,
    ),
    sessionTtlSeconds: positive(cleanEnv(env.SESSION_TTL_SECONDS), 30 * 24 * 3600),
    argon2:
      appEnv === 'production'
        ? { memoryCost: 65_536, timeCost: 3 }
        : {
            memoryCost: positive(cleanEnv(env.ARGON2_MEMORY_KIB), 8),
            timeCost: positive(cleanEnv(env.ARGON2_TIME), 1),
          },
    nodeSecret,
    redisUrl: cleanEnv(env.REDIS_URL),
    redeemRedisUrl: cleanEnv(env.REDEEM_REDIS_URL),
    // FIREBASE_PROJECT_ID is canonical; FIRESTORE_PROJECT_ID is kept as an alias.
    firebaseProjectId,
    firebaseApiKey: cleanEnv(env.FIREBASE_API_KEY),
    signingKeyPem: rawSigningKeyPem ? normalizePem(rawSigningKeyPem) : undefined,
    serviceAccountJson: cleanEnv(env.GOOGLE_SERVICE_ACCOUNT),
    appCheckProjectNumber: cleanEnv(env.APP_CHECK_PROJECT_NUMBER),
    appCheckEnforce: cleanEnv(env.APP_CHECK_ENFORCE) === 'true',
    stripeSecretKey: cleanEnv(env.STRIPE_SECRET_KEY),
    stripeWebhookSecret: cleanEnv(env.STRIPE_WEBHOOK_SECRET),
    stripePriceId: stripePriceIdMonthly,
    stripePriceIdMonthly,
    stripePriceIdYearly,
    stripeSuccessUrl: cleanEnv(env.STRIPE_SUCCESS_URL) ?? 'https://shurikovpn.com/billing/success',
    stripeCancelUrl: cleanEnv(env.STRIPE_CANCEL_URL) ?? 'https://shurikovpn.com/billing/cancel',
    playRtdnAudience: cleanEnv(env.PLAY_RTDN_AUDIENCE),
    appleBundleId: cleanEnv(env.APPLE_BUNDLE_ID) ?? '',
    appleIssuerId: cleanEnv(env.APPLE_ISSUER_ID),
    appleKeyId: cleanEnv(env.APPLE_KEY_ID),
    applePrivateKey: cleanEnv(env.APPLE_PRIVATE_KEY),
    appleProductId: cleanEnv(env.APPLE_PRODUCT_ID) ?? 'vpn_monthly',
    revenueCatWebhookAuth: cleanEnv(env.REVENUECAT_WEBHOOK_AUTH),
    revenueCatSecretKey: cleanEnv(env.REVENUECAT_SECRET_KEY),
    revenueCatEntitlementId: cleanEnv(env.REVENUECAT_ENTITLEMENT_ID) ?? 'shuriko_pro',
    revenueCatWebAppId: cleanEnv(env.REVENUECAT_WEB_APP_ID),
    revenueCatWebApiKey: cleanEnv(env.REVENUECAT_WEB_API_KEY),
    revenueCatWebPurchaseLinkUrl: cleanEnv(env.REVENUECAT_WEB_PURCHASE_LINK_URL),
    revenueCatWebOfferingId: cleanEnv(env.REVENUECAT_WEB_OFFERING_ID),
    revenueCatWebPackageMonthly: cleanEnv(env.REVENUECAT_WEB_PACKAGE_MONTHLY),
    revenueCatWebPackageYearly: cleanEnv(env.REVENUECAT_WEB_PACKAGE_YEARLY),
    revenueCatWebCurrency: normalizeCurrency(cleanEnv(env.REVENUECAT_WEB_CURRENCY)),
    revenueCatWebCustomerPortalUrl: cleanEnv(env.REVENUECAT_WEB_CUSTOMER_PORTAL_URL),
    googleClientIds,
    googleOAuthClientId,
    googleOAuthClientSecret,
    publicApiBaseUrl,
    publicWebBaseUrl,
    ipSalt,
    deviceQuotaSalt: cleanEnv(env.DEVICE_QUOTA_SALT) ?? explicitIpSalt ?? fallbackDeviceQuotaSalt,
  }

  if (appEnv === 'production') {
    if (config.adsSsvBypass) {
      throw new Error('ADS_SSV_BYPASS=true is refused in production')
    }
    if (!config.signingKeyPem?.includes('PRIVATE KEY')) {
      throw new Error('TOKEN_SIGNING_KEY_PEM is required in production')
    }
    if (
      (config.adsEnabled && adsMode !== 'live') ||
      (playMode !== 'live' &&
        stripeMode !== 'live' &&
        appStoreMode !== 'live' &&
        revenueCatMode !== 'live')
    ) {
      throw new Error('production refuses stub billing or ads')
    }
    if (revenueCatMode === 'live' && !config.revenueCatWebhookAuth) {
      throw new Error('REVENUECAT_WEBHOOK_AUTH is required when REVENUECAT_BILLING_MODE=live')
    }
    if (
      stripeMode === 'live' &&
      (!config.stripeSecretKey || !config.stripeWebhookSecret || !config.stripePriceIdMonthly)
    ) {
      throw new Error(
        'STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, and STRIPE_PRICE_ID_MONTHLY (or STRIPE_PRICE_ID) are required when STRIPE_BILLING_MODE=live',
      )
    }
    if (
      appStoreMode === 'live' &&
      (!config.appleBundleId ||
        !config.appleIssuerId ||
        !config.appleKeyId ||
        !config.applePrivateKey)
    ) {
      throw new Error(
        'APPLE_BUNDLE_ID, APPLE_ISSUER_ID, APPLE_KEY_ID, and APPLE_PRIVATE_KEY are required when APP_STORE_BILLING_MODE=live',
      )
    }
    if (!config.serviceAccountJson) {
      throw new Error('GOOGLE_SERVICE_ACCOUNT is required in production')
    }
    if (!config.appCheckProjectNumber) {
      throw new Error('APP_CHECK_PROJECT_NUMBER is required in production')
    }
    if (!config.redisUrl || !config.firebaseProjectId) {
      throw new Error('REDIS_URL and FIREBASE_PROJECT_ID are required in production')
    }
    if (!config.firebaseApiKey) {
      throw new Error('FIREBASE_API_KEY is required in production')
    }
    if (config.nodeSecret.length < 32 || config.nodeSecret === 'dev-node-secret') {
      throw new Error('NODE_SECRET is required in production')
    }
    required(env, 'TOKEN_SIGNING_KEY_PEM')
  }

  return config
}

function positive(value: string | undefined, fallback: number): number {
  if (!value) {
    return fallback
  }
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error('expected a positive integer')
  }
  return parsed
}

function optionalTimestampMs(value: string | undefined): number | null {
  if (!value) {
    return null
  }
  if (/^\d+$/.test(value)) {
    const num = Number(value)
    if (!Number.isSafeInteger(num) || num <= 0) {
      throw new Error('LEGACY_V1_SUNSET_AT must be a valid ISO timestamp or Unix timestamp')
    }
    // Interpret 10-digit values as Unix seconds and 13-digit values as Unix milliseconds
    return num < 10_000_000_000 ? num * 1000 : num
  }
  const parsed = Date.parse(value)
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error('LEGACY_V1_SUNSET_AT must be a valid ISO timestamp or Unix timestamp')
  }
  return parsed
}

function isTruthy(value: string | undefined): boolean {
  if (!value) {
    return false
  }
  const normalized = value.toLowerCase()
  return normalized === 'true' || normalized === '1' || normalized === 'yes' || normalized === 'on'
}

function normalizeCurrency(value: string | undefined): string {
  if (!value) {
    return 'USD'
  }
  const upper = value.toUpperCase()
  return /^[A-Z]{3}$/.test(upper) ? upper : 'USD'
}

function normalizePublicBaseUrl(value: string | undefined): string | undefined {
  if (!value) {
    return undefined
  }
  try {
    const parsed = new URL(value)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return undefined
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '')
  } catch {
    return undefined
  }
}
