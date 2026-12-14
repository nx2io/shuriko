// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { nonceSchema } from './ads.schema'

describe('ads.schema', () => {
  test('nonceSchema enforces min(16), max(200), and .strict()', () => {
    expect(nonceSchema.safeParse({ nonce: 'a'.repeat(16) }).success).toBe(true)
    expect(nonceSchema.safeParse({ nonce: 'a'.repeat(200) }).success).toBe(true)
    expect(nonceSchema.safeParse({ nonce: 'short' }).success).toBe(false)
    expect(nonceSchema.safeParse({ nonce: 'a'.repeat(201) }).success).toBe(false)
    expect(nonceSchema.safeParse({ nonce: 'a'.repeat(16), extra: 1 }).success).toBe(false)
  })
})
