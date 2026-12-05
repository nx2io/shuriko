import { t } from 'elysia'
import { z } from 'zod'

export const grantSchema = z
  .object({
    nonce: z.string().min(16).max(200).optional(),
    recover: z.boolean().optional(),
    noFill: z.boolean().optional(),
  })
  .strict()

export const signSchema = z
  .object({
    grantId: z.string().min(8).max(200),
    blindedMsg: z.string().min(16).max(4096),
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
    }),
  ),
)

export const grantResponseTypeBox = t.NoValidate(
  t.Object({
    grantId: t.String(),
    info: t.String(),
    publicKey: t.String(),
    kid: t.String(),
    rewardStartedAt: t.Optional(t.Number()),
    expiresAt: t.Optional(t.Number()),
  }),
)

export const signBodyTypeBox = t.NoValidate(
  t.Object({
    grantId: t.String({ minLength: 8, maxLength: 200 }),
    blindedMsg: t.String({ minLength: 16, maxLength: 4096 }),
  }),
)

export const signResponseTypeBox = t.NoValidate(
  t.Object({
    blindSig: t.String(),
  }),
)
