// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 KYRAZO LLC and contributors
// Additional terms under AGPL section 7 apply. See ADDITIONAL_TERMS.md.
/**
 * Counts unused guest accounts and old device usage records. Deletes them only with --delete.
 * Needs GOOGLE_SERVICE_ACCOUNT and FIREBASE_PROJECT_ID, the same values the API uses.
 */
import { getFirestore } from 'firebase-admin/firestore'

import { initializeFirebase } from '../src/infra/firebase'
import { readServiceAccount } from '../src/infra/google'
import { cleanUpUnusedRecords, UNUSED_GUEST_MONTHS } from '../src/modules/accounts/cleanup.service'

const args = process.argv.slice(2)
const unknown = args.filter((arg) => arg !== '--delete')
if (unknown.length > 0) {
  console.error(`Unknown option: ${unknown.join(' ')}. The only option is --delete.`)
  process.exit(1)
}
const apply = args.includes('--delete')

const projectId = (process.env.FIREBASE_PROJECT_ID ?? process.env.FIRESTORE_PROJECT_ID)?.trim()
const credentials = process.env.GOOGLE_SERVICE_ACCOUNT?.trim()
if (!projectId || !credentials) {
  console.error('GOOGLE_SERVICE_ACCOUNT and FIREBASE_PROJECT_ID are required.')
  process.exit(1)
}

const app = initializeFirebase(await readServiceAccount(credentials), projectId)
const report = await cleanUpUnusedRecords(getFirestore(app), { nowMs: Date.now(), apply })

console.log(`Project: ${projectId}`)
console.log(`Guest accounts checked: ${report.guestsChecked}`)
console.log(`Not used for ${UNUSED_GUEST_MONTHS} months: ${report.unusedGuests}`)
console.log(`Device usage records from past months: ${report.pastDeviceRecords}`)
console.log(`Current device records with an old time field: ${report.deviceRecordsWithTime}`)
if (apply) {
  console.log(`Deleted guest accounts: ${report.deletedGuests}`)
  console.log(`Deleted device records: ${report.deletedDeviceRecords}`)
  console.log(`Cleared time fields: ${report.clearedDeviceTimes}`)
  console.log(`Left alone because they changed during the run: ${report.skipped}`)
} else {
  console.log('Nothing was deleted. Run again with --delete to delete.')
}
process.exit(0)
