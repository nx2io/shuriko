// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import type { Account } from '../infra/store'
import { createTestApi, manualClock } from '../testing'
import {
  accountBlocksAdRenewal,
  accountHasPassword,
  accountIsActive,
  AD_RENEWAL_LEAD_MS,
  allowAppCheck,
  hashDeviceQuotaKey,
  isAndroidClient,
  isGuestAccount,
  publicAccount,
  rateLimited,
  requiresStrictGuestAttestation,
  SESSION_PREFIX,
  sessionFrom,
} from './access'

function makeAccount(overrides: Partial<Account> = {}): Account {
  return {
    id: 'acc-1',
    email: 'user@example.com',
    passwordHash: 'hash',
    plan: 'free',
    accessExpiresAt: null,
    billingAccountToken: '11111111-1111-4111-8111-111111111111',
    providerExpiresAt: {},
    createdAt: 1_000_000,
    ...overrides,
  }
}

describe('shared/access', () => {
  test('accountIsActive and accountBlocksAdRenewal respect expiry and 15m renewal lead', () => {
    const now = 10_000_000
    expect(accountIsActive(makeAccount({ accessExpiresAt: null }), now)).toBe(false)
    expect(accountIsActive(makeAccount({ accessExpiresAt: now }), now)).toBe(false)
    expect(accountIsActive(makeAccount({ accessExpiresAt: now + 1 }), now)).toBe(true)

    expect(accountBlocksAdRenewal(makeAccount({ accessExpiresAt: null }), now)).toBe(false)
    expect(accountBlocksAdRenewal(makeAccount({ accessExpiresAt: now - 1 }), now)).toBe(false)
    expect(
      accountBlocksAdRenewal(makeAccount({ plan: 'paid', accessExpiresAt: now + 60_000 }), now),
    ).toBe(true)
    expect(
      accountBlocksAdRenewal(
        makeAccount({ plan: 'free', accessExpiresAt: now + AD_RENEWAL_LEAD_MS + 1 }),
        now,
      ),
    ).toBe(true)
    expect(
      accountBlocksAdRenewal(
        makeAccount({ plan: 'free', accessExpiresAt: now + AD_RENEWAL_LEAD_MS }),
        now,
      ),
    ).toBe(false)
  })

  test('isGuestAccount, accountHasPassword, and publicAccount normalize account flags', () => {
    const guest = makeAccount({ isGuest: true, email: '', passwordHash: null })
    expect(isGuestAccount(guest)).toBe(true)
    expect(accountHasPassword(guest)).toBe(false)

    const emptyEmail = makeAccount({ email: '   ', isGuest: undefined })
    expect(isGuestAccount(emptyEmail)).toBe(true)

    const googleOnly = makeAccount({
      isGuest: false,
      hasPassword: false,
      googleSub: 'sub-1',
      passwordHash: null,
    })
    expect(isGuestAccount(googleOnly)).toBe(false)
    expect(accountHasPassword(googleOnly)).toBe(false)
    expect(publicAccount(googleOnly)).toEqual({
      id: 'acc-1',
      email: 'user@example.com',
      plan: 'free',
      accessExpiresAt: null,
      isGuest: false,
      hasPassword: false,
      googleLinked: true,
    })

    const legacyRegistered = makeAccount({ isGuest: false, hasPassword: undefined })
    expect(accountHasPassword(legacyRegistered)).toBe(true)
    expect(publicAccount(legacyRegistered).googleLinked).toBe(false)
  })

  test('rateLimited enforces counter limit within TTL window', async () => {
    const { kv, clock } = await createTestApi()
    expect(await rateLimited(kv, 'rate:test:1', 2, 60)).toBe(false)
    expect(await rateLimited(kv, 'rate:test:1', 2, 60)).toBe(false)
    expect(await rateLimited(kv, 'rate:test:1', 2, 60)).toBe(true)

    clock.set(clock.now() + 61_000)
    expect(await rateLimited(kv, 'rate:test:1', 2, 60)).toBe(false)
  })

  test('requiresStrictGuestAttestation applies only to production Android requests', async () => {
    const prod = await createTestApi({ appEnv: 'production' })
    const dev = await createTestApi({ appEnv: 'development' })

    const androidReq = new Request('http://vpn.local/v1/accounts/guest', {
      headers: { 'x-client-platform': ' Android ' },
    })
    const desktopReq = new Request('http://vpn.local/v1/accounts/guest', {
      headers: { 'x-client-platform': 'desktop' },
    })
    expect(isAndroidClient(androidReq)).toBe(true)
    expect(isAndroidClient(desktopReq)).toBe(false)

    expect(requiresStrictGuestAttestation({ config: prod.config } as never, androidReq)).toBe(true)
    expect(requiresStrictGuestAttestation({ config: prod.config } as never, desktopReq)).toBe(false)
    expect(requiresStrictGuestAttestation({ config: dev.config } as never, androidReq)).toBe(false)
  })

  test('hashDeviceQuotaKey normalizes case/whitespace and binds to salt', () => {
    const a = hashDeviceQuotaKey('  AABBCCDD  ', 'salt-1')
    const b = hashDeviceQuotaKey('aabbccdd', 'salt-1')
    const c = hashDeviceQuotaKey('aabbccdd', 'salt-2')
    expect(a).toBe(b)
    expect(a).toMatch(/^[a-f0-9]{64}$/)
    expect(a).not.toBe(c)
  })

  test('allowAppCheck and sessionFrom enforce tokens against deps', async () => {
    const clock = manualClock(1_000_000)
    const { kv, accounts } = await createTestApi()
    const acct = makeAccount({ id: 'acc-sess' })
    await accounts.create(acct)
    await kv.set(`${SESSION_PREFIX}valid-tok`, acct.id, 600)

    const deps = {
      kv,
      accounts,
      clock,
      appCheck: {
        verify: async (tok: string | null, opts?: { strict?: boolean }) =>
          opts?.strict ? tok === 'strict-ok' : tok !== 'bad',
      },
    } as never

    const set1: { status?: number } = {}
    expect(
      await allowAppCheck(
        deps,
        new Request('http://vpn.local', { headers: { 'x-firebase-appcheck': 'bad' } }),
        set1,
      ),
    ).toBe(false)
    expect(set1.status).toBe(401)

    const set2: { status?: number } = {}
    expect(
      await allowAppCheck(deps, new Request('http://vpn.local'), set2, { strict: true }),
    ).toBe(false)
    expect(set2.status).toBe(401)

    expect(await sessionFrom(deps, new Request('http://vpn.local'))).toBeNull()
    expect(
      await sessionFrom(
        deps,
        new Request('http://vpn.local', { headers: { authorization: 'Bearer missing' } }),
      ),
    ).toBeNull()

    const resolved = await sessionFrom(
      deps,
      new Request('http://vpn.local', { headers: { authorization: 'Bearer valid-tok' } }),
    )
    expect(resolved?.token).toBe('valid-tok')
    expect(resolved?.account.id).toBe('acc-sess')
  })
})
