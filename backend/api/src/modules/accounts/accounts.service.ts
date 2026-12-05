import type { ApiDeps } from '../../deps'
import type { GoogleIdTokenPayload } from '../../infra/google'
import { GoogleProviderConflict } from '../../infra/identity'
import { type Account, DuplicateEmail } from '../../infra/store'
import { isGuestAccount, publicAccount } from '../../shared/access'
import {
  effectiveQuotaUsedBytes,
  resolveEffectiveQuotaSnapshot,
  utcMonthKey,
} from '../../shared/quota'
import { createSession } from '../sessions/sessions.service'

export async function registerAccount(deps: ApiDeps, email: string, password: string) {
  let created: { id: string; passwordHash: string | null }
  try {
    created = await deps.identity.create(email, password)
  } catch (error) {
    if (error instanceof DuplicateEmail) {
      return { error: 'email_taken' as const }
    }
    throw error
  }
  const now = deps.clock.now()
  const account: Account = {
    id: created.id,
    email,
    passwordHash: created.passwordHash,
    hasPassword: true,
    plan: 'free',
    accessExpiresAt: null,
    billingAccountToken: crypto.randomUUID(),
    providerExpiresAt: {},
    freeQuotaMonth: utcMonthKey(now),
    freeQuotaUsedBytes: 0,
    createdAt: now,
  }
  try {
    await deps.accounts.create(account)
  } catch (error) {
    await deps.identity.remove(created.id)
    if (error instanceof DuplicateEmail) {
      return { error: 'email_taken' as const }
    }
    throw error
  }
  const token = await createSession(deps, account.id)
  const quota = await resolveEffectiveQuotaSnapshot(deps, account, now)
  return { token, account: publicAccount(account), quota }
}

/**
 * Provisions or resumes a device-linked guest account.
 *
 * - When `guestDeviceKey` is provided and an active guest account already exists for that device
 *   (e.g., after guest logout where only the session was revoked), reuses that guest account and
 *   syncs its monthly usage with the persistent `device_quotas` ledger.
 * - Otherwise creates a new guest account pre-initialized with the device's persisted monthly usage
 *   from `device_quotas` so deleting a guest account or wiping app data never resets monthly
 *   quota.
 */
export async function registerGuestAccount(deps: ApiDeps, guestDeviceKey?: string) {
  const now = deps.clock.now()
  const month = utcMonthKey(now)
  const normalizedDeviceKey =
    guestDeviceKey && guestDeviceKey.trim().length > 0
      ? guestDeviceKey.trim().toLowerCase()
      : undefined

  const deviceRecord =
    normalizedDeviceKey && deps.accounts.getDeviceQuota
      ? await deps.accounts.getDeviceQuota(normalizedDeviceKey, month)
      : null
  const persistedDeviceUsed = deviceRecord?.usedBytes ?? 0

  if (normalizedDeviceKey && deps.accounts.findGuestByDeviceKey) {
    const existingGuest = await deps.accounts.findGuestByDeviceKey(normalizedDeviceKey)
    if (existingGuest) {
      const existingUsed = effectiveQuotaUsedBytes(existingGuest, now)
      const mergedUsed = Math.max(existingUsed, persistedDeviceUsed)
      if (
        existingGuest.freeQuotaMonth !== month ||
        (existingGuest.freeQuotaUsedBytes ?? 0) < mergedUsed
      ) {
        if (deps.accounts.setFreeQuotaAtLeast) {
          await deps.accounts.setFreeQuotaAtLeast(existingGuest.id, month, mergedUsed)
        } else {
          await deps.accounts.update(existingGuest.id, {
            freeQuotaMonth: month,
            freeQuotaUsedBytes: mergedUsed,
          })
        }
      }
      if (mergedUsed > persistedDeviceUsed && deps.accounts.setDeviceQuotaAtLeast) {
        await deps.accounts.setDeviceQuotaAtLeast(normalizedDeviceKey, month, mergedUsed, now)
      }
      const synced: Account = {
        ...existingGuest,
        freeQuotaMonth: month,
        freeQuotaUsedBytes: mergedUsed,
      }
      const token = await createSession(deps, synced.id)
      const quota = await resolveEffectiveQuotaSnapshot(deps, synced, now)
      return { token, account: publicAccount(synced), quota, resumed: true }
    }
  }

  const account: Account = {
    id: crypto.randomUUID(),
    email: '',
    passwordHash: null,
    hasPassword: false,
    isGuest: true,
    plan: 'free',
    accessExpiresAt: null,
    billingAccountToken: crypto.randomUUID(),
    providerExpiresAt: {},
    freeQuotaMonth: month,
    freeQuotaUsedBytes: persistedDeviceUsed,
    ...(normalizedDeviceKey ? { guestDeviceKey: normalizedDeviceKey } : {}),
    createdAt: now,
  }
  await deps.accounts.create(account)
  const token = await createSession(deps, account.id)
  const quota = await resolveEffectiveQuotaSnapshot(deps, account, now)
  return { token, account: publicAccount(account), quota, resumed: false }
}

export async function upgradeGuestAccount(
  deps: ApiDeps,
  guestAccount: Account,
  email: string,
  password: string,
  sessionToken: string,
) {
  if (!isGuestAccount(guestAccount)) {
    return { error: 'already_registered' as const }
  }
  const existing = await deps.accounts.findByEmail(email)
  if (existing && existing.id !== guestAccount.id) {
    return { error: 'email_taken' as const }
  }
  const now = deps.clock.now()
  const effectiveQuota = await resolveEffectiveQuotaSnapshot(deps, guestAccount, now)
  if (guestAccount.guestDeviceKey && deps.accounts.setDeviceQuotaAtLeast) {
    await deps.accounts.setDeviceQuotaAtLeast(
      guestAccount.guestDeviceKey,
      effectiveQuota.month,
      effectiveQuota.usedBytes,
      now,
    )
  }

  let upgradedIdentity: { id: string; passwordHash: string | null }
  try {
    upgradedIdentity = deps.identity.upgrade
      ? await deps.identity.upgrade(guestAccount.id, email, password)
      : await deps.identity.create(email, password)
  } catch (error) {
    if (error instanceof DuplicateEmail) {
      return { error: 'email_taken' as const }
    }
    throw error
  }
  try {
    await deps.accounts.update(guestAccount.id, {
      email,
      passwordHash: upgradedIdentity.passwordHash,
      hasPassword: true,
      isGuest: false,
      freeQuotaMonth: effectiveQuota.month,
      freeQuotaUsedBytes: effectiveQuota.usedBytes,
      guestDeviceKey: '',
    })
  } catch (error) {
    await deps.identity.remove(upgradedIdentity.id)
    if (error instanceof DuplicateEmail) {
      return { error: 'email_taken' as const }
    }
    throw error
  }
  const updated: Account = {
    ...guestAccount,
    email,
    passwordHash: upgradedIdentity.passwordHash,
    hasPassword: true,
    isGuest: false,
    freeQuotaMonth: effectiveQuota.month,
    freeQuotaUsedBytes: effectiveQuota.usedBytes,
    guestDeviceKey: '',
  }
  return { token: sessionToken, account: publicAccount(updated), quota: effectiveQuota }
}

/**
 * Signs in or registers a user from a verified Google OIDC ID token.
 *
 * - Matches by immutable `googleSub` first and ensures/backfills the matching Firebase Auth user.
 * - Otherwise auto-links to any existing Shuriko account sharing the verified email (linking the
 *   Google provider onto the existing Firebase Auth user while preserving any password login).
 * - Otherwise provisions a new passwordless Google user in Firebase Auth and Firestore with the same
 *   UID.
 */
export async function signInWithGoogle(deps: ApiDeps, identity: GoogleIdTokenPayload) {
  const email = identity.email.trim().toLowerCase()
  let account = deps.accounts.findByGoogleSub
    ? await deps.accounts.findByGoogleSub(identity.sub)
    : null
  let createdNew = false

  if (account) {
    if (deps.identity.ensureGoogleUser) {
      try {
        await deps.identity.ensureGoogleUser({
          uid: account.id,
          email: account.email.trim().toLowerCase() || email,
          googleSub: identity.sub,
        })
      } catch (error) {
        if (error instanceof GoogleProviderConflict) {
          return { error: 'invalid_credentials' as const }
        }
        throw error
      }
    }
  } else {
    const byEmail = await deps.accounts.findByEmail(email)
    if (byEmail) {
      if (byEmail.googleSub && byEmail.googleSub !== identity.sub) {
        return { error: 'invalid_credentials' as const }
      }
      if (deps.identity.ensureGoogleUser) {
        try {
          await deps.identity.ensureGoogleUser({
            uid: byEmail.id,
            email,
            googleSub: identity.sub,
          })
        } catch (error) {
          if (error instanceof GoogleProviderConflict) {
            return { error: 'invalid_credentials' as const }
          }
          throw error
        }
      }
      if (!byEmail.googleSub) {
        await deps.accounts.update(byEmail.id, { googleSub: identity.sub })
      }
      account = { ...byEmail, googleSub: identity.sub }
    } else {
      let ensuredId = crypto.randomUUID()
      let createdInAuth = false
      if (deps.identity.ensureGoogleUser) {
        try {
          const ensured = await deps.identity.ensureGoogleUser({
            email,
            googleSub: identity.sub,
          })
          ensuredId = ensured.id
          createdInAuth = ensured.createdInAuth
        } catch (error) {
          if (error instanceof GoogleProviderConflict) {
            return { error: 'invalid_credentials' as const }
          }
          throw error
        }
      }
      const now = deps.clock.now()
      const candidate: Account = {
        id: ensuredId,
        email,
        passwordHash: null,
        hasPassword: false,
        googleSub: identity.sub,
        isGuest: false,
        plan: 'free',
        accessExpiresAt: null,
        billingAccountToken: crypto.randomUUID(),
        providerExpiresAt: {},
        freeQuotaMonth: utcMonthKey(now),
        freeQuotaUsedBytes: 0,
        createdAt: now,
      }
      try {
        await deps.accounts.create(candidate)
        account = candidate
        createdNew = true
      } catch (error) {
        if (createdInAuth) {
          await deps.identity.remove(ensuredId)
        }
        if (error instanceof DuplicateEmail) {
          const raced = await deps.accounts.findByEmail(email)
          if (!raced) {
            throw error
          }
          if (raced.googleSub && raced.googleSub !== identity.sub) {
            return { error: 'invalid_credentials' as const }
          }
          if (deps.identity.ensureGoogleUser) {
            try {
              await deps.identity.ensureGoogleUser({
                uid: raced.id,
                email,
                googleSub: identity.sub,
              })
            } catch (linkError) {
              if (linkError instanceof GoogleProviderConflict) {
                return { error: 'invalid_credentials' as const }
              }
              throw linkError
            }
          }
          if (!raced.googleSub) {
            await deps.accounts.update(raced.id, { googleSub: identity.sub })
          }
          account = { ...raced, googleSub: identity.sub }
        } else {
          throw error
        }
      }
    }
  }

  const token = await createSession(deps, account.id)
  const quota = await resolveEffectiveQuotaSnapshot(deps, account, deps.clock.now())
  return {
    token,
    account: publicAccount(account),
    quota,
    created: createdNew,
  }
}

/**
 * Upgrades an active Guest session in-place with a verified Google identity, provisioning the
 * matching Firebase Auth user with `uid = guestAccount.id` while preserving the existing account
 * ID, session token, billingAccountToken, and accrued monthly quota.
 */
export async function upgradeGuestAccountWithGoogle(
  deps: ApiDeps,
  guestAccount: Account,
  identity: GoogleIdTokenPayload,
  sessionToken: string,
) {
  if (!isGuestAccount(guestAccount)) {
    return { error: 'already_registered' as const }
  }
  const email = identity.email.trim().toLowerCase()
  const existingBySub = deps.accounts.findByGoogleSub
    ? await deps.accounts.findByGoogleSub(identity.sub)
    : null
  if (existingBySub && existingBySub.id !== guestAccount.id) {
    return { error: 'email_taken' as const }
  }
  const existingByEmail = await deps.accounts.findByEmail(email)
  if (existingByEmail && existingByEmail.id !== guestAccount.id) {
    return { error: 'email_taken' as const }
  }
  const now = deps.clock.now()
  const effectiveQuota = await resolveEffectiveQuotaSnapshot(deps, guestAccount, now)
  if (guestAccount.guestDeviceKey && deps.accounts.setDeviceQuotaAtLeast) {
    await deps.accounts.setDeviceQuotaAtLeast(
      guestAccount.guestDeviceKey,
      effectiveQuota.month,
      effectiveQuota.usedBytes,
      now,
    )
  }

  let createdInAuth = false
  if (deps.identity.ensureGoogleUser) {
    try {
      const ensured = await deps.identity.ensureGoogleUser({
        uid: guestAccount.id,
        email,
        googleSub: identity.sub,
        requireUnused: true,
      })
      createdInAuth = ensured.createdInAuth
    } catch (error) {
      if (error instanceof DuplicateEmail || error instanceof GoogleProviderConflict) {
        return { error: 'email_taken' as const }
      }
      throw error
    }
  }

  try {
    await deps.accounts.update(guestAccount.id, {
      email,
      googleSub: identity.sub,
      hasPassword: false,
      isGuest: false,
      freeQuotaMonth: effectiveQuota.month,
      freeQuotaUsedBytes: effectiveQuota.usedBytes,
      guestDeviceKey: '',
    })
  } catch (error) {
    if (createdInAuth) {
      await deps.identity.remove(guestAccount.id)
    }
    if (error instanceof DuplicateEmail) {
      return { error: 'email_taken' as const }
    }
    throw error
  }
  const updated: Account = {
    ...guestAccount,
    email,
    googleSub: identity.sub,
    hasPassword: false,
    isGuest: false,
    freeQuotaMonth: effectiveQuota.month,
    freeQuotaUsedBytes: effectiveQuota.usedBytes,
    guestDeviceKey: '',
  }
  return { token: sessionToken, account: publicAccount(updated), quota: effectiveQuota }
}
