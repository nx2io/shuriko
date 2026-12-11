import { t } from 'elysia'
import { z } from 'zod'

import { errorResponseTypeBox } from '../accounts/accounts.schema'

export { errorResponseTypeBox }

export const playPurchaseSchema = z
  .object({
    productId: z.string().min(1).max(128),
    purchaseToken: z.string().min(1).max(4096),
  })
  .strict()

export const stripeCheckoutSchema = z
  .object({
    interval: z.enum(['monthly', 'yearly']).optional(),
    successUrl: z.string().url().max(512).optional(),
    cancelUrl: z.string().url().max(512).optional(),
  })
  .strict()

export const webCheckoutSchema = z
  .object({
    interval: z.enum(['monthly', 'yearly']).optional(),
    packageId: z
      .string()
      .regex(/^[a-zA-Z0-9_$.-]{1,128}$/)
      .optional(),
  })
  .strict()

export const webCheckoutSessionTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{24,128}$/)

export const quotaReportSchema = z
  .object({
    deltaBytes: z
      .number()
      .int()
      .min(0)
      .max(5 * 1024 * 1024 * 1024),
  })
  .strict()

export const devBillingSchema = z
  .object({ days: z.number().int().min(1).max(365).optional() })
  .strict()

export const appStorePurchaseSchema = z
  .object({
    signedTransaction: z.string().min(1).max(65_536),
  })
  .strict()

export const appStoreNotificationSchema = z
  .object({
    signedPayload: z.string().min(1).max(65_536),
  })
  .strict()

export const bearerHeadersTypeBox = t.NoValidate(
  t.Object({
    authorization: t.Optional(t.String({ description: 'Bearer session token (Bearer <token>)' })),
  }),
)

export const bearerAppCheckHeadersTypeBox = t.NoValidate(
  t.Object({
    authorization: t.Optional(t.String({ description: 'Bearer session token (Bearer <token>)' })),
    'x-firebase-appcheck': t.Optional(
      t.String({ description: 'Firebase App Check attestation token' }),
    ),
  }),
)

export const stripeWebhookHeadersTypeBox = t.NoValidate(
  t.Object({
    'stripe-signature': t.Optional(
      t.String({ description: 'Stripe webhook HMAC signature header' }),
    ),
  }),
)

export const revenueCatWebhookHeadersTypeBox = t.NoValidate(
  t.Object({
    authorization: t.Optional(
      t.String({
        description:
          'RevenueCat webhook Authorization header configured in the RevenueCat dashboard',
      }),
    ),
  }),
)

export const rtdnHeadersTypeBox = t.NoValidate(
  t.Object({
    authorization: t.Optional(
      t.String({
        description:
          'Google OIDC Bearer token for Play Real-Time Developer Notifications in live mode',
      }),
    ),
  }),
)

export const quotaSnapshotTypeBox = t.NoValidate(
  t.Object(
    {
      month: t.String({ description: 'UTC calendar month in YYYY-MM format' }),
      usedBytes: t.Number({ description: 'Aggregate transfer bytes used in current UTC month' }),
      limitBytes: t.Nullable(
        t.Number({ description: 'Monthly free-tier byte cap, or null for unlimited Pro' }),
      ),
      remainingBytes: t.Nullable(
        t.Number({ description: 'Remaining bytes in current UTC month, or null for Pro' }),
      ),
      resetsAt: t.Number({ description: 'Unix timestamp in ms when the UTC month resets' }),
      exceeded: t.Boolean({ description: 'True when free-tier monthly quota is exhausted' }),
    },
    { description: 'Monthly data quota snapshot' },
  ),
)

export const quotaReportBodyTypeBox = t.NoValidate(
  t.Object(
    {
      deltaBytes: t.Integer({
        minimum: 0,
        maximum: 5 * 1024 * 1024 * 1024,
        description: 'Aggregate encrypted session bytes transferred since last report',
      }),
    },
    { description: 'Monthly free-tier quota usage delta report' },
  ),
)

export const billingPlansResponseTypeBox = t.NoValidate(
  t.Object(
    {
      available: t.Boolean({
        description: 'True when live subscription pricing was fetched from the billing provider',
      }),
      plans: t.Array(
        t.Object({
          id: t.String({ description: 'Provider price or product identifier' }),
          packageId: t.Optional(
            t.String({ description: 'RevenueCat package identifier (e.g. $rc_annual)' }),
          ),
          interval: t.Union([t.Literal('month'), t.Literal('year')]),
          unitAmount: t.Number({ description: 'Price amount in smallest currency unit' }),
          currency: t.String({ description: 'ISO 4217 currency code' }),
          formattedPrice: t.String({ description: 'Localized formatted price string' }),
          equivalentMonthlyFormatted: t.Optional(
            t.String({ description: 'Monthly equivalent price string for yearly plan' }),
          ),
          introUnitAmount: t.Optional(
            t.Number({ description: 'Introductory offer price in smallest currency unit' }),
          ),
          introFormattedPrice: t.Optional(
            t.String({ description: 'Localized formatted introductory offer price' }),
          ),
          introPeriodDuration: t.Optional(
            t.String({ description: 'ISO-8601 duration of each introductory billing cycle (e.g. P1M, P1Y)' }),
          ),
          introCycleCount: t.Optional(
            t.Number({ description: 'Number of introductory billing cycles' }),
          ),
          introDiscountPercent: t.Optional(
            t.Number({ description: 'Percentage discount of introductory price vs base price' }),
          ),
          trialPeriodDuration: t.Optional(
            t.String({ description: 'ISO-8601 duration of free trial phase (e.g. P7D)' }),
          ),
        }),
      ),
      discountPercent: t.Nullable(
        t.Number({
          description: 'Dynamic yearly discount percentage computed from live prices, or null',
        }),
      ),
      freeMonthlyQuotaBytes: t.Number({
        description: 'Configured monthly free-tier data cap in bytes',
      }),
    },
    { description: 'Dynamic live subscription plan catalog' },
  ),
)

export const billingStatusResponseTypeBox = t.NoValidate(
  t.Object(
    {
      plan: t.Union([t.Literal('free'), t.Literal('paid')], {
        description: 'Current entitlement tier',
      }),
      accessExpiresAt: t.Nullable(
        t.Number({
          description: 'Unix timestamp in milliseconds when paid access expires, or null',
        }),
      ),
      billingAccountToken: t.String({
        format: 'uuid',
        description:
          'Obfuscated UUID token linking store purchases to this account without exposing email',
      }),
      managementUrl: t.Optional(
        t.Nullable(
          t.String({
            format: 'uri',
            description: 'Optional Customer Portal URL for managing an active subscription',
          }),
        ),
      ),
      quota: quotaSnapshotTypeBox,
    },
    { description: 'Current account plan, expiry, and monthly data quota' },
  ),
)

export const entitlementResponseTypeBox = t.NoValidate(
  t.Object(
    {
      plan: t.Union([t.Literal('free'), t.Literal('paid')], {
        description: 'Updated entitlement tier',
      }),
      accessExpiresAt: t.Nullable(
        t.Number({
          description: 'Unix timestamp in milliseconds when paid access expires, or null',
        }),
      ),
      managementUrl: t.Optional(
        t.Nullable(
          t.String({
            format: 'uri',
            description: 'Optional Customer Portal URL returned by RevenueCat',
          }),
        ),
      ),
    },
    { description: 'Plan and expiry' },
  ),
)

export const stripeCheckoutBodyTypeBox = t.NoValidate(
  t.Optional(
    t.Object(
      {
        interval: t.Optional(
          t.Union([t.Literal('monthly'), t.Literal('yearly')], {
            description: 'Subscription billing interval (defaults to monthly)',
          }),
        ),
        successUrl: t.Optional(
          t.String({
            maxLength: 512,
            format: 'uri',
            description: 'Optional redirect URL after completed Stripe Checkout',
          }),
        ),
        cancelUrl: t.Optional(
          t.String({
            maxLength: 512,
            format: 'uri',
            description: 'Optional redirect URL when Stripe Checkout is canceled',
          }),
        ),
      },
      { description: 'Optional Stripe Checkout interval and redirect URLs' },
    ),
  ),
)

export const stripeCheckoutResponseTypeBox = t.NoValidate(
  t.Object(
    {
      sessionId: t.String({ description: 'Stripe Checkout Session ID' }),
      checkoutUrl: t.String({
        format: 'uri',
        description: 'Hosted Stripe Checkout URL to open in browser',
      }),
    },
    { description: 'Stripe Checkout session URL' },
  ),
)

export const webCheckoutBodyTypeBox = t.NoValidate(
  t.Optional(
    t.Object(
      {
        interval: t.Optional(
          t.Union([t.Literal('monthly'), t.Literal('yearly')], {
            description: 'Subscription billing interval (defaults to yearly)',
          }),
        ),
        packageId: t.Optional(
          t.String({
            maxLength: 128,
            description: 'Optional RevenueCat Web Billing package identifier override',
          }),
        ),
      },
      { description: 'RevenueCat Web Billing checkout launch options' },
    ),
  ),
)

export const webCheckoutResponseTypeBox = t.NoValidate(
  t.Object(
    {
      sessionId: t.String({ description: 'Web Billing checkout session identifier' }),
      checkoutUrl: t.String({
        format: 'uri',
        description: 'Hosted RevenueCat Web Purchase Link URL to open in browser',
      }),
      provider: t.Union([t.Literal('revenuecat_web'), t.Literal('stripe')], {
        description: 'Web billing provider handling checkout',
      }),
    },
    { description: 'RevenueCat Web Billing checkout session URL' },
  ),
)

export const webCheckoutSessionParamsTypeBox = t.NoValidate(
  t.Object({
    token: t.String({
      minLength: 24,
      maxLength: 128,
      description: 'Opaque single-session web checkout capability token',
    }),
  }),
)

export const webCheckoutSessionStateTypeBox = t.NoValidate(
  t.Object(
    {
      sessionId: t.String(),
      billingAccountToken: t.String({ format: 'uuid' }),
      interval: t.Union([t.Literal('monthly'), t.Literal('yearly')]),
      packageId: t.Optional(t.String()),
      plan: t.Union([t.Literal('free'), t.Literal('paid')]),
      accessExpiresAt: t.Nullable(t.Number()),
      revenueCatWebApiKey: t.String(),
      offeringId: t.Optional(t.String()),
      entitlementId: t.String(),
      customerPortalUrl: t.Optional(t.Nullable(t.String())),
      managementUrl: t.Optional(t.Nullable(t.String())),
    },
    { description: 'Anonymous web checkout session payload for the landing page paywall' },
  ),
)

export const stripeWebhookBodyTypeBox = t.NoValidate(
  t.String({
    description: 'Raw JSON string payload of the Stripe webhook event',
  }),
)

export const revenueCatWebhookBodyTypeBox = t.NoValidate(
  t.String({
    description: 'Raw JSON string payload of the RevenueCat webhook event',
  }),
)

export const playPurchaseBodyTypeBox = t.NoValidate(
  t.Object(
    {
      productId: t.String({
        minLength: 1,
        maxLength: 128,
        description: 'Google Play subscription product ID',
      }),
      purchaseToken: t.String({
        minLength: 1,
        maxLength: 4096,
        description: 'Google Play purchase token',
      }),
    },
    { description: 'Google Play subscription purchase verification request' },
  ),
)

export const playRtdnBodyTypeBox = t.NoValidate(
  t.Optional(
    t.Object(
      {
        message: t.Optional(
          t.Object({
            data: t.Optional(
              t.String({
                description: 'Base64-encoded Google Play DeveloperNotification JSON payload',
              }),
            ),
          }),
        ),
      },
      { description: 'Google Cloud Pub/Sub push notification envelope for Play RTDN' },
    ),
  ),
)

export const appStorePurchaseBodyTypeBox = t.NoValidate(
  t.Object(
    {
      signedTransaction: t.String({
        minLength: 1,
        maxLength: 65_536,
        description: 'App Store Server API JWS signed transaction string',
      }),
    },
    { description: 'App Store JWS transaction verification request' },
  ),
)

export const appStoreNotificationBodyTypeBox = t.NoValidate(
  t.Object(
    {
      signedPayload: t.String({
        minLength: 1,
        maxLength: 65_536,
        description: 'App Store Server Notifications v2 JWS signedPayload string',
      }),
    },
    { description: 'App Store Server Notifications v2 webhook payload' },
  ),
)

export const devBillingBodyTypeBox = t.NoValidate(
  t.Optional(
    t.Object(
      {
        days: t.Optional(
          t.Integer({
            minimum: 1,
            maximum: 365,
            description: 'Number of paid days to grant (defaults to 30)',
          }),
        ),
      },
      { description: 'Development paid entitlement grant parameters' },
    ),
  ),
)

export const notificationResponseTypeBox = t.NoValidate(
  t.Union(
    [
      t.Object({
        received: t.Literal(true),
        ignored: t.Literal(true),
      }),
      t.Object({
        received: t.Literal(true),
        plan: t.Union([t.Literal('free'), t.Literal('paid')]),
        accessExpiresAt: t.Nullable(t.Number()),
        eventType: t.Optional(t.String()),
      }),
    ],
    { description: 'Billing notification applied or ignored' },
  ),
)
