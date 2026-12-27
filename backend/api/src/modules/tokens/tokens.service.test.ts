// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'
import { decodeInfo, FREE_256M_MAX_BYTES, FREE_TOKEN_BUDGET_BASE_QUOTA_BYTES } from '@vpn/token'

import { DEFAULT_FREE_MONTHLY_QUOTA_BYTES } from '../../config'
import type { Account } from '../../infra/store'
import { createTestApi } from '../../testing'
import {
  freeBudgetKvKey,
  freeBudgetSubjectKey,
  getFreeTokenBudgetSnapshot,
  issueGrant,
  resolveFreeTokenLimits,
  secondsUntilMonthBudgetExpiry,
  signerFromPrivateKey,
} from './tokens.service'

describe('tokens.service', () => {
  test('signerFromPrivateKey reports 256-byte modulus for 2048-bit RSA test key', async () => {
    const { privateKey, signer } = await createTestApi()
    const built = await signerFromPrivateKey(privateKey, signer.publicKeyPem, 'kid-test')
    expect(built.kid).toBe('kid-test')
    expect(built.modulusBytes).toBe(256)
    expect(built.publicKeyPem).toContain('PUBLIC KEY')
  })

  test('freeBudgetSubjectKey and resolveFreeTokenLimits follow Option 3A ceilings and scale with quota', async () => {
    const api = await createTestApi({
      env: { FREE_16M_MONTHLY_TOKENS: '10', FREE_256M_MONTHLY_TOKENS: '4' },
    })
    const deps = { config: api.config, kv: api.kv } as never

    const guestAcct: Account = {
      id: 'g-1',
      email: '',
      passwordHash: null,
      isGuest: true,
      guestDeviceKey: 'devhash',
      plan: 'free',
      accessExpiresAt: null,
      billingAccountToken: '11111111-1111-4111-8111-111111111111',
      providerExpiresAt: {},
      createdAt: 1000,
    }
    expect(freeBudgetSubjectKey(guestAcct)).toBe('dev:devhash')

    const regAcct: Account = { ...guestAcct, id: 'acc-1', isGuest: false, email: 'a@b.co' }
    expect(freeBudgetSubjectKey(regAcct)).toBe('acc:acc-1')

    expect(resolveFreeTokenLimits(deps, FREE_TOKEN_BUDGET_BASE_QUOTA_BYTES)).toEqual({
      free_16m: 10,
      free_256m: 4,
    })
    // The default 5 GiB quota adds 3 GiB / 256 MiB = 12 large tokens.
    expect(resolveFreeTokenLimits(deps, DEFAULT_FREE_MONTHLY_QUOTA_BYTES)).toEqual({
      free_16m: 10,
      free_256m: 16,
    })
    expect(resolveFreeTokenLimits(deps, FREE_TOKEN_BUDGET_BASE_QUOTA_BYTES + FREE_256M_MAX_BYTES * 2)).toEqual({
      free_16m: 10,
      free_256m: 6,
    })

    const now = Date.parse('2026-10-31T23:50:00Z')
    expect(secondsUntilMonthBudgetExpiry(now)).toBeGreaterThanOrEqual(86_400)

    await api.kv.incrBy(freeBudgetKvKey('acc:acc-1', '2026-10', 'free_16m'), 3, 3600)
    const snap = await getFreeTokenBudgetSnapshot(deps, regAcct, DEFAULT_FREE_MONTHLY_QUOTA_BYTES, now)
    expect(snap).toEqual({
      month: '2026-10',
      free_16m: { used: 3, limit: 10, remaining: 7 },
      free_256m: { used: 0, limit: 16, remaining: 16 },
    })
  })

  test('issueGrant encodes v1 and v2 batch grants cleanly in KV', async () => {
    const api = await createTestApi()
    const deps = { kv: api.kv, signer: api.signer } as never
    const exp = Math.floor(api.clock.now() / 1000) + 3600

    const v2 = await issueGrant(deps, 'acc-1', 'free_16m', exp, { tokenVersion: 2, count: 3 })
    expect(v2.tokenVersion).toBe(2)
    expect(v2.count).toBe(3)
    const decoded = decodeInfo(new Uint8Array(Buffer.from(v2.info, 'base64')))
    expect(decoded.v).toBe(2)
    expect(decoded.tier).toBe('free_16m')
    expect(JSON.parse((await api.kv.get(`grant:${v2.grantId}`))!)).toMatchObject({
      accountId: 'acc-1',
      count: 3,
    })
  })
})
