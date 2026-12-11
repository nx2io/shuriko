import { randomBytes } from 'node:crypto'

import type { ApiDeps } from '../../deps'
import { validateSafeHttpsUrl } from '../../infra/revenuecat'
import type { Account } from '../../infra/store'
import { isGuestAccount } from '../../shared/access'
import { BillingUnavailable } from '../../shared/billing'
import {
  buildQuotaSnapshotFromUsed,
  effectiveQuotaUsedBytes,
  type QuotaSnapshot,
  resolveEffectiveQuotaSnapshot,
  utcMonthKey,
} from '../../shared/quota'
import type {
  BillingInterval,
  BillingPlanOffer,
  BillingProvider,
  ClientProof,
  EntitlementDecision,
} from './billing.provider'

export async function createStripeCheckout(
  deps: ApiDeps,
  account: Account,
  input: { interval?: BillingInterval; successUrl?: string; cancelUrl?: string },
) {
  const session = await deps.billing.stripe.startCheckout?.({
    accountId: account.id,
    interval: input.interval,
    successUrl: input.successUrl,
    cancelUrl: input.cancelUrl,
  })
  if (!session) {
    return { error: 'stripe_checkout_failed' as const }
  }
  return session
}

const WEB_CHECKOUT_SESSION_PREFIX = 'web:checkout:'
const WEB_CHECKOUT_SESSION_TTL_SECONDS = 15 * 60
const DEFAULT_LANDING_WEB_BASE_URL = 'https://shuriko.kyrazo.com'

export type StoredWebCheckoutSession = {
  sessionId: string
  accountId: string
  billingAccountToken: string
  interval: BillingInterval
  packageId?: string
  createdAt: number
}

export async function createWebBillingCheckout(
  deps: ApiDeps,
  account: Account,
  input: { interval?: BillingInterval; packageId?: string },
) {
  const ensured = await deps.entitlements.ensureBillingToken(account)
  const interval: BillingInterval = input.interval ?? 'yearly'

  if (deps.config.revenueCatWebApiKey) {
    const webBase =
      deps.config.publicWebBaseUrl ??
      (deps.config.revenueCatWebPurchaseLinkUrl ? undefined : DEFAULT_LANDING_WEB_BASE_URL)
    if (webBase) {
      const checkoutToken = randomBytes(32).toString('base64url')
      const sessionId = `rcw_${crypto.randomUUID()}`
      const record: StoredWebCheckoutSession = {
        sessionId,
        accountId: ensured.id,
        billingAccountToken: ensured.billingAccountToken,
        interval,
        ...(input.packageId ? { packageId: input.packageId } : {}),
        createdAt: deps.clock.now(),
      }
      await deps.kv.set(
        `${WEB_CHECKOUT_SESSION_PREFIX}${checkoutToken}`,
        JSON.stringify(record),
        WEB_CHECKOUT_SESSION_TTL_SECONDS,
      )
      const url = new URL('/checkout', webBase)
      url.searchParams.set('session', checkoutToken)
      url.searchParams.set('interval', interval)
      if (input.packageId) {
        url.searchParams.set('package_id', input.packageId)
      }
      return {
        sessionId,
        checkoutUrl: url.toString(),
        provider: 'revenuecat_web' as const,
      }
    }
  }

  const session = await deps.billing.revenuecat.startCheckout?.({
    accountId: ensured.id,
    billingAccountToken: ensured.billingAccountToken,
    interval,
    packageId: input.packageId,
  })
  if (!session) {
    return { error: 'web_checkout_unavailable' as const }
  }
  return {
    sessionId: session.sessionId,
    checkoutUrl: session.checkoutUrl,
    provider: session.provider ?? ('revenuecat_web' as const),
  }
}

export async function getWebCheckoutSession(deps: ApiDeps, checkoutToken: string) {
  const raw = await deps.kv.get(`${WEB_CHECKOUT_SESSION_PREFIX}${checkoutToken}`)
  if (!raw) {
    return { error: 'checkout_session_not_found' as const }
  }
  let stored: StoredWebCheckoutSession
  try {
    stored = JSON.parse(raw) as StoredWebCheckoutSession
  } catch {
    return { error: 'checkout_session_not_found' as const }
  }
  const account = await deps.accounts.findById(stored.accountId)
  if (!account) {
    return { error: 'checkout_session_not_found' as const }
  }
  const ensured = await deps.entitlements.ensureBillingToken(account)
  const current = deps.entitlements.current(ensured, deps.clock.now())
  const webApiKey = deps.config.revenueCatWebApiKey
  if (!webApiKey) {
    return { error: 'web_checkout_unavailable' as const }
  }
  const portalUrl = validateSafeHttpsUrl(deps.config.revenueCatWebCustomerPortalUrl)
  return {
    sessionId: stored.sessionId,
    billingAccountToken: ensured.billingAccountToken,
    interval: stored.interval,
    ...(stored.packageId ? { packageId: stored.packageId } : {}),
    plan: current.plan,
    accessExpiresAt: current.accessExpiresAt,
    revenueCatWebApiKey: webApiKey,
    ...(deps.config.revenueCatWebOfferingId
      ? { offeringId: deps.config.revenueCatWebOfferingId }
      : {}),
    entitlementId: deps.config.revenueCatEntitlementId,
    ...(portalUrl ? { customerPortalUrl: portalUrl } : {}),
    ...(current.plan === 'paid' && portalUrl ? { managementUrl: portalUrl } : {}),
  }
}

export async function completeWebCheckoutSession(deps: ApiDeps, checkoutToken: string) {
  const raw = await deps.kv.get(`${WEB_CHECKOUT_SESSION_PREFIX}${checkoutToken}`)
  if (!raw) {
    return { error: 'checkout_session_not_found' as const }
  }
  let stored: StoredWebCheckoutSession
  try {
    stored = JSON.parse(raw) as StoredWebCheckoutSession
  } catch {
    return { error: 'checkout_session_not_found' as const }
  }
  const account = await deps.accounts.findById(stored.accountId)
  if (!account) {
    return { error: 'checkout_session_not_found' as const }
  }
  const ensured = await deps.entitlements.ensureBillingToken(account)
  if (deps.config.revenueCatMode === 'live' && !deps.config.revenueCatSecretKey) {
    const current = deps.entitlements.current(ensured, deps.clock.now())
    const fallbackPortal =
      current.plan === 'paid'
        ? validateSafeHttpsUrl(deps.config.revenueCatWebCustomerPortalUrl)
        : null
    return {
      plan: current.plan,
      accessExpiresAt: current.accessExpiresAt,
      ...(fallbackPortal ? { managementUrl: fallbackPortal } : {}),
    }
  }
  return applyRevenueCatSync(deps, ensured)
}

export async function listBillingPlans(deps: ApiDeps): Promise<{
  available: boolean
  plans: BillingPlanOffer[]
  discountPercent: number | null
  freeMonthlyQuotaBytes: number
}> {
  const limits = await deps.limits.get()
  const rcPlans = (await deps.billing.revenuecat.listPlans?.()) ?? null
  const rawPlans =
    rcPlans && rcPlans.length > 0 ? rcPlans : ((await deps.billing.stripe.listPlans?.()) ?? null)
  if (!rawPlans || rawPlans.length === 0) {
    return {
      available: false,
      plans: [],
      discountPercent: null,
      freeMonthlyQuotaBytes: limits.freeMonthlyQuotaBytes,
    }
  }
  const monthly = rawPlans.find((plan) => plan.interval === 'month')
  const yearly = rawPlans.find((plan) => plan.interval === 'year')
  let discountPercent: number | null = null
  if (monthly && yearly && monthly.currency === yearly.currency && monthly.unitAmount > 0) {
    const annualized = monthly.unitAmount * 12
    if (annualized > yearly.unitAmount) {
      discountPercent = Math.round(((annualized - yearly.unitAmount) / annualized) * 100)
    }
  }
  return {
    available: true,
    plans: rawPlans,
    discountPercent,
    freeMonthlyQuotaBytes: limits.freeMonthlyQuotaBytes,
  }
}

export async function getAccountQuota(deps: ApiDeps, account: Account): Promise<QuotaSnapshot> {
  return resolveEffectiveQuotaSnapshot(deps, account)
}

export async function reportAccountQuota(
  deps: ApiDeps,
  account: Account,
  deltaBytes: number,
  fallbackGuestDeviceKey?: string,
): Promise<QuotaSnapshot> {
  const now = deps.clock.now()
  const limits = await deps.limits.get()
  const currentStatus = deps.entitlements.current(account, now)
  if (currentStatus.plan === 'paid') {
    return buildQuotaSnapshotFromUsed(
      account,
      effectiveQuotaUsedBytes(account, now),
      limits.freeMonthlyQuotaBytes,
      now,
    )
  }
  const currentMonth = utcMonthKey(now)
  const safeDelta = Math.max(0, Math.floor(deltaBytes))

  let effectiveAccount = account
  const normalizedFallbackKey = fallbackGuestDeviceKey?.trim().toLowerCase()
  if (
    isGuestAccount(effectiveAccount) &&
    (!effectiveAccount.guestDeviceKey || effectiveAccount.guestDeviceKey.length === 0) &&
    normalizedFallbackKey &&
    normalizedFallbackKey.length > 0
  ) {
    await deps.accounts.update(effectiveAccount.id, {
      guestDeviceKey: normalizedFallbackKey,
    })
    effectiveAccount = {
      ...effectiveAccount,
      guestDeviceKey: normalizedFallbackKey,
    }
  }

  let updatedAccount: Account
  if (deps.accounts.incrementFreeQuota) {
    updatedAccount = (await deps.accounts.incrementFreeQuota(
      effectiveAccount.id,
      currentMonth,
      safeDelta,
    )) ?? {
      ...effectiveAccount,
      freeQuotaMonth: currentMonth,
      freeQuotaUsedBytes: effectiveQuotaUsedBytes(effectiveAccount, now) + safeDelta,
    }
  } else {
    const updatedUsed = effectiveQuotaUsedBytes(effectiveAccount, now) + safeDelta
    await deps.accounts.update(effectiveAccount.id, {
      freeQuotaMonth: currentMonth,
      freeQuotaUsedBytes: updatedUsed,
    })
    updatedAccount = {
      ...effectiveAccount,
      freeQuotaMonth: currentMonth,
      freeQuotaUsedBytes: updatedUsed,
    }
  }

  const effectiveDeviceKey =
    updatedAccount.guestDeviceKey && updatedAccount.guestDeviceKey.length > 0
      ? updatedAccount.guestDeviceKey
      : effectiveAccount.guestDeviceKey

  let effectiveUsed = effectiveQuotaUsedBytes(updatedAccount, now)
  if (
    isGuestAccount(updatedAccount) &&
    effectiveDeviceKey &&
    effectiveDeviceKey.length > 0 &&
    deps.accounts.incrementDeviceQuota
  ) {
    const deviceRecord = await deps.accounts.incrementDeviceQuota(
      effectiveDeviceKey,
      currentMonth,
      safeDelta,
      now,
    )
    effectiveUsed = Math.max(effectiveUsed, deviceRecord.usedBytes)
    if (deviceRecord.usedBytes < effectiveUsed && deps.accounts.setDeviceQuotaAtLeast) {
      await deps.accounts.setDeviceQuotaAtLeast(
        effectiveDeviceKey,
        currentMonth,
        effectiveUsed,
        now,
      )
    }
    if (effectiveQuotaUsedBytes(updatedAccount, now) < effectiveUsed) {
      if (deps.accounts.setFreeQuotaAtLeast) {
        const syncedAccount = await deps.accounts.setFreeQuotaAtLeast(
          updatedAccount.id,
          currentMonth,
          effectiveUsed,
        )
        if (syncedAccount) {
          updatedAccount = syncedAccount
          effectiveUsed = Math.max(effectiveUsed, effectiveQuotaUsedBytes(updatedAccount, now))
        }
      } else {
        await deps.accounts.update(updatedAccount.id, {
          freeQuotaMonth: currentMonth,
          freeQuotaUsedBytes: effectiveUsed,
        })
        updatedAccount = {
          ...updatedAccount,
          freeQuotaMonth: currentMonth,
          freeQuotaUsedBytes: effectiveUsed,
        }
      }
    }
  }

  return buildQuotaSnapshotFromUsed(
    updatedAccount,
    effectiveUsed,
    limits.freeMonthlyQuotaBytes,
    now,
  )
}

export async function applyStripeWebhook(
  deps: ApiDeps,
  rawBody: string,
  signatureHeader: string | null,
) {
  return applyNotification(
    deps,
    deps.billing.stripe,
    rawBody,
    signatureHeader,
    'invalid_webhook_signature',
  )
}

export async function applyPlayPurchase(
  deps: ApiDeps,
  account: Account,
  input: { productId: string; purchaseToken: string },
) {
  return applyClient(deps, deps.billing.play, {
    kind: 'play',
    accountId: account.id,
    billingAccountToken: account.billingAccountToken,
    packageName: deps.config.packageName,
    productId: input.productId,
    purchaseToken: input.purchaseToken,
  })
}

export function applyPlayNotification(deps: ApiDeps, rawBody: string) {
  return applyNotification(deps, deps.billing.play, rawBody, null, 'invalid_notification')
}

export async function applyAppStorePurchase(
  deps: ApiDeps,
  account: Account,
  signedTransaction: string,
) {
  return applyClient(deps, deps.billing.appStore, {
    kind: 'app_store',
    accountId: account.id,
    billingAccountToken: account.billingAccountToken,
    signedTransaction,
  })
}

export function applyAppStoreNotification(deps: ApiDeps, rawBody: string) {
  return applyNotification(deps, deps.billing.appStore, rawBody, null, 'invalid_notification')
}

export async function applyRevenueCatSync(deps: ApiDeps, account: Account) {
  return applyClient(deps, deps.billing.revenuecat, {
    kind: 'revenuecat',
    accountId: account.id,
    billingAccountToken: account.billingAccountToken,
  })
}

export async function applyRevenueCatWebhook(
  deps: ApiDeps,
  rawBody: string,
  authorizationHeader: string | null,
) {
  return applyNotification(
    deps,
    deps.billing.revenuecat,
    rawBody,
    authorizationHeader,
    'invalid_webhook_signature',
  )
}

export async function applyDevBilling(deps: ApiDeps, accountId: string, days: number | undefined) {
  const accessExpiresAt = deps.clock.now() + (days ?? 30) * 86_400_000
  return deps.entitlements.grantDev(accountId, accessExpiresAt)
}

async function applyClient(deps: ApiDeps, provider: BillingProvider, proof: ClientProof) {
  let decision: EntitlementDecision | null
  try {
    decision = await provider.verifyClient(proof)
  } catch (error) {
    if (error instanceof BillingUnavailable) {
      return { error: 'billing_unavailable' as const }
    }
    throw error
  }
  if (!decision) {
    return { error: 'invalid_purchase' as const }
  }
  const applied = await deps.entitlements.apply(proof.accountId, decision)
  if (!applied) {
    return { error: 'invalid_purchase' as const }
  }
  return {
    ...applied,
    ...(decision.managementUrl ? { managementUrl: decision.managementUrl } : {}),
  }
}

async function applyNotification(
  deps: ApiDeps,
  provider: BillingProvider,
  rawBody: string,
  signature: string | null,
  invalid: 'invalid_webhook_signature' | 'invalid_notification',
) {
  let decision: Awaited<ReturnType<BillingProvider['verifyNotification']>>
  try {
    decision = await provider.verifyNotification({ rawBody, signature })
  } catch (error) {
    if (error instanceof BillingUnavailable) {
      return { error: 'billing_unavailable' as const }
    }
    throw error
  }
  if (!decision) {
    return { error: invalid }
  }
  if ('ignored' in decision) {
    return { received: true as const, ignored: true as const }
  }
  const account = await accountFor(deps, decision)
  if (!account) {
    if (provider.id === 'stripe') {
      return { error: 'account_not_found' as const }
    }
    return { received: true as const, ignored: true as const }
  }
  const applied = await deps.entitlements.apply(account.id, decision)
  if (!applied) {
    if (provider.id === 'stripe') {
      return { error: 'account_not_found' as const }
    }
    return { received: true as const, ignored: true as const }
  }
  return {
    received: true as const,
    plan: applied.plan,
    accessExpiresAt: applied.accessExpiresAt,
    ...(decision.eventType ? { eventType: decision.eventType } : {}),
  }
}

async function accountFor(deps: ApiDeps, decision: EntitlementDecision) {
  if (decision.accountId) {
    return deps.accounts.findById(decision.accountId)
  }
  if (decision.billingAccountToken) {
    return deps.entitlements.findByBillingToken(decision.billingAccountToken)
  }
  return null
}
