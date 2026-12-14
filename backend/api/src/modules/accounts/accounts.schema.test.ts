// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import {
  credentialsSchema,
  deleteAccountSchema,
  deletionRequestSchema,
  EMAIL,
  errorResponseTypeBox,
  googleIdTokenSchema,
  guestAccountSchema,
  passwordSchema,
} from './accounts.schema'

describe('accounts.schema', () => {
  test('EMAIL and credentialsSchema validate email format, password bounds, and strictness', () => {
    expect(EMAIL.test('ada@example.com')).toBe(true)
    expect(EMAIL.test('bad email@example.com')).toBe(false)
    expect(EMAIL.test('no-domain@')).toBe(false)

    expect(
      credentialsSchema.safeParse({ email: '  ada@example.com ', password: 'strong-password' })
        .success,
    ).toBe(true)
    expect(credentialsSchema.safeParse({ email: 'ada@example.com', password: 'short' }).success).toBe(
      false,
    )
    expect(
      credentialsSchema.safeParse({
        email: 'ada@example.com',
        password: 'strong-password',
        extra: true,
      }).success,
    ).toBe(false)
    expect(passwordSchema.safeParse({ password: 'strong-password' }).success).toBe(true)
  })

  test('guestAccountSchema, googleIdTokenSchema, deleteAccountSchema, and deletionRequestSchema enforce bounds', () => {
    expect(guestAccountSchema.safeParse({ deviceId: 'a'.repeat(64) }).success).toBe(true)
    expect(guestAccountSchema.safeParse({ deviceId: 'not-hex!' }).success).toBe(false)
    expect(guestAccountSchema.safeParse({ deviceId: 'a'.repeat(16) }).success).toBe(false)

    expect(googleIdTokenSchema.safeParse({ idToken: 'x'.repeat(20) }).success).toBe(true)
    expect(googleIdTokenSchema.safeParse({ idToken: 'short' }).success).toBe(false)

    expect(deleteAccountSchema.safeParse({ password: 'strong-password' }).success).toBe(true)
    expect(deleteAccountSchema.safeParse({ extra: 1 }).success).toBe(false)

    expect(
      deletionRequestSchema.safeParse({
        email: 'ada@example.com',
        scope: 'both',
        reason: 'Done',
      }).success,
    ).toBe(true)
    expect(
      deletionRequestSchema.safeParse({ email: 'ada@example.com', scope: 'invalid' }).success,
    ).toBe(false)
  })

  test('errorResponseTypeBox builds TypeBox schema with optional literal codes', () => {
    const generic = errorResponseTypeBox('Generic error')
    expect(generic.description).toBe('Generic error')

    const enumErr = errorResponseTypeBox('Specific error', ['a', 'b'])
    expect(enumErr.properties.error.anyOf).toHaveLength(2)
  })
})
