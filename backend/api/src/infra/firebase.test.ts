// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, describe, expect, test } from 'bun:test'
import { exportPrivateKeyPem } from '@vpn/token'
import { loadTestSigningKey } from '@vpn/token/test-key'
import { deleteApp, getApps } from 'firebase-admin/app'

import { FIREBASE_APP_NAME, initializeFirebase, reconnectFirestore } from './firebase'

describe('infra/firebase', () => {
  afterEach(async () => {
    const existing = getApps().find((app) => app.name === FIREBASE_APP_NAME)
    if (existing) {
      await deleteApp(existing).catch(() => {})
    }
  })

  test('initializeFirebase reuses singleton app and reconnectFirestore tears down and re-initializes', async () => {
    const { privateKey } = await loadTestSigningKey()
    const account = {
      projectId: 'vpn-test-proj',
      clientEmail: 'api@vpn-test-proj.iam.gserviceaccount.com',
      privateKey: await exportPrivateKeyPem(privateKey),
    }

    const app1 = initializeFirebase(account, 'vpn-test-proj')
    const app2 = initializeFirebase(account, 'vpn-test-proj')
    expect(app1).toBe(app2)
    expect(app1.name).toBe(FIREBASE_APP_NAME)

    const db = await reconnectFirestore(account, 'vpn-test-proj')
    expect(db).toBeDefined()
    const app3 = getApps().find((app) => app.name === FIREBASE_APP_NAME)
    expect(app3).toBeDefined()
    expect(app3).not.toBe(app1)
  })
})
