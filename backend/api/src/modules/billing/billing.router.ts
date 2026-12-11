import { Elysia } from 'elysia'

import type { ApiDeps } from '../../deps'
import { billingController } from './billing.controller'
import {
  appStoreNotificationBodyTypeBox,
  appStorePurchaseBodyTypeBox,
  bearerAppCheckHeadersTypeBox,
  bearerHeadersTypeBox,
  billingPlansResponseTypeBox,
  billingStatusResponseTypeBox,
  devBillingBodyTypeBox,
  entitlementResponseTypeBox,
  errorResponseTypeBox,
  notificationResponseTypeBox,
  playPurchaseBodyTypeBox,
  playRtdnBodyTypeBox,
  quotaReportBodyTypeBox,
  quotaSnapshotTypeBox,
  revenueCatWebhookBodyTypeBox,
  revenueCatWebhookHeadersTypeBox,
  rtdnHeadersTypeBox,
  stripeCheckoutBodyTypeBox,
  stripeCheckoutResponseTypeBox,
  stripeWebhookBodyTypeBox,
  stripeWebhookHeadersTypeBox,
  webCheckoutBodyTypeBox,
  webCheckoutResponseTypeBox,
  webCheckoutSessionParamsTypeBox,
  webCheckoutSessionStateTypeBox,
} from './billing.schema'

export function billingRouter(deps: ApiDeps) {
  const billing = billingController(deps)
  return new Elysia({ normalize: false })
    .get('/v1/billing/plans', () => billing.plans(), {
      detail: {
        tags: ['Billing'],
        operationId: 'billingPlans',
        summary: 'List live subscription plans',
        description:
          'Returns dynamically fetched monthly and yearly subscription offers from the live billing provider without hardcoded fallback prices.',
      },
      response: {
        200: billingPlansResponseTypeBox,
      },
    })
    .get('/v1/billing/status', (context) => billing.status(context), {
      detail: {
        tags: ['Billing'],
        operationId: 'billingStatus',
        summary: 'Get billing status',
        description:
          'Returns the authenticated account plan, access expiration timestamp, obfuscated store billingAccountToken, and monthly free-tier quota.',
        security: [{ bearerAuth: [] }],
      },
      headers: bearerHeadersTypeBox,
      response: {
        200: billingStatusResponseTypeBox,
        401: errorResponseTypeBox('Missing or invalid Bearer session token', ['unauthorized']),
      },
    })
    .get('/v1/quota', (context) => billing.quota(context), {
      detail: {
        tags: ['Billing'],
        operationId: 'quotaStatus',
        summary: 'Get monthly data quota',
        description:
          'Returns the authenticated account monthly free-tier transfer usage, cap, and UTC reset timestamp. Production Android guest requests require Firebase App Check Play Integrity.',
        security: [{ bearerAuth: [], appCheck: [] }],
      },
      headers: bearerAppCheckHeadersTypeBox,
      response: {
        200: quotaSnapshotTypeBox,
        401: errorResponseTypeBox('Missing or invalid Bearer session token or App Check', [
          'unauthorized',
          'app_check_required',
        ]),
      },
    })
    .post('/v1/quota/report', (context) => billing.reportQuota(context), {
      detail: {
        tags: ['Billing'],
        operationId: 'reportQuota',
        summary: 'Report monthly data transfer delta',
        description:
          'Records an aggregate encrypted session byte delta toward the free-tier monthly cap (and persistent device quota ledger for guests) and returns the updated quota snapshot.',
        security: [{ bearerAuth: [], appCheck: [] }],
      },
      headers: bearerAppCheckHeadersTypeBox,
      body: quotaReportBodyTypeBox,
      response: {
        200: quotaSnapshotTypeBox,
        400: errorResponseTypeBox('Invalid deltaBytes payload', ['invalid_request']),
        401: errorResponseTypeBox('Missing or invalid Bearer session token or App Check', [
          'unauthorized',
          'app_check_required',
        ]),
      },
    })
    .post('/v1/billing/stripe/checkout', (context) => billing.stripeCheckout(context), {
      detail: {
        tags: ['Billing'],
        operationId: 'stripeCheckout',
        summary: 'Create Stripe Checkout session',
        description:
          'Creates a Stripe Checkout subscription session bound to the authenticated account.',
        security: [{ bearerAuth: [], appCheck: [] }],
      },
      headers: bearerAppCheckHeadersTypeBox,
      body: stripeCheckoutBodyTypeBox,
      response: {
        200: stripeCheckoutResponseTypeBox,
        400: errorResponseTypeBox('Invalid redirect URLs in request body', ['invalid_request']),
        401: errorResponseTypeBox('Missing session or failed App Check', [
          'unauthorized',
          'app_check_required',
        ]),
        502: errorResponseTypeBox('Stripe Checkout session creation failed', [
          'stripe_checkout_failed',
        ]),
      },
    })
    .post('/v1/billing/web/checkout', (context) => billing.webCheckout(context), {
      detail: {
        tags: ['Billing'],
        operationId: 'webBillingCheckout',
        summary: 'Create RevenueCat Web Billing checkout link',
        description:
          'Returns a hosted RevenueCat Web Purchase Link bound to the authenticated account opaque billingAccountToken and selected billing interval.',
        security: [{ bearerAuth: [], appCheck: [] }],
      },
      headers: bearerAppCheckHeadersTypeBox,
      body: webCheckoutBodyTypeBox,
      response: {
        200: webCheckoutResponseTypeBox,
        400: errorResponseTypeBox('Invalid web checkout parameters', ['invalid_request']),
        401: errorResponseTypeBox('Missing session or failed App Check', [
          'unauthorized',
          'app_check_required',
        ]),
        502: errorResponseTypeBox('RevenueCat Web Billing checkout unavailable', [
          'web_checkout_unavailable',
        ]),
      },
    })
    .get('/v1/billing/web/session/:token', (context) => billing.webCheckoutSession(context), {
      detail: {
        tags: ['Billing'],
        operationId: 'webBillingCheckoutSession',
        summary: 'Get landing-page web checkout session details',
        description:
          'Resolves an opaque short-lived web checkout capability token issued for the desktop client into non-PII billing context for the landing page paywall.',
      },
      params: webCheckoutSessionParamsTypeBox,
      response: {
        200: webCheckoutSessionStateTypeBox,
        400: errorResponseTypeBox('Invalid checkout token format', ['invalid_request']),
        404: errorResponseTypeBox('Checkout session expired or not found', [
          'checkout_session_not_found',
        ]),
        502: errorResponseTypeBox('Web billing configuration unavailable', [
          'web_checkout_unavailable',
        ]),
      },
    })
    .post(
      '/v1/billing/web/session/:token/complete',
      (context) => billing.webCheckoutComplete(context),
      {
        detail: {
          tags: ['Billing'],
          operationId: 'webBillingCheckoutComplete',
          summary: 'Verify and activate completed landing-page web checkout',
          description:
            'Reconciles the web checkout capability token directly against RevenueCat REST API and immediately activates Pro entitlement on the linked account.',
        },
        params: webCheckoutSessionParamsTypeBox,
        response: {
          200: entitlementResponseTypeBox,
          400: errorResponseTypeBox('Invalid checkout token or unverified purchase', [
            'invalid_request',
            'invalid_purchase',
          ]),
          404: errorResponseTypeBox('Checkout session expired or not found', [
            'checkout_session_not_found',
          ]),
          502: errorResponseTypeBox('RevenueCat API unavailable', ['billing_unavailable']),
        },
      },
    )
    .post('/v1/billing/stripe/webhook', (context) => billing.stripeWebhook(context), {
      parse: 'text',
      detail: {
        tags: ['Billing'],
        operationId: 'stripeWebhook',
        summary: 'Stripe webhook callback',
        description:
          'Verifies the Stripe HMAC signature header and updates account entitlement state.',
      },
      headers: stripeWebhookHeadersTypeBox,
      body: stripeWebhookBodyTypeBox,
      response: {
        200: notificationResponseTypeBox,
        400: errorResponseTypeBox('Invalid Stripe webhook signature or payload', [
          'invalid_webhook_signature',
        ]),
        404: errorResponseTypeBox('Referenced account was not found', ['account_not_found']),
        502: errorResponseTypeBox('Upstream billing verification unavailable', [
          'billing_unavailable',
        ]),
      },
    })
    .post('/v1/billing/play', (context) => billing.play(context), {
      detail: {
        tags: ['Billing'],
        operationId: 'verifyPlay',
        summary: 'Verify Google Play purchase',
        description:
          'Verifies a Google Play subscription purchase token and updates account entitlement.',
        security: [{ bearerAuth: [], appCheck: [] }],
      },
      headers: bearerAppCheckHeadersTypeBox,
      body: playPurchaseBodyTypeBox,
      response: {
        200: entitlementResponseTypeBox,
        400: errorResponseTypeBox('Invalid request payload or rejected Play purchase', [
          'invalid_request',
          'invalid_purchase',
        ]),
        401: errorResponseTypeBox('Missing session or failed App Check', [
          'unauthorized',
          'app_check_required',
        ]),
        502: errorResponseTypeBox('Google Play verification API unavailable', [
          'billing_unavailable',
        ]),
      },
    })
    .post('/v1/billing/play/rtdn', (context) => billing.playRtdn(context), {
      detail: {
        tags: ['Billing'],
        operationId: 'playRtdn',
        summary: 'Google Play RTDN webhook',
        description:
          'Processes Google Play Real-Time Developer Notifications pushed via Cloud Pub/Sub.',
        security: [{ googleOidc: [] }],
      },
      headers: rtdnHeadersTypeBox,
      body: playRtdnBodyTypeBox,
      response: {
        200: notificationResponseTypeBox,
        400: errorResponseTypeBox('Invalid Play notification payload', ['invalid_notification']),
        401: errorResponseTypeBox('Invalid or missing Google OIDC authorization token', [
          'unauthorized',
        ]),
        404: errorResponseTypeBox('Endpoint disabled when Play billing is stubbed in prod', [
          'not_found',
        ]),
        502: errorResponseTypeBox('Google Play verification API unavailable', [
          'billing_unavailable',
        ]),
      },
    })
    .post('/v1/billing/app-store', (context) => billing.appStore(context), {
      detail: {
        tags: ['Billing'],
        operationId: 'verifyAppStore',
        summary: 'Verify App Store transaction',
        description:
          'Verifies an Apple App Store JWS signed transaction and updates account entitlement.',
        security: [{ bearerAuth: [], appCheck: [] }],
      },
      headers: bearerAppCheckHeadersTypeBox,
      body: appStorePurchaseBodyTypeBox,
      response: {
        200: entitlementResponseTypeBox,
        400: errorResponseTypeBox('Invalid request payload or rejected App Store transaction', [
          'invalid_request',
          'invalid_purchase',
        ]),
        401: errorResponseTypeBox('Missing session or failed App Check', [
          'unauthorized',
          'app_check_required',
        ]),
        502: errorResponseTypeBox('App Store Server API unavailable', ['billing_unavailable']),
      },
    })
    .post(
      '/v1/billing/app-store/notifications',
      (context) => billing.appStoreNotification(context),
      {
        detail: {
          tags: ['Billing'],
          operationId: 'appStoreNotification',
          summary: 'App Store Server Notifications webhook',
          description: 'Verifies and applies Apple App Store Server Notifications v2 JWS payloads.',
        },
        body: appStoreNotificationBodyTypeBox,
        response: {
          200: notificationResponseTypeBox,
          400: errorResponseTypeBox('Invalid JWS notification payload', [
            'invalid_request',
            'invalid_notification',
          ]),
          404: errorResponseTypeBox(
            'Endpoint disabled when App Store billing is stubbed in production',
            ['not_found'],
          ),
          502: errorResponseTypeBox('App Store Server API unavailable', ['billing_unavailable']),
        },
      },
    )
    .post('/v1/billing/revenuecat/sync', (context) => billing.revenueCatSync(context), {
      detail: {
        tags: ['Billing'],
        operationId: 'syncRevenueCat',
        summary: 'Sync RevenueCat entitlement status',
        description:
          'Verifies the authenticated account billingAccountToken against RevenueCat REST API v1 and updates account Pro entitlement immediately.',
        security: [{ bearerAuth: [], appCheck: [] }],
      },
      headers: bearerAppCheckHeadersTypeBox,
      response: {
        200: entitlementResponseTypeBox,
        400: errorResponseTypeBox('Invalid sync request', ['invalid_purchase']),
        401: errorResponseTypeBox('Missing session or failed App Check', [
          'unauthorized',
          'app_check_required',
        ]),
        502: errorResponseTypeBox('RevenueCat API unavailable', ['billing_unavailable']),
      },
    })
    .post('/v1/billing/revenuecat/webhook', (context) => billing.revenueCatWebhook(context), {
      parse: 'text',
      detail: {
        tags: ['Billing'],
        operationId: 'revenueCatWebhook',
        summary: 'RevenueCat webhook callback',
        description:
          'Verifies the RevenueCat Authorization header and updates account entitlement state for shuriko_pro subscription lifecycle events.',
      },
      headers: revenueCatWebhookHeadersTypeBox,
      body: revenueCatWebhookBodyTypeBox,
      response: {
        200: notificationResponseTypeBox,
        400: errorResponseTypeBox('Invalid RevenueCat webhook payload', ['invalid_notification']),
        401: errorResponseTypeBox('Invalid or missing RevenueCat webhook Authorization header', [
          'unauthorized',
        ]),
        404: errorResponseTypeBox(
          'Endpoint disabled when RevenueCat billing is stubbed in production',
          ['not_found'],
        ),
        502: errorResponseTypeBox('Upstream billing verification unavailable', [
          'billing_unavailable',
        ]),
      },
    })
    .post('/v1/billing/dev', (context) => billing.dev(context), {
      detail: {
        tags: ['Billing'],
        operationId: 'devBilling',
        summary: 'Grant development paid window',
        description:
          'Development-only endpoint that grants a paid entitlement window to the authenticated account.',
        security: [{ bearerAuth: [] }],
      },
      headers: bearerHeadersTypeBox,
      body: devBillingBodyTypeBox,
      response: {
        200: entitlementResponseTypeBox,
        400: errorResponseTypeBox('Invalid days parameter', ['invalid_request']),
        401: errorResponseTypeBox('Missing or invalid Bearer session token', ['unauthorized']),
        404: errorResponseTypeBox('Disabled outside development environment', ['not_found']),
      },
    })
}
