// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'
import { type Firestore, Timestamp } from 'firebase-admin/firestore'

import { Logger } from '../shared/log'
import { accountToDocument, documentToAccount, FirestoreAccounts } from './firestore'
import { DuplicateEmail } from './store'

function fakeFirestore(): Firestore {
  const collections = new Map<string, Map<string, Record<string, unknown>>>()
  const store = (name: string) => {
    let collection = collections.get(name)
    if (!collection) {
      collection = new Map()
      collections.set(name, collection)
    }
    return collection
  }
  const snapshot = (id: string, data: Record<string, unknown> | undefined) => ({
    id,
    exists: data !== undefined,
    data: () => data,
  })
  const collection = (name: string, filters: [string, unknown][] = [], max = Infinity) => {
    const query = {
      doc: (id: string) => ({
        get: async () => snapshot(id, store(name).get(id)),
        set: async (data: Record<string, unknown>) => {
          store(name).set(id, data)
        },
        update: async (fields: Record<string, unknown>) => {
          const current = store(name).get(id)
          if (!current) {
            throw new Error('not-found')
          }
          store(name).set(id, { ...current, ...fields })
        },
        delete: async () => {
          store(name).delete(id)
        },
      }),
      where: (field: string, _op: string, value: unknown) =>
        collection(name, [...filters, [field, value]], max),
      limit: (count: number) => collection(name, filters, count),
      get: async () => {
        const docs = [...store(name).entries()]
          .filter(([, data]) => filters.every(([field, value]) => data[field] === value))
          .slice(0, max)
          .map(([id, data]) => snapshot(id, data))
        return { empty: docs.length === 0, docs }
      },
    }
    return query
  }
  return {
    collection,
    runTransaction: async (fn: (transaction: unknown) => Promise<void>) =>
      fn({
        get: (target: { get: () => Promise<unknown> }) => target.get(),
        set: (
          ref: {
            set: (data: Record<string, unknown>) => Promise<void>
          },
          data: Record<string, unknown>,
        ) => ref.set(data),
        update: (
          ref: {
            update: (fields: Record<string, unknown>) => Promise<void>
          },
          fields: Record<string, unknown>,
        ) => ref.update(fields),
      }),
  } as unknown as Firestore
}

describe('infra/firestore', () => {
  test('firestore document keeps only entitlement fields', () => {
    const account = {
      id: 'acc',
      email: 'a@b.co',
      passwordHash: 'hash',
      plan: 'paid' as const,
      accessExpiresAt: Date.parse('2026-11-16T00:00:00Z'),
      billingAccountToken: '11111111-1111-4111-8111-111111111111',
      providerExpiresAt: {},
      createdAt: Date.parse('2026-10-16T00:00:00Z'),
    }
    const encoded = JSON.stringify(accountToDocument(account))
    expect(encoded).not.toContain('purchase')
    expect(documentToAccount(account.id, accountToDocument(account))).toEqual(account)
    const hosted = { ...account, passwordHash: null }
    expect(documentToAccount(account.id, accountToDocument(hosted))).toEqual(hosted)
    expect(JSON.stringify(accountToDocument(hosted))).not.toContain('hash')

    const parsedTimestamps = documentToAccount('acc-ts', {
      email: 'ts@example.com',
      plan: 'paid',
      accessExpiresAt: Timestamp.fromMillis(1_700_000_000_000),
      createdAt: new Date('2026-10-16T00:00:00Z'),
      billingAccountToken: 'INVALID',
      providerExpiresAt: { stripe: 123, play: null },
      googleSub: 'sub-1',
    })
    expect(parsedTimestamps.accessExpiresAt).toBe(1_700_000_000_000)
    expect(parsedTimestamps.createdAt).toBe(Date.parse('2026-10-16T00:00:00Z'))
    expect(parsedTimestamps.billingAccountToken).toBe('')
    expect(parsedTimestamps.providerExpiresAt).toEqual({ stripe: 123, play: null })
    expect(parsedTimestamps.googleSub).toBe('sub-1')
  })

  test('firestore store round-trips an account and rejects a duplicate email', async () => {
    const accounts = new FirestoreAccounts(fakeFirestore())
    const account = {
      id: 'acc',
      email: 'a@b.co',
      passwordHash: 'hash',
      plan: 'free' as const,
      accessExpiresAt: null,
      billingAccountToken: '22222222-2222-4222-8222-222222222222',
      providerExpiresAt: {},
      createdAt: Date.parse('2026-10-16T00:00:00Z'),
    }
    await accounts.create(account)
    expect(await accounts.findByEmail('a@b.co')).toEqual(account)
    expect(await accounts.findById('acc')).toEqual(account)
    expect(await accounts.findByBillingToken(account.billingAccountToken)).toEqual(account)
    expect(await accounts.findByBillingToken('not-a-token')).toBeNull()
    await expect(accounts.create({ ...account, id: 'acc2' })).rejects.toBeInstanceOf(DuplicateEmail)
    await accounts.update('acc', {
      plan: 'paid',
      accessExpiresAt: account.createdAt + 1000,
    })
    expect(await accounts.findById('acc')).toEqual({
      ...account,
      plan: 'paid',
      accessExpiresAt: account.createdAt + 1000,
    })
    expect(JSON.parse((await accounts.values())[0]!)).not.toHaveProperty('purchaseToken')
    await accounts.delete('acc')
    expect(await accounts.findById('acc')).toBeNull()
  })

  test('FirestoreAccounts persists device_quotas across guest account deletion', async () => {
    const accounts = new FirestoreAccounts(fakeFirestore())
    const guest = {
      id: 'guest-fs-1',
      email: 'guest_fs@guest.shuriko.local',
      passwordHash: null,
      plan: 'free' as const,
      accessExpiresAt: null,
      billingAccountToken: '33333333-3333-4333-8333-333333333333',
      providerExpiresAt: {},
      createdAt: Date.parse('2026-10-16T00:00:00Z'),
      isGuest: true,
      guestDeviceKey: 'hmac-device-key-1',
      freeQuotaMonth: '2026-10',
      freeQuotaUsedBytes: 0,
    }
    await accounts.create(guest)
    expect((await accounts.findGuestByDeviceKey('hmac-device-key-1'))?.id).toBe('guest-fs-1')

    const used1 = await accounts.incrementDeviceQuota(
      'hmac-device-key-1',
      '2026-10',
      500_000_000,
      guest.createdAt,
    )
    expect(used1.usedBytes).toBe(500_000_000)

    const used2 = await accounts.setDeviceQuotaAtLeast(
      'hmac-device-key-1',
      '2026-10',
      800_000_000,
      guest.createdAt + 1000,
    )
    expect(used2.usedBytes).toBe(800_000_000)

    await accounts.delete('guest-fs-1')
    expect(await accounts.findById('guest-fs-1')).toBeNull()
    expect(await accounts.findGuestByDeviceKey('hmac-device-key-1')).toBeNull()

    const surviving = await accounts.getDeviceQuota('hmac-device-key-1', '2026-10')
    expect(surviving?.usedBytes).toBe(800_000_000)
  })

  test('FirestoreAccounts.setFreeQuotaAtLeast never regresses higher persisted bandwidth', async () => {
    const accounts = new FirestoreAccounts(fakeFirestore())
    const acct = {
      id: 'acct-fs-mono',
      email: 'mono@example.com',
      passwordHash: null,
      plan: 'free' as const,
      accessExpiresAt: null,
      billingAccountToken: '44444444-4444-4444-8444-444444444444',
      providerExpiresAt: {},
      createdAt: Date.parse('2026-10-16T00:00:00Z'),
      freeQuotaMonth: '2026-10',
      freeQuotaUsedBytes: 0,
    }
    await accounts.create(acct)
    const inc = await accounts.incrementFreeQuota('acct-fs-mono', '2026-10', 500_000_000)
    expect(inc?.freeQuotaUsedBytes).toBe(500_000_000)

    const stale = await accounts.setFreeQuotaAtLeast('acct-fs-mono', '2026-10', 100_000_000)
    expect(stale?.freeQuotaUsedBytes).toBe(500_000_000)

    const higher = await accounts.setFreeQuotaAtLeast('acct-fs-mono', '2026-10', 750_000_000)
    expect(higher?.freeQuotaUsedBytes).toBe(750_000_000)
  })

  test('FirestoreAccounts auto-reconnects when connection closes and does not retry DuplicateEmail', async () => {
    const log = new Logger()
    const workingDb = fakeFirestore()
    let dbReconnects = 0

    const brokenDb = {
      collection: () => ({
        doc: () => ({
          get: async () => {
            throw new Error('14 UNAVAILABLE: Connection closed')
          },
        }),
      }),
    } as unknown as Firestore

    const store = new FirestoreAccounts(brokenDb, {
      log,
      baseDelayMs: 1,
      maxBackoffRetries: 5,
      reconnectDb: () => {
        dbReconnects++
        if (dbReconnects === 1) {
          return brokenDb
        }
        return workingDb
      },
    })

    const found = await store.findById('acc-1')
    expect(found).toBeNull()
    expect(dbReconnects).toBe(2)
    expect(log.records.some((r) => r.msg === 'firestore_reconnected' && r.attempt === 2)).toBe(true)

    // Non-retryable DuplicateEmail is rethrown immediately with 0 reconnects
    const dupDb = fakeFirestore()
    const dupStore = new FirestoreAccounts(dupDb, {
      log,
      baseDelayMs: 1,
      reconnectDb: () => {
        throw new Error('should not reconnect on DuplicateEmail')
      },
    })
    await dupStore.create({
      id: 'dup-1',
      email: 'dup@example.com',
      passwordHash: null,
      plan: 'free',
      accessExpiresAt: null,
      billingAccountToken: '55555555-5555-4555-8555-555555555555',
      providerExpiresAt: {},
      createdAt: 1000,
    })
    await expect(
      dupStore.create({
        id: 'dup-2',
        email: 'dup@example.com',
        passwordHash: null,
        plan: 'free',
        accessExpiresAt: null,
        billingAccountToken: '66666666-6666-4666-8666-666666666666',
        providerExpiresAt: {},
        createdAt: 1000,
      }),
    ).rejects.toBeInstanceOf(DuplicateEmail)
  })

  test.skipIf(process.env.SHURIKO_STAGING !== '1')(
    '[STAGING] FirestoreAccounts round-trips against live Firebase Firestore',
    async () => {
      const { initializeFirebase } = await import('./firebase')
      const { readServiceAccount } = await import('./google')
      const { getFirestore } = await import('firebase-admin/firestore')
      const projectId = process.env.FIREBASE_PROJECT_ID
      const saRaw = process.env.GOOGLE_SERVICE_ACCOUNT
      if (!projectId || !saRaw) {
        throw new Error('SHURIKO_STAGING=1 requires FIREBASE_PROJECT_ID and GOOGLE_SERVICE_ACCOUNT')
      }
      const sa = await readServiceAccount(saRaw)
      const app = initializeFirebase(sa, projectId)
      const store = new FirestoreAccounts(getFirestore(app))
      const id = `staging-${crypto.randomUUID()}`
      await store.create({
        id,
        email: `${id}@example.com`,
        passwordHash: null,
        plan: 'free',
        accessExpiresAt: null,
        billingAccountToken: crypto.randomUUID(),
        providerExpiresAt: {},
        createdAt: Date.now(),
      })
      try {
        expect((await store.findById(id))?.id).toBe(id)
      } finally {
        await store.delete(id)
      }
    },
  )
})
