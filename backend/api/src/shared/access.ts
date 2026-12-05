import { createHmac } from 'node:crypto'

import type { ApiDeps } from '../deps'
import type { Account, Kv } from '../infra/store'
import { bearer, clientBucket, type Status } from './http'

const SESSION_PREFIX = 'session:'
export const AD_RENEWAL_LEAD_MS = 15 * 60 * 1000
export const DEVICE_ID_HEX_PATTERN = /^[a-f0-9]{32,128}$/i

export function accountIsActive(account: Account, now: number): boolean {
  return account.accessExpiresAt !== null && account.accessExpiresAt > now
}

/**
 * Blocks rewarded ad nonces and free token grants when an account is actively paid or has more than
 * 15 minutes remaining on its current free 6-hour window. Allows renewal during the final 15
 * minutes (matching client WARN_SOON).
 */
export function accountBlocksAdRenewal(account: Account, now: number): boolean {
  if (account.accessExpiresAt === null || account.accessExpiresAt <= now) {
    return false
  }
  if (account.plan === 'paid') {
    return true
  }
  return account.accessExpiresAt - now > AD_RENEWAL_LEAD_MS
}

export function isGuestAccount(account: Account): boolean {
  return account.isGuest === true || account.email.trim().length === 0
}

export function accountHasPassword(account: Account): boolean {
  if (isGuestAccount(account)) {
    return false
  }
  if (typeof account.hasPassword === 'boolean') {
    return account.hasPassword
  }
  return true
}

export function publicAccount(account: Account) {
  return {
    id: account.id,
    email: account.email,
    plan: account.plan,
    accessExpiresAt: account.accessExpiresAt,
    isGuest: isGuestAccount(account),
    hasPassword: accountHasPassword(account),
    googleLinked: Boolean(account.googleSub && account.googleSub.length > 0),
  }
}

export async function rateLimited(
  kv: Kv,
  key: string,
  max: number,
  windowSeconds: number,
): Promise<boolean> {
  return (await kv.incr(key, windowSeconds)) > max
}

export function isAndroidClient(request: Request): boolean {
  return (request.headers.get('x-client-platform') ?? '').trim().toLowerCase() === 'android'
}

/**
 * Enforces Play Integrity (Firebase App Check) + device binding on Android guest flows in
 * production while allowing development/emulator builds and Desktop/iOS clients.
 */
export function requiresStrictGuestAttestation(deps: ApiDeps, request: Request): boolean {
  return deps.config.appEnv === 'production' && isAndroidClient(request)
}

/**
 * Computes a server-salted HMAC-SHA256 key from a client-hashed device identifier so raw device
 * identifiers never reach persistence and stored keys cannot be correlated across deployments.
 */
export function hashDeviceQuotaKey(deviceId: string, salt: string): string {
  return createHmac('sha256', salt).update(deviceId.trim().toLowerCase()).digest('hex')
}

export async function allowAppCheck(
  deps: ApiDeps,
  request: Request,
  set: Status,
  options?: { strict?: boolean },
): Promise<boolean> {
  const ok = await deps.appCheck.verify(request.headers.get('x-firebase-appcheck'), options)
  if (!ok) {
    set.status = 401
  }
  return ok
}

export async function sessionFrom(deps: ApiDeps, request: Request) {
  const token = bearer(request.headers.get('authorization'))
  if (!token) {
    return null
  }
  const accountId = await deps.kv.get(`${SESSION_PREFIX}${token}`)
  if (!accountId) {
    return null
  }
  const account = await deps.accounts.findById(accountId)
  if (!account) {
    return null
  }
  return { token, account }
}

export function clientHash(request: Request, salt: string): string {
  return clientBucket(request, salt)
}

export { SESSION_PREFIX }
