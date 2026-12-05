import type { Auth, UserRecord } from 'firebase-admin/auth'

import type { ArgonParams } from '../config'
import type { Logger } from '../shared/log'
import { hashPassword, verifyPassword } from '../shared/password'
import { DuplicateEmail } from './store'

const GOOGLE_PROVIDER_ID = 'google.com'

export type NewIdentity = {
  id: string
  passwordHash: string | null
}

export type GoogleIdentityInput = {
  /** Existing Firestore account ID when backfilling, linking, or upgrading a guest. */
  uid?: string
  email: string
  googleSub: string
  /**
   * When true (guest-to-Google upgrade), rejects with DuplicateEmail if the email or Google subject
   * already belongs to a different Firebase Auth user.
   */
  requireUnused?: boolean
}

export type EnsuredGoogleIdentity = {
  id: string
  /** True only when this call newly created the Firebase Auth user (safe to delete on rollback). */
  createdInAuth: boolean
}

export class GoogleProviderConflict extends Error {
  constructor() {
    super('google_provider_conflict')
  }
}

export interface Identity {
  create(email: string, password: string): Promise<NewIdentity>
  upgrade?(id: string, email: string, password: string): Promise<NewIdentity>
  ensureGoogleUser?(input: GoogleIdentityInput): Promise<EnsuredGoogleIdentity>
  verify(email: string, password: string, storedHash: string | null): Promise<boolean>
  remove(id: string): Promise<void>
}

const SIGN_IN = 'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword'

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>

export class LocalIdentity implements Identity {
  constructor(
    private readonly argon: ArgonParams,
    private readonly dummyHash: string,
  ) {}

  async create(_email: string, password: string): Promise<NewIdentity> {
    return {
      id: crypto.randomUUID(),
      passwordHash: await hashPassword(password, this.argon),
    }
  }

  async upgrade(id: string, _email: string, password: string): Promise<NewIdentity> {
    return {
      id,
      passwordHash: await hashPassword(password, this.argon),
    }
  }

  async ensureGoogleUser(input: GoogleIdentityInput): Promise<EnsuredGoogleIdentity> {
    return {
      id: input.uid?.trim() || crypto.randomUUID(),
      createdInAuth: false,
    }
  }

  verify(_email: string, password: string, storedHash: string | null): Promise<boolean> {
    return verifyPassword(password, storedHash ?? this.dummyHash)
  }

  async remove(_id: string): Promise<void> {}
}

function errorCode(error: unknown): string | null {
  if (error !== null && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code
    if (typeof code === 'string') {
      return code
    }
  }
  return null
}

function isDuplicateAuthError(error: unknown): boolean {
  const code = errorCode(error)?.toLowerCase() ?? ''
  if (
    code === 'auth/email-already-exists' ||
    code === 'auth/uid-already-exists' ||
    code === 'auth/duplicate-email' ||
    code === 'auth/duplicate-uid'
  ) {
    return true
  }
  const message = error instanceof Error ? error.message.toUpperCase() : ''
  return message.includes('DUPLICATE_EMAIL') || message.includes('EMAIL_EXISTS')
}

/**
 * Firebase Authentication holds the password and federated Google provider links. firebase-admin
 * owns user management (create/import/link/delete) but cannot check a password, so password sign-in
 * still uses the Identity Toolkit REST endpoint with the web API key.
 */
export class FirebaseIdentity implements Identity {
  constructor(
    private readonly auth: Auth,
    private readonly apiKey: string,
    private readonly fetchImpl: FetchLike = fetch,
    private readonly log?: Logger,
  ) {}

  async create(email: string, password: string): Promise<NewIdentity> {
    try {
      const user = await this.auth.createUser({ email, password })
      return { id: user.uid, passwordHash: null }
    } catch (error) {
      if (errorCode(error) === 'auth/email-already-exists') {
        throw new DuplicateEmail()
      }
      throw error
    }
  }

  async upgrade(id: string, email: string, password: string): Promise<NewIdentity> {
    try {
      const user = await this.auth.createUser({ uid: id, email, password })
      return { id: user.uid, passwordHash: null }
    } catch (error) {
      if (errorCode(error) === 'auth/email-already-exists') {
        throw new DuplicateEmail()
      }
      throw error
    }
  }

  private async findUserByUid(uid: string): Promise<UserRecord | null> {
    try {
      return await this.auth.getUser(uid)
    } catch (error) {
      if (errorCode(error) === 'auth/user-not-found') {
        return null
      }
      throw error
    }
  }

  private async findUserByEmail(email: string): Promise<UserRecord | null> {
    try {
      return await this.auth.getUserByEmail(email)
    } catch (error) {
      if (errorCode(error) === 'auth/user-not-found') {
        return null
      }
      throw error
    }
  }

  private async findUserByGoogleSub(googleSub: string): Promise<UserRecord | null> {
    if (typeof this.auth.getUserByProviderUid !== 'function') {
      return null
    }
    try {
      return await this.auth.getUserByProviderUid(GOOGLE_PROVIDER_ID, googleSub)
    } catch (error) {
      if (errorCode(error) === 'auth/user-not-found') {
        return null
      }
      throw error
    }
  }

  private async linkGoogleProviderIfNeeded(
    user: UserRecord,
    email: string,
    googleSub: string,
  ): Promise<void> {
    const existingGoogle = user.providerData?.find(
      (provider) => provider.providerId === GOOGLE_PROVIDER_ID,
    )
    if (existingGoogle) {
      if (existingGoogle.uid !== googleSub) {
        throw new GoogleProviderConflict()
      }
      if (!user.emailVerified && user.email?.trim().toLowerCase() === email) {
        await this.auth.updateUser(user.uid, { emailVerified: true })
      }
      return
    }
    await this.auth.updateUser(user.uid, {
      ...(user.email ? {} : { email }),
      emailVerified: true,
      providerToLink: {
        providerId: GOOGLE_PROVIDER_ID,
        uid: googleSub,
        email,
      },
    })
  }

  private async importGoogleUser(uid: string, email: string, googleSub: string): Promise<void> {
    const result = await this.auth.importUsers([
      {
        uid,
        email,
        emailVerified: true,
        providerData: [
          {
            uid: googleSub,
            providerId: GOOGLE_PROVIDER_ID,
            email,
          },
        ],
      },
    ])
    if (result.failureCount > 0) {
      const firstError = result.errors[0]?.error
      if (isDuplicateAuthError(firstError)) {
        throw new DuplicateEmail()
      }
      throw firstError ?? new Error('firebase_google_user_import_failed')
    }
  }

  async ensureGoogleUser(input: GoogleIdentityInput): Promise<EnsuredGoogleIdentity> {
    const email = input.email.trim().toLowerCase()
    const googleSub = input.googleSub.trim()
    const preferredUid = input.uid?.trim() || undefined

    if (input.requireUnused) {
      if (!preferredUid) {
        throw new Error('uid is required for strict guest upgrade')
      }
      const existingBySub = await this.findUserByGoogleSub(googleSub)
      if (existingBySub && existingBySub.uid !== preferredUid) {
        throw new DuplicateEmail()
      }
      const existingByEmail = await this.findUserByEmail(email)
      if (existingByEmail && existingByEmail.uid !== preferredUid) {
        throw new DuplicateEmail()
      }
      const existingByUid = await this.findUserByUid(preferredUid)
      if (existingByUid) {
        await this.linkGoogleProviderIfNeeded(existingByUid, email, googleSub)
        return { id: existingByUid.uid, createdInAuth: false }
      }
      await this.importGoogleUser(preferredUid, email, googleSub)
      return { id: preferredUid, createdInAuth: true }
    }

    if (preferredUid) {
      const existingByUid = await this.findUserByUid(preferredUid)
      if (existingByUid) {
        const existingGoogle = existingByUid.providerData?.find(
          (provider) => provider.providerId === GOOGLE_PROVIDER_ID,
        )
        if (existingGoogle) {
          if (existingGoogle.uid !== googleSub) {
            throw new GoogleProviderConflict()
          }
          if (!existingByUid.emailVerified && existingByUid.email?.trim().toLowerCase() === email) {
            await this.auth.updateUser(existingByUid.uid, { emailVerified: true })
          }
          return { id: existingByUid.uid, createdInAuth: false }
        }
        const existingBySub = await this.findUserByGoogleSub(googleSub)
        if (existingBySub && existingBySub.uid !== existingByUid.uid) {
          throw new GoogleProviderConflict()
        }
        await this.linkGoogleProviderIfNeeded(existingByUid, email, googleSub)
        return { id: existingByUid.uid, createdInAuth: false }
      }

      const existingBySub = await this.findUserByGoogleSub(googleSub)
      if (existingBySub) {
        const existingEmail = existingBySub.email?.trim().toLowerCase()
        if (existingEmail && existingEmail !== email) {
          throw new GoogleProviderConflict()
        }
        this.log?.info({
          msg: 'firebase_google_uid_mismatch',
          provider: 'firebase_auth',
          operation: 'ensure_google_user',
          outcome: 'existing_provider_uid',
        })
        await this.linkGoogleProviderIfNeeded(existingBySub, email, googleSub)
        return { id: preferredUid, createdInAuth: false }
      }
      const existingByEmail = await this.findUserByEmail(email)
      if (existingByEmail) {
        this.log?.info({
          msg: 'firebase_google_uid_mismatch',
          provider: 'firebase_auth',
          operation: 'ensure_google_user',
          outcome: 'existing_email_uid',
        })
        await this.linkGoogleProviderIfNeeded(existingByEmail, email, googleSub)
        return { id: preferredUid, createdInAuth: false }
      }

      try {
        await this.importGoogleUser(preferredUid, email, googleSub)
        return { id: preferredUid, createdInAuth: true }
      } catch (error) {
        if (error instanceof DuplicateEmail) {
          const racedByUid = await this.findUserByUid(preferredUid)
          if (racedByUid) {
            await this.linkGoogleProviderIfNeeded(racedByUid, email, googleSub)
            return { id: preferredUid, createdInAuth: false }
          }
          const racedByEmail = await this.findUserByEmail(email)
          if (racedByEmail) {
            await this.linkGoogleProviderIfNeeded(racedByEmail, email, googleSub)
            return { id: preferredUid, createdInAuth: false }
          }
        }
        throw error
      }
    }

    const existingBySub = await this.findUserByGoogleSub(googleSub)
    if (existingBySub) {
      await this.linkGoogleProviderIfNeeded(existingBySub, email, googleSub)
      return { id: existingBySub.uid, createdInAuth: false }
    }
    const existingByEmail = await this.findUserByEmail(email)
    if (existingByEmail) {
      await this.linkGoogleProviderIfNeeded(existingByEmail, email, googleSub)
      return { id: existingByEmail.uid, createdInAuth: false }
    }

    const uid = crypto.randomUUID()
    try {
      await this.importGoogleUser(uid, email, googleSub)
      return { id: uid, createdInAuth: true }
    } catch (error) {
      if (error instanceof DuplicateEmail) {
        const racedBySub = await this.findUserByGoogleSub(googleSub)
        if (racedBySub) {
          await this.linkGoogleProviderIfNeeded(racedBySub, email, googleSub)
          return { id: racedBySub.uid, createdInAuth: false }
        }
        const racedByEmail = await this.findUserByEmail(email)
        if (racedByEmail) {
          await this.linkGoogleProviderIfNeeded(racedByEmail, email, googleSub)
          return { id: racedByEmail.uid, createdInAuth: false }
        }
      }
      throw error
    }
  }

  async verify(email: string, password: string, _storedHash: string | null): Promise<boolean> {
    const response = await this.fetchImpl(SIGN_IN, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': this.apiKey,
      },
      body: JSON.stringify({ email, password, returnSecureToken: false }),
    })
    return response.ok
  }

  async remove(id: string): Promise<void> {
    try {
      await this.auth.deleteUser(id)
    } catch (error) {
      if (errorCode(error) !== 'auth/user-not-found') {
        throw error
      }
    }
  }
}
