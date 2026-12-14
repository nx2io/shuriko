// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import {
  desktopGoogleCompleteSchema,
  desktopGoogleStartSchema,
  logoutSessionSchema,
} from './sessions.schema'

describe('sessions.schema', () => {
  test('logoutSessionSchema enforces deltaBytes bounds (0..5 GiB) and .strict()', () => {
    const fiveGiB = 5 * 1024 * 1024 * 1024
    expect(logoutSessionSchema.safeParse({}).success).toBe(true)
    expect(logoutSessionSchema.safeParse({ deltaBytes: 0 }).success).toBe(true)
    expect(logoutSessionSchema.safeParse({ deltaBytes: fiveGiB }).success).toBe(true)
    expect(logoutSessionSchema.safeParse({ deltaBytes: fiveGiB + 1 }).success).toBe(false)
    expect(logoutSessionSchema.safeParse({ deltaBytes: -1 }).success).toBe(false)
    expect(logoutSessionSchema.safeParse({ extra: true }).success).toBe(false)
  })

  test('desktopGoogleStartSchema defaults purpose to login and validates port and PKCE fields', () => {
    const valid = desktopGoogleStartSchema.parse({
      loopbackPort: 49152,
      codeChallenge: 'A'.repeat(43),
      clientState: 'state_1234567890ab',
    })
    expect(valid.purpose).toBe('login')

    expect(
      desktopGoogleStartSchema.safeParse({
        purpose: 'upgrade',
        loopbackPort: 1023,
        codeChallenge: 'A'.repeat(43),
        clientState: 'state_1234567890ab',
      }).success,
    ).toBe(false)

    expect(
      desktopGoogleStartSchema.safeParse({
        purpose: 'delete',
        loopbackPort: 65536,
        codeChallenge: 'A'.repeat(43),
        clientState: 'state_1234567890ab',
      }).success,
    ).toBe(false)

    expect(
      desktopGoogleStartSchema.safeParse({
        loopbackPort: 49152,
        codeChallenge: 'too-short',
        clientState: 'state_1234567890ab',
      }).success,
    ).toBe(false)
  })

  test('desktopGoogleCompleteSchema enforces handoffCode, codeVerifier regexes, and .strict()', () => {
    expect(
      desktopGoogleCompleteSchema.safeParse({
        handoffCode: 'handoff_code_123456',
        codeVerifier: 'verifier._~-' + 'a'.repeat(31),
      }).success,
    ).toBe(true)
    expect(
      desktopGoogleCompleteSchema.safeParse({
        handoffCode: 'short',
        codeVerifier: 'a'.repeat(43),
      }).success,
    ).toBe(false)
    expect(
      desktopGoogleCompleteSchema.safeParse({
        handoffCode: 'handoff_code_123456',
        codeVerifier: 'a'.repeat(43),
        extra: 1,
      }).success,
    ).toBe(false)
  })
})
