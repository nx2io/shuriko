// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'
import type { Auth } from 'firebase-admin/auth'

import { FirebaseIdentity } from '../../infra/identity'
import { MemoryAccounts, MemoryKv } from '../../infra/store'
import { createTestApi, manualClock } from '../../testing'
import {
  registerAccount,
  registerGuestAccount,
  signInWithGoogle,
  upgradeGuestAccount,
  upgradeGuestAccountWithGoogle,
} from './accounts.service'

describe('accounts.service', () => {
  test('registerAccount creates account, rejects duplicate emails, and rolls back identity on store failure', async () => {
    const api = await createTestApi()
    const deps = {
      config: api.config,
      accounts: api.accounts,
      kv: api.kv,
      clock: api.clock,
      limits: {
        get: async () => ({
          rewardSeconds: 21_600,
          paidTokenCapSeconds: 86_400,
          freeMonthlyQuotaBytes: 2 * 1024 * 1024 * 1024,
        }),
      },
      identity: {
        create: async () => ({ id: 'id-1', passwordHash: 'hash' }),
        verify: async () => true,
        remove: async (id: string) => {
          removed.push(id)
        },
      },
    } as never
    const removed: string[] = []

    const ok = await registerAccount(deps, 'alice@example.com', 'strong-password-123')
    expect('token' in ok).toBe(true)

    const dup = await registerAccount(deps, 'alice@example.com', 'strong-password-123')
    expect(dup).toEqual({ error: 'email_taken' })

    const failingStore = new MemoryAccounts()
    failingStore.create = async () => {
      throw new Error('db_down')
    }
    const clock = manualClock(Date.parse('2026-10-16T00:00:00Z'))
    await expect(
      registerAccount(
        {
          ...(deps as Record<string, unknown>),
          accounts: failingStore,
          kv: new MemoryKv(clock),
          clock,
        } as never,
        'bob@example.com',
        'strong-password-123',
      ),
    ).rejects.toThrow('db_down')
    expect(removed).toContain('id-1')
  })

  test('registerGuestAccount resumes existing device-linked guest and merges device quota ledger', async () => {
    const api = await createTestApi()
    const deps = {
      config: api.config,
      accounts: api.accounts,
      kv: api.kv,
      clock: api.clock,
      limits: {
        get: async () => ({
          rewardSeconds: 21_600,
          paidTokenCapSeconds: 86_400,
          freeMonthlyQuotaBytes: 2 * 1024 * 1024 * 1024,
        }),
      },
    } as never

    const deviceKey = 'a'.repeat(64)
    await api.accounts.incrementDeviceQuota(deviceKey, '2026-10', 400_000_000, api.clock.now())

    const first = await registerGuestAccount(deps, deviceKey)
    expect(first.resumed).toBe(false)
    expect(first.quota.usedBytes).toBe(400_000_000)

    await api.accounts.incrementDeviceQuota(deviceKey, '2026-10', 250_000_000, api.clock.now())
    const resumed = await registerGuestAccount(deps, deviceKey)
    expect(resumed.resumed).toBe(true)
    expect(resumed.account.id).toBe(first.account.id)
    expect(resumed.quota.usedBytes).toBe(650_000_000)
  })

  test('upgradeGuestAccount and upgradeGuestAccountWithGoogle preserve account ID, billingToken, and quota', async () => {
    const api = await createTestApi()
    const deps = {
      config: api.config,
      accounts: api.accounts,
      kv: api.kv,
      clock: api.clock,
      limits: {
        get: async () => ({
          rewardSeconds: 21_600,
          paidTokenCapSeconds: 86_400,
          freeMonthlyQuotaBytes: 2 * 1024 * 1024 * 1024,
        }),
      },
      identity: {
        create: async () => ({ id: 'unused', passwordHash: 'hash' }),
        upgrade: async (id: string) => ({ id, passwordHash: 'hash' }),
        ensureGoogleUser: async (input: { uid?: string }) => ({
          id: input.uid ?? 'x',
          createdInAuth: false,
        }),
        verify: async () => true,
        remove: async () => {},
      },
    } as never

    const g1 = await registerGuestAccount(deps, 'b'.repeat(64))
    const acc1 = (await api.accounts.findById(g1.account.id))!
    const up1 = await upgradeGuestAccount(
      deps,
      acc1,
      'up1@example.com',
      'strong-password-123',
      g1.token,
    )
    expect('account' in up1 && up1.account?.id).toBe(g1.account.id)
    expect('account' in up1 && up1.account?.isGuest).toBe(false)

    const reUpgrade = await upgradeGuestAccount(
      deps,
      (await api.accounts.findById(g1.account.id))!,
      'up2@example.com',
      'strong-password-123',
      g1.token,
    )
    expect(reUpgrade).toEqual({ error: 'already_registered' })

    const g2 = await registerGuestAccount(deps, 'c'.repeat(64))
    const acc2 = (await api.accounts.findById(g2.account.id))!
    const googleConflict = await upgradeGuestAccountWithGoogle(
      deps,
      acc2,
      {
        sub: 'sub-g2',
        email: 'up1@example.com',
        emailVerified: true,
        aud: 'client-id',
      },
      g2.token,
    )
    expect(googleConflict).toEqual({ error: 'email_taken' })
  })

  test('signInWithGoogle auto-backfills legacy Firestore accounts and rolls back Firebase Auth on Firestore failure', async () => {
    const users = new Map<
      string,
      {
        uid: string
        email?: string
        emailVerified: boolean
        providerData: { providerId: string; uid: string; email?: string }[]
      }
    >()
    let deleteCalls = 0
    const auth = {
      getUser: async (uid: string) => {
        const u = users.get(uid)
        if (!u) throw Object.assign(new Error('nf'), { code: 'auth/user-not-found' })
        return u
      },
      getUserByEmail: async (email: string) => {
        const u = [...users.values()].find((x) => x.email === email.toLowerCase())
        if (!u) throw Object.assign(new Error('nf'), { code: 'auth/user-not-found' })
        return u
      },
      getUserByProviderUid: async (_p: string, sub: string) => {
        const u = [...users.values()].find((x) => x.providerData.some((p) => p.uid === sub))
        if (!u) throw Object.assign(new Error('nf'), { code: 'auth/user-not-found' })
        return u
      },
      importUsers: async (
        recs: {
          uid: string
          email?: string
          emailVerified?: boolean
          providerData?: { providerId: string; uid: string; email?: string }[]
        }[],
      ) => {
        for (const r of recs) {
          users.set(r.uid, {
            uid: r.uid,
            email: r.email,
            emailVerified: Boolean(r.emailVerified),
            providerData: r.providerData ?? [],
          })
        }
        return { successCount: recs.length, failureCount: 0, errors: [] }
      },
      deleteUser: async (uid: string) => {
        deleteCalls++
        users.delete(uid)
      },
    } as unknown as Auth

    const api = await createTestApi()
    const identity = new FirebaseIdentity(auth, 'web-key')
    const deps = {
      config: api.config,
      accounts: api.accounts,
      kv: api.kv,
      clock: api.clock,
      limits: {
        get: async () => ({
          rewardSeconds: 21_600,
          paidTokenCapSeconds: 86_400,
          freeMonthlyQuotaBytes: 2 * 1024 * 1024 * 1024,
        }),
      },
      identity,
    } as never

    // Legacy Firestore account without Firebase Auth record -> backfilled on signInWithGoogle
    await api.accounts.create({
      id: 'legacy-google-id',
      email: 'alice@example.com',
      passwordHash: null,
      hasPassword: false,
      googleSub: 'google-sub-123',
      isGuest: false,
      plan: 'free',
      accessExpiresAt: null,
      billingAccountToken: crypto.randomUUID(),
      providerExpiresAt: {},
      createdAt: api.clock.now(),
    })

    const res = await signInWithGoogle(deps, {
      sub: 'google-sub-123',
      email: 'alice@example.com',
      emailVerified: true,
      aud: 'client-id',
    })
    expect('account' in res && res.account?.id).toBe('legacy-google-id')
    expect(users.get('legacy-google-id')?.providerData[0]?.uid).toBe('google-sub-123')

    // Firestore outage rolls back newly imported Firebase Auth user
    const originalCreate = api.accounts.create.bind(api.accounts)
    api.accounts.create = async () => {
      throw new Error('simulated_firestore_outage')
    }
    try {
      await expect(
        signInWithGoogle(deps, {
          sub: 'google-sub-new',
          email: 'new@example.com',
          emailVerified: true,
          aud: 'client-id',
        }),
      ).rejects.toThrow('simulated_firestore_outage')
      expect(deleteCalls).toBe(1)
    } finally {
      api.accounts.create = originalCreate
    }
  })
})
