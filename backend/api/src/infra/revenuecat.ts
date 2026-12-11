import { timingSafeEqual } from 'node:crypto'

import type {
  BillingInterval,
  BillingPlanOffer,
  CheckoutResult,
} from '../modules/billing/billing.provider'
import { BillingUnavailable } from '../shared/billing'
import { isBillingAccountToken } from './store'

export const DEFAULT_REVENUECAT_ENTITLEMENT_ID = 'shuriko_pro'
const REVENUECAT_API_BASE = 'https://api.revenuecat.com/v1'
const REVENUECAT_RCBILLING_BASE = 'https://api.revenuecat.com/rcbilling/v1'
const PLANS_CACHE_TTL_MS = 5 * 60_000
const SAFE_PACKAGE_ID_PATTERN = /^[a-zA-Z0-9_$.-]{1,128}$/

const WEB_PURCHASE_LINK_ALLOWED_HOSTS = ['rev.cat', 'revenuecat.com'] as const

const ZERO_DECIMAL_CURRENCIES = new Set([
  'bif',
  'clp',
  'djf',
  'gnf',
  'jpy',
  'kmf',
  'krw',
  'mga',
  'pyg',
  'rwf',
  'ugx',
  'vnd',
  'vuv',
  'xaf',
  'xof',
  'xpf',
])

export type RevenueCatSubscriberStatus = {
  active: boolean
  expiresAt: number | null
  productId?: string
  managementUrl?: string | null
}

export type RevenueCatWebCheckoutInput = {
  billingAccountToken: string
  interval?: BillingInterval
  packageId?: string
}

export type RevenueCatWebhookEvent = {
  id?: string
  type: string
  appUserId?: string
  originalAppUserId?: string
  aliases: string[]
  transferredTo: string[]
  entitlementIds: string[]
  productId?: string
  expirationAtMs: number | null
  cancelReason?: string
  environment?: string
}

export interface RevenueCatVerifier {
  readonly entitlementId: string
  verifySubscriber(appUserId: string): Promise<RevenueCatSubscriberStatus>
  verifyWebhookAuth(authorizationHeader: string | null): boolean
  parseWebhook(rawBody: string): RevenueCatWebhookEvent | null
  listWebPlans?(): Promise<BillingPlanOffer[] | null>
  createWebCheckoutSession?(input: RevenueCatWebCheckoutInput): Promise<CheckoutResult | null>
}

export type LiveRevenueCatConfig = {
  secretKey?: string
  webhookAuth: string
  entitlementId?: string
  apiBase?: string
  rcBillingApiBase?: string
  webAppId?: string
  webApiKey?: string
  webPurchaseLinkUrl?: string
  webOfferingId?: string
  webPackageMonthly?: string
  webPackageYearly?: string
  webCurrency?: string
  webCustomerPortalUrl?: string
  now: () => number
  fetchImpl?: typeof fetch
}

export function validateSafeHttpsUrl(
  rawUrl: string | undefined | null,
  allowedHostSuffixes?: readonly string[],
): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return null
  }
  const trimmed = rawUrl.trim()
  if (!trimmed) {
    return null
  }
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:') {
    return null
  }
  if (parsed.username || parsed.password) {
    return null
  }
  const host = parsed.hostname.toLowerCase()
  if (!host || host === 'localhost' || host.endsWith('.local') || isPrivateOrLoopbackIp(host)) {
    return null
  }
  if (allowedHostSuffixes && allowedHostSuffixes.length > 0) {
    const matched = allowedHostSuffixes.some(
      (suffix) => host === suffix || host.endsWith(`.${suffix}`),
    )
    if (!matched) {
      return null
    }
  }
  return parsed.toString()
}

function isPrivateOrLoopbackIp(hostname: string): boolean {
  const clean = hostname.replace(/^\[|\]$/g, '')
  if (
    clean === '::1' ||
    clean.startsWith('fc') ||
    clean.startsWith('fd') ||
    clean.startsWith('fe80:')
  ) {
    return true
  }
  const parts = clean.split('.')
  if (parts.length !== 4 || !parts.every((part) => /^\d{1,3}$/.test(part))) {
    return false
  }
  const nums = parts.map(Number)
  if (nums.some((n) => n < 0 || n > 255)) {
    return true
  }
  const [a, b] = nums
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  )
}

function formatCurrencyMinorUnit(unitAmount: number, currency: string): string {
  const lower = currency.toLowerCase()
  const divisor = ZERO_DECIMAL_CURRENCIES.has(lower) ? 1 : 100
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency.toUpperCase(),
  }).format(unitAmount / divisor)
}

function microsToMinorUnit(amountMicros: number, currency: string): number {
  const lower = currency.toLowerCase()
  // 1 currency unit = 1_000_000 micros; cents = micros / 10_000; zero-decimal = micros / 1_000_000.
  const divisor = ZERO_DECIMAL_CURRENCIES.has(lower) ? 1_000_000 : 10_000
  return Math.round(amountMicros / divisor)
}

function inferInterval(
  packageIdentifier: string,
  packageType?: string,
  periodDuration?: string,
  configuredMonthly?: string,
  configuredYearly?: string,
): 'month' | 'year' | null {
  if (configuredYearly && packageIdentifier === configuredYearly) {
    return 'year'
  }
  if (configuredMonthly && packageIdentifier === configuredMonthly) {
    return 'month'
  }
  const dur = periodDuration?.trim().toUpperCase()
  if (dur === 'P1Y' || dur === 'P12M') {
    return 'year'
  }
  if (dur === 'P1M' || dur === 'P30D') {
    return 'month'
  }
  const pType = packageType?.trim().toUpperCase()
  if (pType === 'ANNUAL' || pType === 'YEARLY') {
    return 'year'
  }
  if (pType === 'MONTHLY') {
    return 'month'
  }
  const idLower = packageIdentifier.trim().toLowerCase()
  if (
    idLower === '$rc_annual' ||
    idLower === 'rc_annual' ||
    idLower.includes('annual') ||
    idLower.includes('year')
  ) {
    return 'year'
  }
  if (idLower === '$rc_monthly' || idLower === 'rc_monthly' || idLower.includes('month')) {
    return 'month'
  }
  return null
}

type RawPriceObject = {
  amount_micros?: number
  amount?: number
  unit_amount?: number
  currency?: string
  formatted_price?: string
}

type RawSubscriptionPhase = {
  period_duration?: string
  cycle_count?: number
  price?: RawPriceObject | null
}

type RawWebProductDetail = {
  identifier?: string
  product_identifier?: string
  duration?: string
  default_purchase_option_id?: string
  current_price?: RawPriceObject
  pricing?: RawPriceObject
  subscription_options?: Record<
    string,
    {
      base?: RawSubscriptionPhase
      trial?: RawSubscriptionPhase | null
      intro_price?: RawSubscriptionPhase | null
      introductory_price?: RawSubscriptionPhase | null
    }
  >
}

type RawOfferingPackage = {
  identifier?: string
  platform_product_identifier?: string
  package_type?: string
  product?: RawWebProductDetail
}

type RawOfferingsResponse = {
  current_offering_id?: string | null
  offerings?: Array<{
    identifier?: string
    packages?: RawOfferingPackage[]
  }>
}

function parseRawPriceObject(
  rawPrice: RawPriceObject | undefined | null,
): { unitAmount: number; currency: string; formattedPrice: string } | null {
  if (!rawPrice || typeof rawPrice.currency !== 'string' || rawPrice.currency.trim().length < 3) {
    return null
  }
  const currency = rawPrice.currency.trim().toLowerCase()
  let unitAmount: number | null = null
  if (typeof rawPrice.amount_micros === 'number' && Number.isFinite(rawPrice.amount_micros)) {
    unitAmount = microsToMinorUnit(rawPrice.amount_micros, currency)
  } else if (typeof rawPrice.unit_amount === 'number' && Number.isFinite(rawPrice.unit_amount)) {
    unitAmount = Math.round(rawPrice.unit_amount)
  } else if (typeof rawPrice.amount === 'number' && Number.isFinite(rawPrice.amount)) {
    unitAmount = Math.round(rawPrice.amount)
  }
  if (unitAmount === null || unitAmount <= 0) {
    return null
  }
  const formattedPrice =
    typeof rawPrice.formatted_price === 'string' && rawPrice.formatted_price.trim().length > 0
      ? rawPrice.formatted_price.trim()
      : formatCurrencyMinorUnit(unitAmount, currency)
  return { unitAmount, currency, formattedPrice }
}

function extractPriceFromProduct(product: RawWebProductDetail): {
  unitAmount: number
  currency: string
  formattedPrice: string
  periodDuration?: string
  introUnitAmount?: number
  introFormattedPrice?: string
  introPeriodDuration?: string
  introCycleCount?: number
  introDiscountPercent?: number
  trialPeriodDuration?: string
} | null {
  const defaultOptKey = product.default_purchase_option_id
  const subscriptionOptions = product.subscription_options
  const selectedOption =
    (defaultOptKey && subscriptionOptions?.[defaultOptKey]) ||
    (subscriptionOptions ? Object.values(subscriptionOptions)[0] : undefined)

  const periodDuration = selectedOption?.base?.period_duration ?? product.duration
  const baseParsed = parseRawPriceObject(
    selectedOption?.base?.price ?? product.current_price ?? product.pricing,
  )
  if (!baseParsed) {
    return null
  }

  const introPhase = selectedOption?.intro_price ?? selectedOption?.introductory_price ?? null
  const introParsed = introPhase ? parseRawPriceObject(introPhase.price) : null
  const introPeriodDuration = introPhase?.period_duration?.trim() || undefined
  const introCycleCount =
    typeof introPhase?.cycle_count === 'number' && Number.isFinite(introPhase.cycle_count) && introPhase.cycle_count > 0
      ? Math.round(introPhase.cycle_count)
      : undefined

  let introDiscountPercent: number | undefined
  if (introParsed && introParsed.currency === baseParsed.currency && baseParsed.unitAmount > 0) {
    const baseDur = periodDuration?.trim().toUpperCase()
    const introDur = introPeriodDuration?.toUpperCase()
    const comparableBase =
      (baseDur === 'P1Y' || baseDur === 'P12M') && (introDur === 'P1M' || introDur === 'P30D')
        ? baseParsed.unitAmount / 12
        : baseParsed.unitAmount
    if (comparableBase > introParsed.unitAmount) {
      const pct = Math.round(((comparableBase - introParsed.unitAmount) / comparableBase) * 100)
      if (pct > 0 && pct < 100) {
        introDiscountPercent = pct
      }
    }
  }

  const trialPeriodDuration = selectedOption?.trial?.period_duration?.trim() || undefined

  return {
    unitAmount: baseParsed.unitAmount,
    currency: baseParsed.currency,
    formattedPrice: baseParsed.formattedPrice,
    periodDuration,
    ...(introParsed
      ? {
          introUnitAmount: introParsed.unitAmount,
          introFormattedPrice: introParsed.formattedPrice,
          introPeriodDuration,
          introCycleCount,
          introDiscountPercent,
        }
      : {}),
    ...(trialPeriodDuration ? { trialPeriodDuration } : {}),
  }
}

export function constantTimeTokenMatch(expected: string, provided: string | null): boolean {
  if (!expected || !provided) {
    return false
  }
  const normalizedProvided = provided.trim()
  const candidates = [normalizedProvided]
  if (normalizedProvided.toLowerCase().startsWith('bearer ')) {
    candidates.push(normalizedProvided.slice(7).trim())
  }
  const expectedBuf = Buffer.from(expected, 'utf8')
  for (const candidate of candidates) {
    const candidateBuf = Buffer.from(candidate, 'utf8')
    if (candidateBuf.length === expectedBuf.length && timingSafeEqual(candidateBuf, expectedBuf)) {
      return true
    }
  }
  return false
}

export function extractBillingTokenFromEvent(event: RevenueCatWebhookEvent): string | null {
  const candidates: string[] = [
    ...event.transferredTo,
    ...(event.appUserId ? [event.appUserId] : []),
    ...(event.originalAppUserId ? [event.originalAppUserId] : []),
    ...event.aliases,
  ]
  for (const candidate of candidates) {
    const normalized = candidate.trim().toLowerCase()
    if (isBillingAccountToken(normalized)) {
      return normalized
    }
  }
  return null
}

export function parseRevenueCatWebhookPayload(rawBody: string): RevenueCatWebhookEvent | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawBody)
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object') {
    return null
  }
  const root = parsed as Record<string, unknown>
  const rawEvent =
    root.event && typeof root.event === 'object' ? (root.event as Record<string, unknown>) : null
  if (!rawEvent || typeof rawEvent.type !== 'string' || rawEvent.type.trim().length === 0) {
    return null
  }

  const entitlementIds = new Set<string>()
  if (Array.isArray(rawEvent.entitlement_ids)) {
    for (const item of rawEvent.entitlement_ids) {
      if (typeof item === 'string' && item.trim().length > 0) {
        entitlementIds.add(item.trim())
      }
    }
  }
  if (typeof rawEvent.entitlement_id === 'string' && rawEvent.entitlement_id.trim().length > 0) {
    entitlementIds.add(rawEvent.entitlement_id.trim())
  }

  const aliases = Array.isArray(rawEvent.aliases)
    ? rawEvent.aliases.filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    : []
  const transferredTo = Array.isArray(rawEvent.transferred_to)
    ? rawEvent.transferred_to.filter(
        (v): v is string => typeof v === 'string' && v.trim().length > 0,
      )
    : []

  const expirationAtMs =
    typeof rawEvent.expiration_at_ms === 'number' && Number.isFinite(rawEvent.expiration_at_ms)
      ? Math.floor(rawEvent.expiration_at_ms)
      : null

  return {
    id: typeof rawEvent.id === 'string' ? rawEvent.id : undefined,
    type: rawEvent.type.trim().toUpperCase(),
    appUserId: typeof rawEvent.app_user_id === 'string' ? rawEvent.app_user_id : undefined,
    originalAppUserId:
      typeof rawEvent.original_app_user_id === 'string' ? rawEvent.original_app_user_id : undefined,
    aliases,
    transferredTo,
    entitlementIds: [...entitlementIds],
    productId: typeof rawEvent.product_id === 'string' ? rawEvent.product_id : undefined,
    expirationAtMs,
    cancelReason: typeof rawEvent.cancel_reason === 'string' ? rawEvent.cancel_reason : undefined,
    environment: typeof rawEvent.environment === 'string' ? rawEvent.environment : undefined,
  }
}

export class LiveRevenueCatVerifier implements RevenueCatVerifier {
  readonly entitlementId: string
  private readonly secretKey?: string
  private readonly webhookAuth: string
  private readonly apiBase: string
  private readonly rcBillingApiBase: string
  private readonly webAppId?: string
  private readonly webApiKey?: string
  private readonly webPurchaseLinkUrl?: string
  private readonly webOfferingId?: string
  private readonly webPackageMonthly?: string
  private readonly webPackageYearly?: string
  private readonly webCurrency: string
  private readonly webCustomerPortalUrl?: string
  private readonly now: () => number
  private readonly fetchImpl: typeof fetch
  private cachedPlans: { expiresAt: number; offers: BillingPlanOffer[] } | null = null

  constructor(config: LiveRevenueCatConfig) {
    this.secretKey = config.secretKey
    this.webhookAuth = config.webhookAuth
    this.entitlementId = config.entitlementId ?? DEFAULT_REVENUECAT_ENTITLEMENT_ID
    this.apiBase = (config.apiBase ?? REVENUECAT_API_BASE).replace(/\/+$/, '')
    this.rcBillingApiBase = (config.rcBillingApiBase ?? REVENUECAT_RCBILLING_BASE).replace(
      /\/+$/,
      '',
    )
    this.webAppId = config.webAppId
    this.webApiKey = config.webApiKey
    this.webPurchaseLinkUrl =
      validateSafeHttpsUrl(config.webPurchaseLinkUrl, WEB_PURCHASE_LINK_ALLOWED_HOSTS) ?? undefined
    this.webOfferingId = config.webOfferingId
    this.webPackageMonthly = config.webPackageMonthly
    this.webPackageYearly = config.webPackageYearly
    this.webCurrency = (config.webCurrency ?? 'USD').toUpperCase()
    this.webCustomerPortalUrl = validateSafeHttpsUrl(config.webCustomerPortalUrl) ?? undefined
    this.now = config.now
    this.fetchImpl = config.fetchImpl ?? fetch
  }

  verifyWebhookAuth(authorizationHeader: string | null): boolean {
    return constantTimeTokenMatch(this.webhookAuth, authorizationHeader)
  }

  parseWebhook(rawBody: string): RevenueCatWebhookEvent | null {
    return parseRevenueCatWebhookPayload(rawBody)
  }

  async verifySubscriber(appUserId: string): Promise<RevenueCatSubscriberStatus> {
    if (!this.secretKey) {
      throw new BillingUnavailable('REVENUECAT_SECRET_KEY is not configured')
    }
    const url = `${this.apiBase}/subscribers/${encodeURIComponent(appUserId)}`
    let response: Response
    try {
      response = await this.fetchImpl(url, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${this.secretKey}`,
          Accept: 'application/json',
        },
      })
    } catch (error) {
      throw new BillingUnavailable(
        `revenuecat subscriber lookup failed: ${error instanceof Error ? error.message : String(error)}`,
      )
    }

    if (response.status === 404) {
      return { active: false, expiresAt: null, managementUrl: null }
    }
    if (!response.ok) {
      throw new BillingUnavailable(`revenuecat api returned HTTP ${response.status}`)
    }

    const payload = (await response.json()) as {
      subscriber?: {
        management_url?: string | null
        entitlements?: Record<
          string,
          {
            expires_date?: string | null
            product_identifier?: string
          }
        >
      }
    }

    const managementUrl = validateSafeHttpsUrl(payload.subscriber?.management_url) ?? null

    const entitlement = payload.subscriber?.entitlements?.[this.entitlementId]
    if (!entitlement) {
      return { active: false, expiresAt: null, managementUrl }
    }

    const nowMs = this.now()
    const effectiveManagementUrl = managementUrl ?? this.webCustomerPortalUrl ?? null

    // Lifetime / non-expiring entitlement has expires_date === null in RevenueCat.
    if (entitlement.expires_date === null) {
      return {
        active: true,
        expiresAt: nowMs + 365 * 86_400_000,
        productId: entitlement.product_identifier,
        managementUrl: effectiveManagementUrl,
      }
    }

    const parsedExpires =
      typeof entitlement.expires_date === 'string'
        ? Date.parse(entitlement.expires_date)
        : Number.NaN
    if (!Number.isFinite(parsedExpires) || parsedExpires <= nowMs) {
      return {
        active: false,
        expiresAt: null,
        productId: entitlement.product_identifier,
        managementUrl,
      }
    }

    return {
      active: true,
      expiresAt: parsedExpires,
      productId: entitlement.product_identifier,
      managementUrl: effectiveManagementUrl,
    }
  }

  async listWebPlans(): Promise<BillingPlanOffer[] | null> {
    if (!this.webApiKey) {
      return null
    }
    const currentNow = this.now()
    if (this.cachedPlans && this.cachedPlans.expiresAt > currentNow) {
      return this.cachedPlans.offers
    }

    const probeUserId = `shuriko_web_catalog_${this.webAppId ?? 'default'}`
    try {
      const offeringsRes = await this.fetchImpl(
        `${this.apiBase}/subscribers/${encodeURIComponent(probeUserId)}/offerings`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${this.webApiKey}`,
            Accept: 'application/json',
            'X-Platform': 'web',
          },
        },
      )
      if (!offeringsRes.ok) {
        return null
      }
      const offeringsPayload = (await offeringsRes.json()) as RawOfferingsResponse
      const offerings = offeringsPayload.offerings ?? []
      const targetOfferingId =
        this.webOfferingId ?? offeringsPayload.current_offering_id ?? undefined
      const offering =
        (targetOfferingId
          ? offerings.find((item) => item.identifier === targetOfferingId)
          : undefined) ?? offerings[0]
      const packages = offering?.packages ?? []
      if (packages.length === 0) {
        return null
      }

      const productDetailsById = new Map<string, RawWebProductDetail>()
      const missingProductIds: string[] = []
      for (const pkg of packages) {
        const productId =
          pkg.platform_product_identifier?.trim() ||
          pkg.product?.identifier?.trim() ||
          pkg.product?.product_identifier?.trim()
        if (!productId) {
          continue
        }
        if (pkg.product && extractPriceFromProduct(pkg.product)) {
          productDetailsById.set(productId, pkg.product)
        } else {
          missingProductIds.push(productId)
        }
      }

      if (missingProductIds.length > 0) {
        const params = new URLSearchParams()
        for (const id of new Set(missingProductIds)) {
          params.append('id', id)
        }
        params.set('currency', this.webCurrency)
        const productsUrl = `${this.rcBillingApiBase}/subscribers/${encodeURIComponent(probeUserId)}/products?${params.toString()}`
        const productsRes = await this.fetchImpl(productsUrl, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${this.webApiKey}`,
            Accept: 'application/json',
          },
        })
        if (productsRes.ok) {
          const productsPayload = (await productsRes.json()) as {
            product_details?: RawWebProductDetail[]
          }
          for (const detail of productsPayload.product_details ?? []) {
            const key = detail.identifier?.trim() || detail.product_identifier?.trim()
            if (key) {
              productDetailsById.set(key, detail)
            }
          }
        }
      }

      const offersByInterval = new Map<'month' | 'year', BillingPlanOffer>()
      for (const pkg of packages) {
        const packageId = pkg.identifier?.trim()
        const productId =
          pkg.platform_product_identifier?.trim() ||
          pkg.product?.identifier?.trim() ||
          pkg.product?.product_identifier?.trim()
        if (!packageId || !productId) {
          continue
        }
        const detail = productDetailsById.get(productId) ?? pkg.product
        if (!detail) {
          continue
        }
        const extracted = extractPriceFromProduct(detail)
        if (!extracted) {
          continue
        }
        const interval = inferInterval(
          packageId,
          pkg.package_type,
          extracted.periodDuration,
          this.webPackageMonthly,
          this.webPackageYearly,
        )
        if (!interval || offersByInterval.has(interval)) {
          continue
        }
        const offer: BillingPlanOffer = {
          id: productId,
          packageId,
          interval,
          unitAmount: extracted.unitAmount,
          currency: extracted.currency,
          formattedPrice: extracted.formattedPrice,
          ...(extracted.introUnitAmount !== undefined
            ? { introUnitAmount: extracted.introUnitAmount }
            : {}),
          ...(extracted.introFormattedPrice
            ? { introFormattedPrice: extracted.introFormattedPrice }
            : {}),
          ...(extracted.introPeriodDuration
            ? { introPeriodDuration: extracted.introPeriodDuration }
            : {}),
          ...(extracted.introCycleCount !== undefined
            ? { introCycleCount: extracted.introCycleCount }
            : {}),
          ...(extracted.introDiscountPercent !== undefined
            ? { introDiscountPercent: extracted.introDiscountPercent }
            : {}),
          ...(extracted.trialPeriodDuration
            ? { trialPeriodDuration: extracted.trialPeriodDuration }
            : {}),
        }
        if (interval === 'year') {
          offer.equivalentMonthlyFormatted = formatCurrencyMinorUnit(
            Math.round(extracted.unitAmount / 12),
            extracted.currency,
          )
        }
        offersByInterval.set(interval, offer)
      }

      const offers = [offersByInterval.get('month'), offersByInterval.get('year')].filter(
        (offer): offer is BillingPlanOffer => offer !== undefined,
      )

      if (offers.length === 0) {
        return null
      }
      this.cachedPlans = {
        expiresAt: currentNow + PLANS_CACHE_TTL_MS,
        offers,
      }
      return offers
    } catch {
      return null
    }
  }

  async createWebCheckoutSession(
    input: RevenueCatWebCheckoutInput,
  ): Promise<CheckoutResult | null> {
    if (!this.webPurchaseLinkUrl || !isBillingAccountToken(input.billingAccountToken)) {
      return null
    }

    const interval = input.interval ?? 'yearly'
    let resolvedPackageId = interval === 'yearly' ? this.webPackageYearly : this.webPackageMonthly

    if (!resolvedPackageId) {
      const targetInterval = interval === 'yearly' ? 'year' : 'month'
      const plans =
        this.cachedPlans && this.cachedPlans.expiresAt > this.now()
          ? this.cachedPlans.offers
          : await this.listWebPlans()
      resolvedPackageId = plans?.find((offer) => offer.interval === targetInterval)?.packageId
    }

    if (
      !resolvedPackageId &&
      input.packageId &&
      SAFE_PACKAGE_ID_PATTERN.test(input.packageId.trim())
    ) {
      resolvedPackageId = input.packageId.trim()
    }

    const url = new URL(this.webPurchaseLinkUrl)
    const trimmedPath = url.pathname.replace(/\/+$/, '')
    url.pathname = `${trimmedPath}/${encodeURIComponent(input.billingAccountToken)}`
    if (resolvedPackageId && SAFE_PACKAGE_ID_PATTERN.test(resolvedPackageId)) {
      url.searchParams.set('package_id', resolvedPackageId)
    }

    return {
      sessionId: `rcw_${crypto.randomUUID()}`,
      checkoutUrl: url.toString(),
      provider: 'revenuecat_web',
    }
  }
}

export class StubRevenueCatVerifier implements RevenueCatVerifier {
  readonly entitlementId: string

  constructor(
    private readonly now: () => number,
    private readonly webhookAuth: string = 'rc_test_webhook_secret',
    entitlementId: string = DEFAULT_REVENUECAT_ENTITLEMENT_ID,
    private readonly options?: {
      plans?: BillingPlanOffer[] | null
      webPurchaseLinkUrl?: string
      subscriberStatus?: RevenueCatSubscriberStatus
    },
  ) {
    this.entitlementId = entitlementId
  }

  verifyWebhookAuth(authorizationHeader: string | null): boolean {
    return constantTimeTokenMatch(this.webhookAuth, authorizationHeader)
  }

  parseWebhook(rawBody: string): RevenueCatWebhookEvent | null {
    return parseRevenueCatWebhookPayload(rawBody)
  }

  async verifySubscriber(appUserId: string): Promise<RevenueCatSubscriberStatus> {
    if (!appUserId || !isBillingAccountToken(appUserId)) {
      return { active: false, expiresAt: null, managementUrl: null }
    }
    if (this.options?.subscriberStatus) {
      return this.options.subscriberStatus
    }
    return {
      active: false,
      expiresAt: null,
      managementUrl: null,
    }
  }

  async listWebPlans(): Promise<BillingPlanOffer[] | null> {
    return this.options?.plans ?? null
  }

  async createWebCheckoutSession(
    input: RevenueCatWebCheckoutInput,
  ): Promise<CheckoutResult | null> {
    if (!isBillingAccountToken(input.billingAccountToken)) {
      return null
    }
    const base =
      validateSafeHttpsUrl(
        this.options?.webPurchaseLinkUrl ?? 'https://pay.rev.cat/sandbox/stub_shuriko',
        WEB_PURCHASE_LINK_ALLOWED_HOSTS,
      ) ?? null
    if (!base) {
      return null
    }
    const url = new URL(base)
    url.pathname = `${url.pathname.replace(/\/+$/, '')}/${encodeURIComponent(input.billingAccountToken)}`
    const pkg =
      input.packageId && SAFE_PACKAGE_ID_PATTERN.test(input.packageId)
        ? input.packageId
        : input.interval === 'monthly'
          ? '$rc_monthly'
          : '$rc_annual'
    url.searchParams.set('package_id', pkg)
    return {
      sessionId: `rcw_stub_${input.billingAccountToken}_${input.interval ?? 'yearly'}`,
      checkoutUrl: url.toString(),
      provider: 'revenuecat_web',
    }
  }
}
