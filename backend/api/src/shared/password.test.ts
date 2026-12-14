// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { hashPassword, verifyPassword } from './password'

describe('shared/password', () => {
  test('hashes with Argon2id, uses unique salts, and verifies matching passwords only', async () => {
    const params = { memoryCost: 8, timeCost: 1 }
    const hash1 = await hashPassword('correct-horse-battery', params)
    const hash2 = await hashPassword('correct-horse-battery', params)

    expect(hash1).toStartWith('$argon2id$')
    expect(hash1).not.toBe(hash2)
    expect(await verifyPassword('correct-horse-battery', hash1)).toBe(true)
    expect(await verifyPassword('wrong-password-123', hash1)).toBe(false)
  })
})
