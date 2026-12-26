// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 KYRAZO LLC and contributors
// Additional terms under AGPL section 7 apply. See ADDITIONAL_TERMS.md.
import {
  type DocumentData,
  FieldPath,
  FieldValue,
  type Firestore,
  type QueryDocumentSnapshot,
} from 'firebase-admin/firestore'

import { documentToAccount } from '../../infra/firestore'
import { nextUtcMonthStartMs, utcMonthKey } from '../../shared/quota'

export const UNUSED_GUEST_MONTHS = 3

const PAGE_SIZE = 500
const WRITE_CONCURRENCY = 20
const FAILED_PRECONDITION = 9
const MONTH_KEY = /^\d{4}-(0[1-9]|1[0-2])$/

export type CleanupReport = {
  guestsChecked: number
  unusedGuests: number
  pastDeviceRecords: number
  deviceRecordsWithTime: number
  deletedGuests: number
  deletedDeviceRecords: number
  clearedDeviceTimes: number
  /** Changed between the read and the write, so the record was left alone. */
  skipped: number
}

/** The same day three months earlier, or the last day of that month when it is shorter. */
export function unusedGuestCutoffMs(nowMs: number): number {
  const now = new Date(nowMs)
  const month = now.getUTCMonth() - UNUSED_GUEST_MONTHS
  const lastDay = new Date(Date.UTC(now.getUTCFullYear(), month + 1, 0)).getUTCDate()
  return Date.UTC(
    now.getUTCFullYear(),
    month,
    Math.min(now.getUTCDate(), lastDay),
    now.getUTCHours(),
    now.getUTCMinutes(),
    now.getUTCSeconds(),
  )
}

/**
 * True only for a free guest that has no sign-in method, no store entitlement now or in the past,
 * and no sign of use since [cutoffMs]. Anything unclear counts as in use.
 */
export function isUnusedGuest(
  id: string,
  data: Record<string, unknown>,
  updateTimeMs: number,
  cutoffMs: number,
): boolean {
  const account = documentToAccount(id, data)
  if (account.isGuest !== true || account.email.trim().length > 0) return false
  if (account.googleSub || account.passwordHash || account.hasPassword === true) return false
  if (data.plan !== 'free') return false
  // A store that reported an expired or cancelled subscription leaves its key here as null.
  const stores = data.providerExpiresAt
  if (stores === null || typeof stores !== 'object' || Object.keys(stores).length > 0) return false
  if (account.accessExpiresAt !== null) return false
  if (account.createdAt <= 0 || account.createdAt >= cutoffMs) return false
  if (!Number.isFinite(updateTimeMs) || updateTimeMs >= cutoffMs) return false
  if (account.freeQuotaMonth !== undefined) {
    if (!MONTH_KEY.test(account.freeQuotaMonth)) return false
    const monthEndMs = nextUtcMonthStartMs(Date.parse(`${account.freeQuotaMonth}-01T00:00:00Z`))
    if (monthEndMs > cutoffMs) return false
  }
  return true
}

export async function cleanUpUnusedRecords(
  db: Firestore,
  options: { nowMs: number; apply: boolean },
): Promise<CleanupReport> {
  const { nowMs, apply } = options
  const cutoffMs = unusedGuestCutoffMs(nowMs)
  const currentMonth = utcMonthKey(nowMs)
  const report: CleanupReport = {
    guestsChecked: 0,
    unusedGuests: 0,
    pastDeviceRecords: 0,
    deviceRecordsWithTime: 0,
    deletedGuests: 0,
    deletedDeviceRecords: 0,
    clearedDeviceTimes: 0,
    skipped: 0,
  }

  const write = async (
    documents: QueryDocumentSnapshot[],
    run: (document: QueryDocumentSnapshot) => Promise<unknown>,
  ): Promise<number> => {
    let done = 0
    for (let i = 0; i < documents.length; i += WRITE_CONCURRENCY) {
      await Promise.all(
        documents.slice(i, i + WRITE_CONCURRENCY).map(async (document) => {
          try {
            await run(document)
            done += 1
          } catch (error) {
            if ((error as { code?: unknown }).code !== FAILED_PRECONDITION) throw error
            report.skipped += 1
          }
        }),
      )
    }
    return done
  }

  // The precondition makes a write fail when the record changed after it was read.
  const remove = (document: QueryDocumentSnapshot) =>
    document.ref.delete({ lastUpdateTime: document.updateTime })

  await forEachPage(db, 'accounts', 'isGuest', async (page) => {
    const guests = page.filter((document) => document.get('isGuest') === true)
    const unused = guests.filter((document) =>
      isUnusedGuest(document.id, document.data(), document.updateTime.toMillis(), cutoffMs),
    )
    report.guestsChecked += guests.length
    report.unusedGuests += unused.length
    if (apply) report.deletedGuests += await write(unused, remove)
  })

  await forEachPage(db, 'device_quotas', null, async (page) => {
    const past = page.filter((document) => {
      const month = document.id.slice(0, 7)
      return MONTH_KEY.test(month) && month < currentMonth
    })
    const timed = page.filter(
      (document) => !past.includes(document) && document.get('updatedAt') !== undefined,
    )
    report.pastDeviceRecords += past.length
    report.deviceRecordsWithTime += timed.length
    if (apply) {
      report.deletedDeviceRecords += await write(past, remove)
      report.clearedDeviceTimes += await write(timed, (document) =>
        document.ref.update(
          { updatedAt: FieldValue.delete() },
          { lastUpdateTime: document.updateTime },
        ),
      )
    }
  })

  return report
}

async function forEachPage(
  db: Firestore,
  collection: string,
  onlyWhereTrue: string | null,
  handle: (page: QueryDocumentSnapshot[]) => Promise<void>,
): Promise<void> {
  let query = db.collection(collection).orderBy(FieldPath.documentId()).limit(PAGE_SIZE)
  if (onlyWhereTrue) query = query.where(onlyWhereTrue, '==', true)
  let last: QueryDocumentSnapshot<DocumentData> | null = null
  for (;;) {
    const snapshot = await (last ? query.startAfter(last) : query).get()
    if (snapshot.empty) return
    last = snapshot.docs[snapshot.docs.length - 1]
    await handle(snapshot.docs)
    if (snapshot.size < PAGE_SIZE) return
  }
}
