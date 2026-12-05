import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

export const WAITLIST_COLLECTION = 'waitlist'
export const DELETION_REQUESTS_COLLECTION = 'deletion_requests'
export const FIREBASE_WAITLIST_APP_NAME = 'shuriko-waitlist'

const ALLOWED_PLATFORMS = new Set(['Android', 'iOS', 'Linux', 'macOS', 'Windows'])
const ALLOWED_DELETION_SCOPES = new Set(['account', 'waitlist', 'both'])

let firebaseAdminCache = null

async function loadFirebaseAdmin() {
  if (firebaseAdminCache) return firebaseAdminCache
  const [appMod, firestoreMod] = await Promise.all([
    import('firebase-admin/app'),
    import('firebase-admin/firestore'),
  ])
  firebaseAdminCache = {
    applicationDefault: appMod.applicationDefault,
    cert: appMod.cert,
    getApps: appMod.getApps,
    initializeApp: appMod.initializeApp,
    getFirestore: firestoreMod.getFirestore,
    Timestamp: firestoreMod.Timestamp,
  }
  return firebaseAdminCache
}

export function normalizeEmail(rawEmail) {
  return String(rawEmail || '')
    .trim()
    .toLowerCase()
}

export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254
}

export function emailToDocId(email) {
  return createHash('sha256').update(normalizeEmail(email)).digest('hex')
}

export function emailToPassId(email) {
  const hashHex = emailToDocId(email).slice(0, 8).toUpperCase()
  return `SHK-${hashHex}`
}

export function emailToDeletionTicketId(email) {
  const hashHex = createHash('sha256')
    .update(`deletion:${normalizeEmail(email)}`)
    .digest('hex')
    .slice(0, 8)
    .toUpperCase()
  return `DEL-${hashHex}`
}

export function sanitizeWaitlistInput(payload = {}) {
  const email = normalizeEmail(payload.email)
  if (!isValidEmail(email)) {
    const err = new Error('Please enter a valid email address.')
    err.statusCode = 400
    throw err
  }

  const rawName = String(payload.name || '')
    .trim()
    .slice(0, 80)
  const rawX = String(payload.xUsername || '')
    .trim()
    .slice(0, 40)
  const normalizedX = rawX ? (rawX.startsWith('@') ? rawX : `@${rawX}`) : ''

  const rawPlatform = String(payload.platform || 'Android').trim()
  const platform = ALLOWED_PLATFORMS.has(rawPlatform) ? rawPlatform : 'Android'

  const preferredServer = String(payload.preferredServer || 'ch-zrh-01')
    .trim()
    .slice(0, 32)

  const planInterest = payload.planInterest === 'pro' ? 'pro' : 'free'

  return {
    email,
    name: rawName,
    xUsername: normalizedX,
    platform,
    preferredServer: preferredServer || 'ch-zrh-01',
    planInterest,
  }
}

export function sanitizeDeletionInput(payload = {}) {
  const email = normalizeEmail(payload.email)
  if (!isValidEmail(email)) {
    const err = new Error('Please enter the valid email address associated with your account.')
    err.statusCode = 400
    throw err
  }

  const rawScope = String(payload.scope || 'both')
    .trim()
    .toLowerCase()
  const scope = ALLOWED_DELETION_SCOPES.has(rawScope) ? rawScope : 'both'
  const reason = String(payload.reason || '')
    .trim()
    .slice(0, 500)

  return {
    email,
    scope,
    reason,
  }
}

export function parseServiceAccountJson(text) {
  const parsed = JSON.parse(text)
  const clientEmail = parsed.clientEmail ?? parsed.client_email
  const privateKey = parsed.privateKey ?? parsed.private_key
  const projectId = parsed.projectId ?? parsed.project_id
  if (typeof clientEmail !== 'string' || typeof privateKey !== 'string') {
    throw new Error('Service account JSON is missing client_email or private_key')
  }
  return {
    clientEmail,
    privateKey,
    projectId: typeof projectId === 'string' ? projectId : undefined,
  }
}

function discoverServiceAccountText(env = process.env) {
  const rawEnv = env.GOOGLE_SERVICE_ACCOUNT || env.FIREBASE_SERVICE_ACCOUNT_JSON
  if (rawEnv) {
    const trimmed = rawEnv.trim()
    if (trimmed.startsWith('{')) {
      return trimmed
    }
    if (existsSync(trimmed)) {
      return readFileSync(trimmed, 'utf8')
    }
  }

  const candidateDirs = [process.cwd(), resolve(process.cwd(), '../..'), '/app']

  for (const dir of candidateDirs) {
    try {
      if (!existsSync(dir)) continue
      const files = readdirSync(dir)
      const match = files.find((f) => f.includes('firebase-adminsdk') && f.endsWith('.json'))
      if (match) {
        return readFileSync(join(dir, match), 'utf8')
      }
    } catch {
      // Ignore unreadable directories
    }
  }

  return null
}

export async function initFirebaseFirestore(env = process.env) {
  const saText = discoverServiceAccountText(env)
  const envProjectId = env.FIREBASE_PROJECT_ID || env.FIRESTORE_PROJECT_ID || env.GCLOUD_PROJECT

  if (!saText && !env.GOOGLE_APPLICATION_CREDENTIALS) {
    return null
  }

  const { applicationDefault, cert, getApps, initializeApp, getFirestore, Timestamp } =
    await loadFirebaseAdmin()

  const existing = getApps().find((a) => a.name === FIREBASE_WAITLIST_APP_NAME)
  if (existing) {
    return { db: getFirestore(existing), Timestamp }
  }

  if (saText) {
    const account = parseServiceAccountJson(saText)
    const projectId = envProjectId || account.projectId || 'your-firebase-project'
    const app = initializeApp(
      {
        credential: cert({
          projectId,
          clientEmail: account.clientEmail,
          privateKey: account.privateKey,
        }),
        projectId,
      },
      FIREBASE_WAITLIST_APP_NAME,
    )
    return { db: getFirestore(app), Timestamp }
  }

  const app = initializeApp(
    {
      credential: applicationDefault(),
      projectId: envProjectId || 'your-firebase-project',
    },
    FIREBASE_WAITLIST_APP_NAME,
  )
  return { db: getFirestore(app), Timestamp }
}

function toIsoString(val) {
  if (!val) return new Date().toISOString()
  if (typeof val === 'string') return val
  if (val instanceof Date) return val.toISOString()
  if (typeof val.toDate === 'function') return val.toDate().toISOString()
  if (typeof val.toMillis === 'function') return new Date(val.toMillis()).toISOString()
  return new Date().toISOString()
}

export class FirestoreWaitlistStore {
  constructor(
    db,
    collectionName = WAITLIST_COLLECTION,
    timestampClass = null,
    deletionCollectionName = DELETION_REQUESTS_COLLECTION,
  ) {
    this.db = db
    this.collectionName = collectionName
    this.deletionCollectionName = deletionCollectionName
    this.timestampClass = timestampClass
    this.mode = 'firestore'
  }

  collection() {
    return this.db.collection(this.collectionName)
  }

  deletionCollection() {
    return this.db.collection(this.deletionCollectionName)
  }

  async register(rawPayload) {
    const clean = sanitizeWaitlistInput(rawPayload)
    const docId = emailToDocId(clean.email)
    const passId = emailToPassId(clean.email)
    const docRef = this.collection().doc(docId)

    let alreadyRegistered = false
    let record = null

    await this.db.runTransaction(async (tx) => {
      const snap = await tx.get(docRef)
      if (snap.exists) {
        alreadyRegistered = true
        return
      }

      const nowMs = Date.now()
      const createdAtIso = new Date(nowMs).toISOString()
      const createdAtVal =
        this.timestampClass && typeof this.timestampClass.fromMillis === 'function'
          ? this.timestampClass.fromMillis(nowMs)
          : new Date(nowMs)

      const docData = {
        passId,
        email: clean.email,
        name: clean.name,
        xUsername: clean.xUsername,
        platform: clean.platform,
        preferredServer: clean.preferredServer,
        planInterest: clean.planInterest,
        source: 'web-waitlist',
        createdAt: createdAtVal,
      }
      tx.set(docRef, docData)
      record = {
        passId,
        email: clean.email,
        name: clean.name,
        xUsername: clean.xUsername,
        platform: clean.platform,
        preferredServer: clean.preferredServer,
        planInterest: clean.planInterest,
        createdAtIso,
      }
    })

    const count = await this.count()
    if (alreadyRegistered) {
      return {
        ok: true,
        alreadyRegistered: true,
        storage: 'firestore',
        count,
      }
    }
    return {
      ok: true,
      id: record.passId,
      alreadyRegistered: false,
      storage: 'firestore',
      count,
      record,
    }
  }

  async requestDeletion(rawPayload) {
    const clean = sanitizeDeletionInput(rawPayload)
    const docId = emailToDocId(clean.email)
    const ticketId = emailToDeletionTicketId(clean.email)
    const nowMs = Date.now()
    const createdAtIso = new Date(nowMs).toISOString()
    const createdAtVal =
      this.timestampClass && typeof this.timestampClass.fromMillis === 'function'
        ? this.timestampClass.fromMillis(nowMs)
        : new Date(nowMs)

    let waitlistRemoved = false
    const waitlistRef = this.collection().doc(docId)
    const deletionRef = this.deletionCollection().doc(docId)

    const status = 'received'
    const accountDeleted = false

    await this.db.runTransaction(async (tx) => {
      if (clean.scope === 'waitlist' || clean.scope === 'both') {
        const snap = await tx.get(waitlistRef)
        if (snap && snap.exists) {
          waitlistRemoved = true
          if (typeof tx.delete === 'function') {
            tx.delete(waitlistRef)
          }
        }
      }
      tx.set(deletionRef, {
        ticketId,
        email: clean.email,
        accountId: null,
        scope: clean.scope,
        reason: clean.reason,
        waitlistRemoved,
        accountDeleted,
        status,
        source: 'web-compliance-portal',
        createdAt: createdAtVal,
      })
    })

    const record = {
      ticketId,
      email: clean.email,
      scope: clean.scope,
      reason: clean.reason,
      waitlistRemoved,
      accountDeleted,
      status,
      createdAtIso,
    }

    return {
      ok: true,
      ticketId,
      status,
      accountDeleted,
      storage: 'firestore',
      waitlistRemoved,
      record,
    }
  }

  async count() {
    const col = this.collection()
    if (typeof col.count === 'function') {
      const agg = await col.count().get()
      const data = typeof agg.data === 'function' ? agg.data() : null
      if (data && typeof data.count === 'number') {
        return data.count
      }
    }
    const snap = await col.limit(1000).get()
    return snap.size ?? (Array.isArray(snap.docs) ? snap.docs.length : 0)
  }
}

export class MemoryWaitlistStore {
  constructor(seedEntries = []) {
    this.entries = new Map()
    this.deletionRequests = new Map()
    this.mode = 'memory'
    for (const item of seedEntries) {
      const clean = sanitizeWaitlistInput(item)
      const docId = emailToDocId(clean.email)
      this.entries.set(docId, {
        passId: emailToPassId(clean.email),
        ...clean,
        createdAtIso: new Date().toISOString(),
      })
    }
  }

  async register(rawPayload) {
    const clean = sanitizeWaitlistInput(rawPayload)
    const docId = emailToDocId(clean.email)
    const existing = this.entries.get(docId)

    if (existing) {
      return {
        ok: true,
        alreadyRegistered: true,
        storage: 'memory',
        count: this.entries.size,
      }
    }

    const record = {
      passId: emailToPassId(clean.email),
      email: clean.email,
      name: clean.name,
      xUsername: clean.xUsername,
      platform: clean.platform,
      preferredServer: clean.preferredServer,
      planInterest: clean.planInterest,
      createdAtIso: new Date().toISOString(),
    }
    this.entries.set(docId, record)

    return {
      ok: true,
      id: record.passId,
      alreadyRegistered: false,
      storage: 'memory',
      count: this.entries.size,
      record,
    }
  }

  async requestDeletion(rawPayload) {
    const clean = sanitizeDeletionInput(rawPayload)
    const docId = emailToDocId(clean.email)
    const ticketId = emailToDeletionTicketId(clean.email)

    let waitlistRemoved = false
    if (clean.scope === 'waitlist' || clean.scope === 'both') {
      if (this.entries.has(docId)) {
        this.entries.delete(docId)
        waitlistRemoved = true
      }
    }

    const status = 'received'
    const accountDeleted = false

    const record = {
      ticketId,
      email: clean.email,
      accountId: null,
      scope: clean.scope,
      reason: clean.reason,
      waitlistRemoved,
      accountDeleted,
      status,
      createdAtIso: new Date().toISOString(),
    }
    this.deletionRequests.set(docId, record)

    return {
      ok: true,
      ticketId,
      status,
      accountDeleted,
      storage: 'memory',
      waitlistRemoved,
      record,
    }
  }

  async count() {
    return this.entries.size
  }
}

export function createWaitlistStore(options = {}) {
  if (options.store) {
    return options.store
  }
  if (options.db) {
    return new FirestoreWaitlistStore(
      options.db,
      options.collectionName || WAITLIST_COLLECTION,
      options.timestampClass || null,
      options.deletionCollectionName || DELETION_REQUESTS_COLLECTION,
    )
  }

  const fallbackStore = new MemoryWaitlistStore()
  let resolvedStorePromise = null

  async function getBackingStore() {
    if (!resolvedStorePromise) {
      resolvedStorePromise = (async () => {
        try {
          const initialized = await initFirebaseFirestore(options.env || process.env)
          if (initialized && initialized.db) {
            return new FirestoreWaitlistStore(
              initialized.db,
              options.collectionName || WAITLIST_COLLECTION,
              initialized.Timestamp,
              options.deletionCollectionName || DELETION_REQUESTS_COLLECTION,
            )
          }
        } catch (err) {
          console.warn('[Shuriko Waitlist] Using in-memory waitlist store:', err?.message)
        }
        return fallbackStore
      })()
    }
    return resolvedStorePromise
  }

  return {
    get mode() {
      return 'auto'
    },
    async register(payload) {
      const store = await getBackingStore()
      return store.register(payload)
    },
    async requestDeletion(payload) {
      const store = await getBackingStore()
      return store.requestDeletion(payload)
    },
    async count() {
      const store = await getBackingStore()
      return store.count()
    },
  }
}
