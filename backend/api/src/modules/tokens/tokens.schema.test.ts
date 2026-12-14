// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import {
  grantSchema,
  MAX_BATCH_GRANT_COUNT,
  redeemTokenSchema,
  signSchema,
} from './tokens.schema'

describe('tokens.schema', () => {
  test('grantSchema enforces tokenVersion, tierHint, count <= MAX_BATCH_GRANT_COUNT, and .strict()', () => {
    expect(MAX_BATCH_GRANT_COUNT).toBe(6)
    expect(grantSchema.safeParse({}).success).toBe(true)
    expect(
      grantSchema.safeParse({ tokenVersion: 2, tierHint: 'free_16m', count: 6 }).success,
    ).toBe(true)
    expect(grantSchema.safeParse({ tokenVersion: 3 }).success).toBe(false)
    expect(grantSchema.safeParse({ count: 7 }).success).toBe(false)
    expect(grantSchema.safeParse({ tierHint: 'paid' }).success).toBe(false)
    expect(grantSchema.safeParse({ extra: true }).success).toBe(false)
  })

  test('signSchema validates single blindedMsg vs batch blindedMsgs union strictly', () => {
    expect(
      signSchema.safeParse({ grantId: 'g'.repeat(16), blindedMsg: 'm'.repeat(32) }).success,
    ).toBe(true)
    expect(
      signSchema.safeParse({
        grantId: 'g'.repeat(16),
        blindedMsgs: ['m'.repeat(32), 'n'.repeat(32)],
      }).success,
    ).toBe(true)
    expect(
      signSchema.safeParse({
        grantId: 'g'.repeat(16),
        blindedMsg: 'm'.repeat(32),
        blindedMsgs: ['m'.repeat(32)],
      }).success,
    ).toBe(false)
    expect(
      signSchema.safeParse({
        grantId: 'g'.repeat(16),
        blindedMsgs: [],
      }).success,
    ).toBe(false)
  })

  test('redeemTokenSchema enforces 64-hex tokenHash, redemptionId regex, and rejects extra PII fields', () => {
    const validHash = '0123456789abcdef'.repeat(4)
    expect(
      redeemTokenSchema.safeParse({
        tokenHash: validHash,
        exp: 1_800_000_000,
        tokenVersion: 2,
        redemptionId: 'attempt_nonce_1234567890',
      }).success,
    ).toBe(true)

    expect(redeemTokenSchema.safeParse({ tokenHash: 'short', exp: 100 }).success).toBe(false)
    expect(
      redeemTokenSchema.safeParse({ tokenHash: validHash, exp: 100, redemptionId: 'bad!' }).success,
    ).toBe(false)
    expect(
      redeemTokenSchema.safeParse({
        tokenHash: validHash,
        exp: 100,
        clientIp: '198.51.100.1',
      }).success,
    ).toBe(false)
  })
})
