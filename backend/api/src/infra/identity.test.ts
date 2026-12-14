// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'
import type { Auth } from 'firebase-admin/auth'

import { Logger } from '../shared/log'
import { hashPassword } from '../shared/password'
import { FirebaseIdentity, GoogleProviderConflict, LocalIdentity } from './identity'
import { DuplicateEmail } from './store'

type FakeAuthProvider = { providerId: string; uid: string; email?: string }
type FakeAuthUser = {
  uid: string
  email?: string
  emailVerified: boolean
  password?: string
  providerData: FakeAuthProvider[]
}

function createFakeFirebaseAuth() {
  const users = new Map<string, FakeAuthUser>()
  let nextSeq = 1
  const notFound = () => Object.assign(new Error('user not found'), { code: 'auth/user-not-found' })

  const auth = {
    createUser: async (props: { uid?: string; email?: string; password?: string }) => {
      const email = props.email?.trim().toLowerCase()
      if (email && [...users.values()].some((u) => u.email === email)) {
        throw Object.assign(new Error('email exists'), { code: 'auth/email-already-exists' })
      }
      const uid = props.uid ?? `fb-uid-${nextSeq++}`
      const record: FakeAuthUser = {
        uid,
        email,
        emailVerified: false,
        password: props.password,
        providerData: props.password ? [{ providerId: 'password', uid: email ?? uid, email }] : [],
      }
      users.set(uid, record)
      return record
    },
    getUser: async (uid: string) => {
      const found = users.get(uid)
      if (!found) throw notFound()
      return found
    },
    getUserByEmail: async (email: string) => {
      const normalized = email.trim().toLowerCase()
      const found = [...users.values()].find((u) => u.email === normalized)
      if (!found) throw notFound()
      return found
    },
    getUserByProviderUid: async (providerId: string, providerUid: string) => {
      const found = [...users.values()].find((u) =>
        u.providerData.some((p) => p.providerId === providerId && p.uid === providerUid),
      )
      if (!found) throw notFound()
      return found
    },
    updateUser: async (
      uid: string,
      props: { email?: string; emailVerified?: boolean; providerToLink?: FakeAuthProvider },
    ) => {
      const existing = users.get(uid)
      if (!existing) throw notFound()
      if (props.email) existing.email = props.email.trim().toLowerCase()
      if (props.emailVerified !== undefined) existing.emailVerified = props.emailVerified
      if (props.providerToLink) {
        existing.providerData = [
          ...existing.providerData.filter((p) => p.providerId !== props.providerToLink?.providerId),
          { ...props.providerToLink },
        ]
      }
      return existing
    },
    importUsers: async (
      records: Array<{
        uid: string
        email?: string
        emailVerified?: boolean
        providerData?: FakeAuthProvider[]
      }>,
    ) => {
      const errors: Array<{ index: number; error: Error & { code: string } }> = []
      let successCount = 0
      for (let index = 0; index < records.length; index++) {
        const rec = records[index]
        if (!rec) continue
        const email = rec.email?.trim().toLowerCase()
        if (email && [...users.values()].some((u) => u.uid !== rec.uid && u.email === email)) {
          errors.push({
            index,
            error: Object.assign(new Error('DUPLICATE_EMAIL'), {
              code: 'auth/email-already-exists',
            }),
          })
          continue
        }
        users.set(rec.uid, {
          uid: rec.uid,
          email,
          emailVerified: Boolean(rec.emailVerified),
          providerData: (rec.providerData ?? []).map((p) => ({ ...p })),
        })
        successCount++
      }
      return { successCount, failureCount: errors.length, errors }
    },
    deleteUser: async (uid: string) => {
      if (!users.has(uid)) throw notFound()
      users.delete(uid)
    },
  } as unknown as Auth

  return { auth, users }
}

describe('infra/identity', () => {
  test('LocalIdentity creates, upgrades, verifies passwords, and ensures Google users', async () => {
    const argon = { memoryCost: 8, timeCost: 1 }
    const dummy = await hashPassword('dummy', argon)
    const id = new LocalIdentity(argon, dummy)

    const created = await id.create('a@example.com', 'strong-password-123')
    expect(created.passwordHash).toStartWith('$argon2id$')
    expect(await id.verify('a@example.com', 'strong-password-123', created.passwordHash)).toBe(true)
    expect(await id.verify('a@example.com', 'wrong-password', created.passwordHash)).toBe(false)
    expect(await id.verify('a@example.com', 'wrong-password', null)).toBe(false)

    const upgraded = await id.upgrade('guest-1', 'a@example.com', 'strong-password-123')
    expect(upgraded.id).toBe('guest-1')
    expect(upgraded.passwordHash).toStartWith('$argon2id$')

    expect(
      await id.ensureGoogleUser({ uid: 'g-1', email: 'a@example.com', googleSub: 'sub-1' }),
    ).toEqual({ id: 'g-1', createdInAuth: false })
  })

  test('firebase auth uses admin for users and identity toolkit for the password check', async () => {
    const created: { email?: string; password?: string }[] = []
    const removed: string[] = []
    const auth = {
      createUser: async (properties: { email?: string; password?: string }) => {
        created.push(properties)
        if (properties.email === 'taken@example.com') {
          throw Object.assign(new Error('exists'), { code: 'auth/email-already-exists' })
        }
        return { uid: 'uid-1' }
      },
      deleteUser: async (uid: string) => {
        if (uid === 'missing') {
          throw Object.assign(new Error('not found'), { code: 'auth/user-not-found' })
        }
        removed.push(uid)
      },
    } as unknown as Auth

    const seen: string[] = []
    const identity = new FirebaseIdentity(auth, 'test-web-api-key', async (url, init) => {
      const headers = new Headers(init?.headers)
      seen.push(
        `${url} ${headers.get('x-goog-api-key') ?? ''} ${headers.get('authorization') ?? ''} ${init?.body ?? ''}`,
      )
      const body = JSON.parse(String(init?.body)) as { password?: string }
      return body.password === 'wrong-password'
        ? Response.json({ error: { message: 'INVALID_LOGIN_CREDENTIALS' } }, { status: 400 })
        : Response.json({ localId: 'uid-1' })
    })

    expect(await identity.create('a@b.co', 'correct-horse')).toEqual({
      id: 'uid-1',
      passwordHash: null,
    })
    await expect(identity.create('taken@example.com', 'correct-horse')).rejects.toBeInstanceOf(
      DuplicateEmail,
    )
    expect(await identity.verify('a@b.co', 'correct-horse', null)).toBe(true)
    expect(await identity.verify('a@b.co', 'wrong-password', null)).toBe(false)
    await identity.remove('uid-1')
    await identity.remove('missing')
    expect(created[0]).toEqual({ email: 'a@b.co', password: 'correct-horse' })
    expect(removed).toEqual(['uid-1'])
    const text = seen.join('\n')
    expect(text).toContain('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword')
    expect(text).toContain('test-web-api-key')
    expect(text).not.toContain('?key=')
    expect(text).not.toContain('localhost')
    expect(text).not.toContain('passwordHash')
  })

  test('FirebaseIdentity.ensureGoogleUser handles provisioning, linking, strict guest upgrade, and conflicts', async () => {
    const fake = createFakeFirebaseAuth()
    const log = new Logger()
    const identity = new FirebaseIdentity(fake.auth, 'test-web-api-key', fetch, log)

    // New user import
    const imported = await identity.ensureGoogleUser({
      email: 'alice@example.com',
      googleSub: 'sub-alice',
    })
    expect(imported.createdInAuth).toBe(true)
    expect(fake.users.get(imported.id)?.providerData[0]?.uid).toBe('sub-alice')

    // Link onto existing password user
    const pwdUser = await identity.create('bob@example.com', 'strong-password-123')
    const linked = await identity.ensureGoogleUser({
      uid: pwdUser.id,
      email: 'bob@example.com',
      googleSub: 'sub-bob',
    })
    expect(linked).toEqual({ id: pwdUser.id, createdInAuth: false })
    expect(
      fake.users.get(pwdUser.id)?.providerData.map((p) => p.providerId).sort(),
    ).toEqual(['google.com', 'password'])

    // Conflicting Google sub rejects with GoogleProviderConflict
    await expect(
      identity.ensureGoogleUser({
        uid: pwdUser.id,
        email: 'bob@example.com',
        googleSub: 'sub-different',
      }),
    ).rejects.toBeInstanceOf(GoogleProviderConflict)

    // requireUnused rejects email/sub belonging to another user
    await expect(
      identity.ensureGoogleUser({
        uid: 'guest-uid-1',
        email: 'alice@example.com',
        googleSub: 'sub-unused',
        requireUnused: true,
      }),
    ).rejects.toBeInstanceOf(DuplicateEmail)

    const upgraded = await identity.ensureGoogleUser({
      uid: 'guest-uid-1',
      email: 'carol@example.com',
      googleSub: 'sub-carol',
      requireUnused: true,
    })
    expect(upgraded).toEqual({ id: 'guest-uid-1', createdInAuth: true })
  })
})
