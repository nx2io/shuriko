import { type App, cert, deleteApp, getApps, initializeApp } from 'firebase-admin/app'
import { type Firestore, getFirestore } from 'firebase-admin/firestore'

import type { ServiceAccount } from './google'

export const FIREBASE_APP_NAME = 'vpn-api'

/**
 * Initializes the firebase-admin app for this process. Firestore, Auth, App Check, and Remote
 * Config all hang off this one credential. Reuses an existing app so a hot reload does not throw on
 * a duplicate name.
 */
export function initializeFirebase(account: ServiceAccount, projectId: string): App {
  const existing = getApps().find((app) => app.name === FIREBASE_APP_NAME)
  if (existing) {
    return existing
  }
  return initializeApp(
    {
      credential: cert({
        projectId,
        clientEmail: account.clientEmail,
        privateKey: account.privateKey,
      }),
      projectId,
    },
    FIREBASE_APP_NAME,
  )
}

/**
 * Re-establishes a fresh Firestore database client if the underlying gRPC transport or app
 * connection was closed or terminated.
 */
export async function reconnectFirestore(
  account: ServiceAccount,
  projectId: string,
): Promise<Firestore> {
  const existing = getApps().find((app) => app.name === FIREBASE_APP_NAME)
  if (existing) {
    try {
      const db = getFirestore(existing)
      await db.terminate().catch(() => {})
    } catch {
      // Ignore termination errors on an already-closed Firestore instance.
    }
    try {
      await deleteApp(existing)
    } catch {
      // Ignore app deletion errors if already removed.
    }
  }
  const freshApp = initializeFirebase(account, projectId)
  return getFirestore(freshApp)
}
