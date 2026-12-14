import { t } from 'elysia'
import { z } from 'zod'

export const MAX_BATCH_GRANT_COUNT = 6

export const grantSchema = z
  .object({
    nonce: z.string().min(16).max(200).optional(),
    recover: z.boolean().optional(),
    noFill: z.boolean().optional(),
    tokenVersion: z.union([z.literal(1), z.literal(2)]).optional(),
    tierHint: z.enum(['free_16m', 'free_256m']).optional(),
    count: z.number().int().min(1).max(MAX_BATCH_GRANT_COUNT).optional(),
  })
  .strict()

export const signSchema = z
  .union([
    z
      .object({
        grantId: z.string().min(8).max(200),
        blindedMsg: z.string().min(16).max(4096),
      })
      .strict(),
    z
      .object({
        grantId: z.string().min(8).max(200),
        blindedMsgs: z.array(z.string().min(16).max(4096)).min(1).max(MAX_BATCH_GRANT_COUNT),
      })
      .strict(),
  ])

/**
 * Strict payload for atomic central single-use token redemption.
 * Deliberately rejects any extra fields so exit nodes can never transmit client IPs,
 * user identifiers, destinations, or raw token preimages to the control plane.
 */
export const redeemTokenSchema = z
  .object({
    tokenHash: z.string().regex(/^[a-f0-9]{64}$/),
    exp: z.number().int().positive(),
    tokenVersion: z.union([z.literal(1), z.literal(2)]).optional(),
    /**
     * Random per-admission-attempt nonce (16–64 URL-safe chars, zero user/node PII) enabling a
     * short idempotent retry window when a node drops the HTTP 200 response from the control plane.
     */
    redemptionId: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/).optional(),
  })
  .strict()

export const tokenKeyResponseTypeBox = t.NoValidate(
  t.Object({
    kid: t.String(),
    publicKey: t.String(),
  }),
)

export const grantBodyTypeBox = t.NoValidate(
  t.Optional(
    t.Object({
      nonce: t.Optional(t.String({ minLength: 16, maxLength: 200 })),
      recover: t.Optional(t.Boolean()),
      noFill: t.Optional(t.Boolean()),
      tokenVersion: t.Optional(t.Union([t.Literal(1), t.Literal(2)])),
      tierHint: t.Optional(t.Union([t.Literal('free_16m'), t.Literal('free_256m')])),
      count: t.Optional(t.Integer({ minimum: 1, maximum: MAX_BATCH_GRANT_COUNT })),
    }),
  ),
)

export const grantResponseTypeBox = t.NoValidate(
  t.Object({
    grantId: t.String(),
    info: t.String(),
    publicKey: t.String(),
    kid: t.String(),
    tokenVersion: t.Optional(t.Union([t.Literal(1), t.Literal(2)])),
    count: t.Optional(t.Integer()),
    rewardStartedAt: t.Optional(t.Number()),
    expiresAt: t.Optional(t.Number()),
    tokenBudget: t.Optional(t.Any()),
  }),
)

export const signBodyTypeBox = t.NoValidate(
  t.Object({
    grantId: t.String({ minLength: 8, maxLength: 200 }),
    blindedMsg: t.Optional(t.String({ minLength: 16, maxLength: 4096 })),
    blindedMsgs: t.Optional(
      t.Array(t.String({ minLength: 16, maxLength: 4096 }), {
        minItems: 1,
        maxItems: MAX_BATCH_GRANT_COUNT,
      }),
    ),
  }),
)

export const signResponseTypeBox = t.NoValidate(
  t.Object({
    blindSig: t.Optional(t.String()),
    blindSigs: t.Optional(t.Array(t.String())),
  }),
)

export const redeemTokenBodyTypeBox = t.NoValidate(
  t.Object({
    tokenHash: t.String({ pattern: '^[a-f0-9]{64}$' }),
    exp: t.Integer({ minimum: 1 }),
    tokenVersion: t.Optional(t.Union([t.Literal(1), t.Literal(2)])),
    redemptionId: t.Optional(t.String({ pattern: '^[A-Za-z0-9_-]{16,64}$' })),
  }),
)

export const redeemTokenResponseTypeBox = t.NoValidate(
  t.Object({
    redeemed: t.Boolean(),
    idempotentRetry: t.Optional(t.Boolean()),
    expiresAt: t.Number(),
  }),
)
