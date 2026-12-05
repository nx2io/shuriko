import type { ApiDeps } from '../deps'
import type { Account } from '../infra/store'
import { isGuestAccount } from './access'

export type QuotaSnapshot = {
  month: string
  usedBytes: number
  limitBytes: number
  remainingBytes: number
  resetsAt: number
  exceeded: boolean
  unlimited: boolean
}

export function utcMonthKey(nowMs: number): string {
  const date = new Date(nowMs)
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  return `${year}-${month}`
}

export function nextUtcMonthStartMs(nowMs: number): number {
  const date = new Date(nowMs)
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1, 0, 0, 0, 0)
}

export function effectiveQuotaUsedBytes(account: Account, nowMs: number): number {
  const month = utcMonthKey(nowMs)
  if (account.freeQuotaMonth !== month) {
    return 0
  }
  return Math.max(0, Math.floor(account.freeQuotaUsedBytes ?? 0))
}

export function buildQuotaSnapshotFromUsed(
  account: Account,
  usedBytes: number,
  limitBytes: number,
  nowMs: number,
): QuotaSnapshot {
  const isPaidActive =
    account.plan === 'paid' && (account.accessExpiresAt === null || account.accessExpiresAt > nowMs)
  const month = utcMonthKey(nowMs)
  const safeUsed = Math.max(0, Math.floor(usedBytes))
  const safeLimit = Math.max(1, Math.floor(limitBytes))
  const remainingBytes = isPaidActive ? safeLimit : Math.max(0, safeLimit - safeUsed)
  return {
    month,
    usedBytes: safeUsed,
    limitBytes: safeLimit,
    remainingBytes,
    resetsAt: nextUtcMonthStartMs(nowMs),
    exceeded: !isPaidActive && safeUsed >= safeLimit,
    unlimited: isPaidActive,
  }
}

export function buildQuotaSnapshot(
  account: Account,
  limitBytes: number,
  nowMs: number,
): QuotaSnapshot {
  return buildQuotaSnapshotFromUsed(
    account,
    effectiveQuotaUsedBytes(account, nowMs),
    limitBytes,
    nowMs,
  )
}

/**
 * Resolves the authoritative server-side monthly quota snapshot for an account. For guest accounts
 * linked to a device key, merges the persistent monthly device quota ledger so logout, deletion, or
 * app data wipes never reset monthly free bandwidth.
 */
export async function resolveEffectiveQuotaSnapshot(
  deps: ApiDeps,
  account: Account,
  nowMs: number = deps.clock.now(),
): Promise<QuotaSnapshot> {
  const limits = await deps.limits.get()
  const accountUsed = effectiveQuotaUsedBytes(account, nowMs)
  let effectiveUsed = accountUsed

  if (
    isGuestAccount(account) &&
    account.guestDeviceKey &&
    account.guestDeviceKey.length > 0 &&
    deps.accounts.getDeviceQuota
  ) {
    const month = utcMonthKey(nowMs)
    const deviceRecord = await deps.accounts.getDeviceQuota(account.guestDeviceKey, month)
    if (deviceRecord) {
      effectiveUsed = Math.max(effectiveUsed, deviceRecord.usedBytes)
    }
  }

  return buildQuotaSnapshotFromUsed(account, effectiveUsed, limits.freeMonthlyQuotaBytes, nowMs)
}
