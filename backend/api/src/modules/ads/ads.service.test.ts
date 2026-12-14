// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { AD_TRANSACTION_TTL, newNonce, NONCE_TTL } from './ads.service'

describe('ads.service', () => {
  test('newNonce generates unique 32-byte base64url strings and exports expected TTLs', () => {
    const a = newNonce()
    const b = newNonce()
    expect(a).not.toBe(b)
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(NONCE_TTL).toBe(900)
    expect(AD_TRANSACTION_TTL).toBe(48 * 3600)
  })
})
