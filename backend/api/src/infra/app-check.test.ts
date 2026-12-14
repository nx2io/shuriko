// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'
import type { AppCheck } from 'firebase-admin/app-check'

import { AdminAppCheck, AllowAppCheck, DenyAppCheck } from './app-check'

describe('infra/app-check', () => {
  test('AllowAppCheck and DenyAppCheck return static decisions', async () => {
    expect(await new AllowAppCheck().verify()).toBe(true)
    expect(await new DenyAppCheck().verify()).toBe(false)
  })

  test('AdminAppCheck respects enforce, strict option, and projectNumber parsing', async () => {
    const fakeAppCheck = {
      verifyToken: async (token: string) => {
        if (token === 'valid-proj-123') {
          return { appId: '1:123456:android:abcdef' }
        }
        if (token === 'other-proj') {
          return { appId: '1:999999:android:abcdef' }
        }
        throw new Error('invalid token')
      },
    } as unknown as AppCheck

    const permissive = new AdminAppCheck(fakeAppCheck, '123456', false)
    expect(await permissive.verify(null)).toBe(true)
    expect(await permissive.verify('broken')).toBe(true)
    expect(await permissive.verify('other-proj')).toBe(false)
    expect(await permissive.verify('valid-proj-123')).toBe(true)

    // strict=true overrides enforce=false
    expect(await permissive.verify(null, { strict: true })).toBe(false)
    expect(await permissive.verify('broken', { strict: true })).toBe(false)
    expect(await permissive.verify('other-proj', { strict: true })).toBe(false)
    expect(await permissive.verify('valid-proj-123', { strict: true })).toBe(true)

    const enforcing = new AdminAppCheck(fakeAppCheck, '123456', true)
    expect(await enforcing.verify(null)).toBe(false)
    expect(await enforcing.verify('broken')).toBe(false)
    expect(await enforcing.verify('other-proj')).toBe(false)
    expect(await enforcing.verify('valid-proj-123')).toBe(true)
  })
})
