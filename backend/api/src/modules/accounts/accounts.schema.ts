import { t } from 'elysia'
import { z } from 'zod'

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const credentialsSchema = z
  .object({
    email: z.string().trim().min(3).max(320),
    password: z.string().min(10).max(200),
  })
  .strict()

export const passwordSchema = z.object({ password: z.string().min(10).max(200) }).strict()

export const googleIdTokenSchema = z
  .object({
    idToken: z.string().trim().min(20).max(8192),
  })
  .strict()

export const guestAccountSchema = z
  .object({
    deviceId: z
      .string()
      .trim()
      .regex(/^[a-f0-9]{32,128}$/i)
      .optional(),
  })
  .strict()

export const deleteAccountSchema = z
  .object({
    password: z.string().min(10).max(200).optional(),
    googleIdToken: z.string().trim().min(20).max(8192).optional(),
  })
  .strict()

export const deletionRequestSchema = z
  .object({
    email: z.string().trim().min(3).max(320),
    password: z.string().min(10).max(200).optional(),
    scope: z.enum(['account', 'waitlist', 'both']).optional(),
    reason: z.string().trim().max(500).optional(),
  })
  .strict()

export const publicAccountTypeBox = t.Object(
  {
    id: t.String({ description: 'Account unique identifier' }),
    email: t.Optional(t.String({ description: 'Normalized account email (empty for guests)' })),
    plan: t.Union([t.Literal('free'), t.Literal('paid')], {
      description: 'Current account subscription tier',
    }),
    accessExpiresAt: t.Nullable(
      t.Number({
        description: 'Unix timestamp in milliseconds when current VPN access expires, or null',
      }),
    ),
    isGuest: t.Optional(
      t.Boolean({
        description: 'True when the account is an anonymous guest session without email/password',
      }),
    ),
    hasPassword: t.Optional(
      t.Boolean({
        description: 'True when the account can authenticate and confirm deletion via password',
      }),
    ),
    googleLinked: t.Optional(
      t.Boolean({
        description: 'True when a verified Google identity is linked to this account',
      }),
    ),
  },
  { description: 'Public account profile and entitlement state' },
)

export const credentialsBodyTypeBox = t.NoValidate(
  t.Object(
    {
      email: t.String({
        minLength: 3,
        maxLength: 320,
        format: 'email',
        description: 'Account email address',
      }),
      password: t.String({
        minLength: 10,
        maxLength: 200,
        description: 'Account password (10 to 200 characters)',
      }),
    },
    { description: 'Account email and password credentials' },
  ),
)

export const googleIdTokenBodyTypeBox = t.NoValidate(
  t.Object(
    {
      idToken: t.String({
        minLength: 20,
        maxLength: 8192,
        description: 'Google OIDC ID token minted by Android Credential Manager',
      }),
    },
    { description: 'Google Sign-In ID token payload' },
  ),
)

export const passwordBodyTypeBox = t.NoValidate(
  t.Optional(
    t.Object(
      {
        password: t.Optional(
          t.String({
            minLength: 10,
            maxLength: 200,
            description: 'Current account password to confirm deletion (for password accounts)',
          }),
        ),
        googleIdToken: t.Optional(
          t.String({
            minLength: 20,
            maxLength: 8192,
            description: 'Fresh Google ID token to confirm deletion (for Google-linked accounts)',
          }),
        ),
      },
      { description: 'Account deletion confirmation payload' },
    ),
  ),
)

export const guestAccountBodyTypeBox = t.NoValidate(
  t.Optional(
    t.Object(
      {
        deviceId: t.Optional(
          t.String({
            minLength: 32,
            maxLength: 128,
            description:
              'Client-hashed deterministic device identifier (SHA-256 hex digest) used for server-side monthly guest quota continuity',
          }),
        ),
      },
      { description: 'Optional guest device binding payload' },
    ),
  ),
)

export const signupHeadersTypeBox = t.NoValidate(
  t.Object({
    authorization: t.Optional(
      t.String({
        description: 'Optional Bearer guest session token to upgrade in-place (Bearer <token>)',
      }),
    ),
    'x-firebase-appcheck': t.Optional(
      t.String({ description: 'Firebase App Check attestation token' }),
    ),
    'x-client-platform': t.Optional(
      t.String({ description: 'Client platform identifier (e.g., android, desktop, ios)' }),
    ),
    'x-device-id': t.Optional(
      t.String({ description: 'Client-hashed device identifier for guest quota continuity' }),
    ),
    'x-forwarded-for': t.Optional(
      t.String({ description: 'Client IP address forwarded by proxy for rate limiting' }),
    ),
  }),
)

export const upgradeAccountHeadersTypeBox = t.NoValidate(
  t.Object({
    authorization: t.Optional(
      t.String({ description: 'Bearer guest session token (Bearer <token>)' }),
    ),
    'x-firebase-appcheck': t.Optional(
      t.String({ description: 'Firebase App Check attestation token' }),
    ),
    'x-forwarded-for': t.Optional(
      t.String({ description: 'Client IP address forwarded by proxy for rate limiting' }),
    ),
  }),
)

export const deleteAccountHeadersTypeBox = t.NoValidate(
  t.Object({
    authorization: t.Optional(t.String({ description: 'Bearer session token (Bearer <token>)' })),
    'x-firebase-appcheck': t.Optional(
      t.String({ description: 'Firebase App Check attestation token' }),
    ),
  }),
)

export const accountCreatedResponseTypeBox = t.NoValidate(
  t.Object(
    {
      token: t.String({ description: 'Newly issued Bearer session token' }),
      account: publicAccountTypeBox,
    },
    { description: 'Account created' },
  ),
)

export const accountDeletedResponseTypeBox = t.NoValidate(
  t.Object(
    {
      ok: t.Boolean({ description: 'True when the account and sessions are deleted' }),
    },
    { description: 'Account deleted' },
  ),
)

export const deletionRequestBodyTypeBox = t.NoValidate(
  t.Object(
    {
      email: t.String({
        minLength: 3,
        maxLength: 320,
        format: 'email',
        description: 'Account email address requesting deletion',
      }),
      password: t.Optional(
        t.String({
          minLength: 10,
          maxLength: 200,
          description:
            'Optional account password for immediate self-service account erasure from the web',
        }),
      ),
      scope: t.Optional(
        t.Union([t.Literal('account'), t.Literal('waitlist'), t.Literal('both')], {
          description: 'Target data scope to erase',
        }),
      ),
      reason: t.Optional(
        t.String({
          maxLength: 500,
          description: 'Optional verification note or reason',
        }),
      ),
    },
    { description: 'Web account deletion request payload' },
  ),
)

export const deletionRequestResponseTypeBox = t.NoValidate(
  t.Object(
    {
      ok: t.Boolean({ description: 'True when the deletion request succeeded' }),
      ticketId: t.String({ description: 'Verifiable deletion reference ticket ID' }),
      status: t.Union([t.Literal('deleted_immediately'), t.Literal('received')], {
        description: 'Whether the account was erased immediately or queued for 72h review',
      }),
      accountDeleted: t.Boolean({
        description: 'True when the account record and active sessions were immediately erased',
      }),
    },
    { description: 'Web account deletion receipt' },
  ),
)

export function errorResponseTypeBox(description: string, codes?: readonly string[]) {
  return t.NoValidate(
    t.Object(
      {
        error:
          codes && codes.length > 0
            ? t.Union(
                codes.map((code) => t.Literal(code)),
                { description: 'Machine-readable error code' },
              )
            : t.String({ description: 'Machine-readable error code' }),
      },
      { description },
    ),
  )
}
