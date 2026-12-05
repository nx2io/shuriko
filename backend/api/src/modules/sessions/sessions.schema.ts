import { t } from 'elysia'
import { z } from 'zod'

import {
  credentialsBodyTypeBox,
  credentialsSchema,
  errorResponseTypeBox,
  googleIdTokenBodyTypeBox,
  googleIdTokenSchema,
  publicAccountTypeBox,
} from '../accounts/accounts.schema'
import { quotaSnapshotTypeBox } from '../billing/billing.schema'

export {
  credentialsBodyTypeBox,
  credentialsSchema,
  errorResponseTypeBox,
  googleIdTokenBodyTypeBox,
  googleIdTokenSchema,
}

export const logoutSessionSchema = z
  .object({
    deltaBytes: z
      .number()
      .int()
      .min(0)
      .max(5 * 1024 * 1024 * 1024)
      .optional(),
  })
  .strict()

export const loginHeadersTypeBox = t.NoValidate(
  t.Object({
    'x-forwarded-for': t.Optional(
      t.String({ description: 'Client IP address forwarded by proxy for rate limiting' }),
    ),
  }),
)

export const googleLoginHeadersTypeBox = t.NoValidate(
  t.Object({
    'x-firebase-appcheck': t.Optional(
      t.String({ description: 'Firebase App Check attestation token' }),
    ),
    'x-forwarded-for': t.Optional(
      t.String({ description: 'Client IP address forwarded by proxy for rate limiting' }),
    ),
  }),
)

export const logoutHeadersTypeBox = t.NoValidate(
  t.Object({
    authorization: t.Optional(t.String({ description: 'Bearer session token (Bearer <token>)' })),
    'x-device-id': t.Optional(
      t.String({
        description: 'Optional client-hashed device identifier for guest quota ledger backfill',
      }),
    ),
  }),
)

export const logoutBodyTypeBox = t.NoValidate(
  t.Optional(
    t.Object(
      {
        deltaBytes: t.Optional(
          t.Integer({
            minimum: 0,
            maximum: 5 * 1024 * 1024 * 1024,
            description:
              'Optional final unacknowledged free-tier transfer bytes to persist atomically before revoking the session',
          }),
        ),
      },
      { description: 'Optional final bandwidth flush payload during logout' },
    ),
  ),
)

export const sessionLoginResponseTypeBox = t.NoValidate(
  t.Object(
    {
      token: t.String({ description: 'Bearer session token' }),
      account: publicAccountTypeBox,
      quota: t.Optional(quotaSnapshotTypeBox),
    },
    { description: 'Session created' },
  ),
)

export const sessionLogoutResponseTypeBox = t.NoValidate(
  t.Object(
    {
      ok: t.Boolean({ description: 'True when the session has been revoked' }),
      quota: t.Optional(quotaSnapshotTypeBox),
    },
    { description: 'Session revoked' },
  ),
)

export type DesktopGooglePurpose = 'login' | 'upgrade' | 'delete'

export const desktopGoogleStartSchema = z
  .object({
    purpose: z.enum(['login', 'upgrade', 'delete']).default('login'),
    loopbackPort: z.number().int().min(1024).max(65535),
    codeChallenge: z.string().regex(/^[A-Za-z0-9_-]{43,128}$/, 'invalid PKCE code challenge'),
    clientState: z.string().regex(/^[A-Za-z0-9_-]{16,128}$/, 'invalid client state'),
  })
  .strict()

export const desktopGoogleCompleteSchema = z
  .object({
    handoffCode: z.string().regex(/^[A-Za-z0-9_-]{16,256}$/, 'invalid handoff code'),
    codeVerifier: z.string().regex(/^[A-Za-z0-9._~-]{43,128}$/, 'invalid PKCE code verifier'),
  })
  .strict()

export const desktopGoogleHeadersTypeBox = t.NoValidate(
  t.Object({
    authorization: t.Optional(
      t.String({ description: 'Bearer session token required for upgrade or delete flows' }),
    ),
    'x-firebase-appcheck': t.Optional(
      t.String({ description: 'Firebase App Check attestation token' }),
    ),
    'x-forwarded-for': t.Optional(
      t.String({ description: 'Client IP address forwarded by proxy for rate limiting' }),
    ),
  }),
)

export const desktopGoogleStartBodyTypeBox = t.NoValidate(
  t.Object(
    {
      purpose: t.Optional(t.Union([t.Literal('login'), t.Literal('upgrade'), t.Literal('delete')])),
      loopbackPort: t.Integer({ minimum: 1024, maximum: 65535 }),
      codeChallenge: t.String({ minLength: 43, maxLength: 128 }),
      clientState: t.String({ minLength: 16, maxLength: 128 }),
    },
    { description: 'Start a backend-brokered desktop Google OAuth browser session' },
  ),
)

export const desktopGoogleStartResponseTypeBox = t.NoValidate(
  t.Object(
    {
      authorizeUrl: t.String({
        description: 'Google OAuth authorization URL to open in the system browser',
      }),
      expiresAt: t.Integer({ description: 'Epoch milliseconds when the OAuth session expires' }),
    },
    { description: 'Desktop Google OAuth session initialized' },
  ),
)

export const desktopGoogleCompleteBodyTypeBox = t.NoValidate(
  t.Object(
    {
      handoffCode: t.String({ minLength: 16, maxLength: 256 }),
      codeVerifier: t.String({ minLength: 43, maxLength: 128 }),
    },
    { description: 'Complete a backend-brokered desktop Google OAuth flow using PKCE verifier' },
  ),
)

export const desktopGoogleCompleteResponseTypeBox = t.NoValidate(
  t.Union([
    sessionLoginResponseTypeBox,
    t.Object({
      ok: t.Boolean({ description: 'True when Google re-authenticated deletion succeeded' }),
    }),
  ]),
)
