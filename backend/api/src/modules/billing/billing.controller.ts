import type { ApiDeps } from '../../deps'
import { verifyGoogleOidc } from '../../infra/google'
import { validateSafeHttpsUrl } from '../../infra/revenuecat'
import {
  allowAppCheck,
  DEVICE_ID_HEX_PATTERN,
  hashDeviceQuotaKey,
  isGuestAccount,
  requiresStrictGuestAttestation,
  sessionFrom,
} from '../../shared/access'
import { fail, type Status } from '../../shared/http'
import {
  appStoreNotificationSchema,
  appStorePurchaseSchema,
  devBillingSchema,
  playPurchaseSchema,
  quotaReportSchema,
  stripeCheckoutSchema,
  webCheckoutSchema,
  webCheckoutSessionTokenSchema,
} from './billing.schema'
import {
  applyAppStoreNotification,
  applyAppStorePurchase,
  applyDevBilling,
  applyPlayNotification,
  applyPlayPurchase,
  applyRevenueCatSync,
  applyRevenueCatWebhook,
  applyStripeWebhook,
  completeWebCheckoutSession,
  createStripeCheckout,
  createWebBillingCheckout,
  getAccountQuota,
  getWebCheckoutSession,
  listBillingPlans,
  reportAccountQuota,
} from './billing.service'

export function billingController(deps: ApiDeps) {
  return {
    async plans() {
      return listBillingPlans(deps)
    },

    async status({ request, set }: { request: Request; set: Status }) {
      const session = await sessionFrom(deps, request)
      if (!session) {
        return fail(set, 401, 'unauthorized')
      }
      const account = await deps.entitlements.ensureBillingToken(session.account)
      const current = deps.entitlements.current(account, deps.clock.now())
      const quota = await getAccountQuota(deps, account)
      const fallbackPortal =
        current.plan === 'paid'
          ? validateSafeHttpsUrl(deps.config.revenueCatWebCustomerPortalUrl)
          : null
      return {
        ...current,
        ...(fallbackPortal ? { managementUrl: fallbackPortal } : {}),
        quota,
      }
    },

    async quota({ request, set }: { request: Request; set: Status }) {
      const session = await sessionFrom(deps, request)
      if (!session) {
        return fail(set, 401, 'unauthorized')
      }
      if (
        isGuestAccount(session.account) &&
        requiresStrictGuestAttestation(deps, request) &&
        !(await allowAppCheck(deps, request, set, { strict: true }))
      ) {
        return { error: 'app_check_required' }
      }
      return getAccountQuota(deps, session.account)
    },

    async reportQuota({ body, request, set }: { body: unknown; request: Request; set: Status }) {
      const session = await sessionFrom(deps, request)
      if (!session) {
        return fail(set, 401, 'unauthorized')
      }
      if (
        isGuestAccount(session.account) &&
        requiresStrictGuestAttestation(deps, request) &&
        !(await allowAppCheck(deps, request, set, { strict: true }))
      ) {
        return { error: 'app_check_required' }
      }
      const parsed = quotaReportSchema.safeParse(body)
      if (!parsed.success) {
        return fail(set, 400, 'invalid_request')
      }
      const rawDeviceId = request.headers.get('x-device-id')?.trim()
      const fallbackDeviceKey =
        rawDeviceId && DEVICE_ID_HEX_PATTERN.test(rawDeviceId)
          ? hashDeviceQuotaKey(rawDeviceId, deps.config.deviceQuotaSalt)
          : undefined
      return reportAccountQuota(deps, session.account, parsed.data.deltaBytes, fallbackDeviceKey)
    },

    async stripeCheckout({ body, request, set }: { body: unknown; request: Request; set: Status }) {
      const session = await sessionFrom(deps, request)
      if (!session) {
        return fail(set, 401, 'unauthorized')
      }
      if (!(await allowAppCheck(deps, request, set))) {
        return { error: 'app_check_required' }
      }
      const parsed = stripeCheckoutSchema.safeParse(body ?? {})
      if (!parsed.success) {
        return fail(set, 400, 'invalid_request')
      }
      const result = await createStripeCheckout(deps, session.account, parsed.data)
      if ('error' in result) {
        return fail(set, 502, result.error)
      }
      return result
    },

    async webCheckout({ body, request, set }: { body: unknown; request: Request; set: Status }) {
      const session = await sessionFrom(deps, request)
      if (!session) {
        return fail(set, 401, 'unauthorized')
      }
      if (!(await allowAppCheck(deps, request, set))) {
        return { error: 'app_check_required' }
      }
      const parsed = webCheckoutSchema.safeParse(body ?? {})
      if (!parsed.success) {
        return fail(set, 400, 'invalid_request')
      }
      const result = await createWebBillingCheckout(deps, session.account, parsed.data)
      if ('error' in result) {
        return fail(set, 502, result.error)
      }
      return result
    },

    async webCheckoutSession({
      params,
      set,
    }: {
      params: { token?: string }
      set: Status
    }) {
      const parsed = webCheckoutSessionTokenSchema.safeParse(params?.token)
      if (!parsed.success) {
        return fail(set, 400, 'invalid_request')
      }
      const result = await getWebCheckoutSession(deps, parsed.data)
      if ('error' in result) {
        return fail(
          set,
          result.error === 'checkout_session_not_found' ? 404 : 502,
          result.error,
        )
      }
      return result
    },

    async webCheckoutComplete({
      params,
      set,
    }: {
      params: { token?: string }
      set: Status
    }) {
      const parsed = webCheckoutSessionTokenSchema.safeParse(params?.token)
      if (!parsed.success) {
        return fail(set, 400, 'invalid_request')
      }
      const result = await completeWebCheckoutSession(deps, parsed.data)
      if ('error' in result) {
        if (result.error === 'checkout_session_not_found') {
          return fail(set, 404, result.error)
        }
        return purchaseResult(set, result)
      }
      return result
    },

    async stripeWebhook({ body, request, set }: { body: unknown; request: Request; set: Status }) {
      const rawBody =
        typeof body === 'string'
          ? body
          : body !== undefined
            ? JSON.stringify(body)
            : await request.text()
      const signature = request.headers.get('stripe-signature')
      const result = await applyStripeWebhook(deps, rawBody, signature)
      if ('error' in result) {
        if (result.error === 'account_not_found') {
          return fail(set, 404, result.error)
        }
        if (result.error === 'billing_unavailable') {
          return fail(set, 502, result.error)
        }
        return fail(set, 400, result.error)
      }
      return result
    },

    async play({ body, request, set }: { body: unknown; request: Request; set: Status }) {
      const session = await sessionFrom(deps, request)
      if (!session) {
        return fail(set, 401, 'unauthorized')
      }
      if (!(await allowAppCheck(deps, request, set))) {
        return { error: 'app_check_required' }
      }
      const parsed = playPurchaseSchema.safeParse(body)
      if (!parsed.success) {
        return fail(set, 400, 'invalid_request')
      }
      const account = await deps.entitlements.ensureBillingToken(session.account)
      const result = await applyPlayPurchase(deps, account, parsed.data)
      return purchaseResult(set, result)
    },

    async playRtdn({ body, request, set }: { body: unknown; request: Request; set: Status }) {
      if (deps.config.playMode !== 'live') {
        if (deps.config.appEnv === 'production') {
          return fail(set, 404, 'not_found')
        }
      } else if (!(await authorizeRtdn(deps, request))) {
        return fail(set, 401, 'unauthorized')
      }
      const result = await applyPlayNotification(deps, bodyText(body))
      return notificationResult(set, result)
    },

    async appStore({ body, request, set }: { body: unknown; request: Request; set: Status }) {
      const session = await sessionFrom(deps, request)
      if (!session) {
        return fail(set, 401, 'unauthorized')
      }
      if (!(await allowAppCheck(deps, request, set))) {
        return { error: 'app_check_required' }
      }
      const parsed = appStorePurchaseSchema.safeParse(body)
      if (!parsed.success) {
        return fail(set, 400, 'invalid_request')
      }
      const account = await deps.entitlements.ensureBillingToken(session.account)
      const result = await applyAppStorePurchase(deps, account, parsed.data.signedTransaction)
      return purchaseResult(set, result)
    },

    async appStoreNotification({ body, set }: { body: unknown; set: Status }) {
      if (deps.config.appStoreMode !== 'live' && deps.config.appEnv === 'production') {
        return fail(set, 404, 'not_found')
      }
      const parsed = appStoreNotificationSchema.safeParse(body)
      if (!parsed.success) {
        return fail(set, 400, 'invalid_request')
      }
      const result = await applyAppStoreNotification(deps, JSON.stringify(parsed.data))
      return notificationResult(set, result)
    },

    async revenueCatSync({ request, set }: { request: Request; set: Status }) {
      const session = await sessionFrom(deps, request)
      if (!session) {
        return fail(set, 401, 'unauthorized')
      }
      if (!(await allowAppCheck(deps, request, set))) {
        return { error: 'app_check_required' }
      }
      const account = await deps.entitlements.ensureBillingToken(session.account)
      if (deps.config.revenueCatMode === 'live' && !deps.config.revenueCatSecretKey) {
        const current = deps.entitlements.current(account, deps.clock.now())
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
      const result = await applyRevenueCatSync(deps, account)
      return purchaseResult(set, result)
    },

    async revenueCatWebhook({
      body,
      request,
      set,
    }: {
      body: unknown
      request: Request
      set: Status
    }) {
      if (deps.config.revenueCatMode !== 'live' && deps.config.appEnv === 'production') {
        return fail(set, 404, 'not_found')
      }
      const rawBody =
        typeof body === 'string'
          ? body
          : body !== undefined
            ? JSON.stringify(body)
            : await request.text()
      const authHeader = request.headers.get('authorization')
      const result = await applyRevenueCatWebhook(deps, rawBody, authHeader)
      if ('error' in result) {
        if (result.error === 'invalid_webhook_signature') {
          return fail(set, 401, 'unauthorized')
        }
        if (result.error === 'billing_unavailable') {
          return fail(set, 502, result.error)
        }
        return fail(set, 400, result.error)
      }
      return result
    },

    async dev({ body, request, set }: { body: unknown; request: Request; set: Status }) {
      if (deps.config.appEnv !== 'development') {
        return fail(set, 404, 'not_found')
      }
      const session = await sessionFrom(deps, request)
      if (!session) {
        return fail(set, 401, 'unauthorized')
      }
      const parsed = devBillingSchema.safeParse(body ?? {})
      if (!parsed.success) {
        return fail(set, 400, 'invalid_request')
      }
      return applyDevBilling(deps, session.account.id, parsed.data.days)
    },
  }
}

async function authorizeRtdn(deps: ApiDeps, request: Request): Promise<boolean> {
  if (!deps.config.playRtdnAudience) {
    return false
  }
  return verifyGoogleOidc({
    authorization: request.headers.get('authorization'),
    audience: deps.config.playRtdnAudience,
    nowMs: deps.clock.now(),
  })
}

function purchaseResult(
  set: Status,
  result:
    | { error: 'invalid_purchase' | 'billing_unavailable' }
    | {
        plan: 'free' | 'paid'
        accessExpiresAt: number | null
        managementUrl?: string | null
      },
) {
  if ('error' in result) {
    return fail(set, result.error === 'billing_unavailable' ? 502 : 400, result.error)
  }
  return result
}

function notificationResult(
  set: Status,
  result:
    | { error: string }
    | { received: true; ignored: true }
    | {
        received: true
        plan: 'free' | 'paid'
        accessExpiresAt: number | null
        eventType?: string
      },
) {
  if ('error' in result) {
    if (result.error === 'billing_unavailable') {
      return fail(set, 502, result.error)
    }
    return fail(set, 400, result.error)
  }
  return result
}

function bodyText(body: unknown): string {
  if (typeof body === 'string') {
    return body
  }
  if (body === undefined || body === null) {
    return ''
  }
  return JSON.stringify(body)
}
