import { type Firestore, Timestamp } from 'firebase-admin/firestore'

import { Logger } from '../shared/log'
import {
  type Account,
  type AccountPatch,
  type AccountStore,
  type DeletionRequestRecord,
  type DeviceQuotaRecord,
  DuplicateEmail,
  isBillingAccountToken,
  type ProviderExpiresAt,
} from './store'

const COLLECTION = 'accounts'
const DELETION_REQUESTS_COLLECTION = 'deletion_requests'
const DEVICE_QUOTAS_COLLECTION = 'device_quotas'
const DEFAULT_BASE_DELAY_MS = 100
const DEFAULT_MAX_BACKOFF_RETRIES = 5

export type FirestoreAccountsOptions = {
  log?: Logger
  reconnectDb?: () => Firestore | Promise<Firestore>
  /** Base delay in ms for exponential backoff retries after the first immediate reconnect. */
  baseDelayMs?: number
  /** Number of exponential backoff retry attempts after the 1 immediate reconnect (default: 5). */
  maxBackoffRetries?: number
}

function errorSummary(error: unknown): string {
  if (error instanceof Error) {
    return error.message || error.name
  }
  return String(error ?? 'unknown_error')
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve()
  }
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function isNonRetryableError(error: unknown): boolean {
  return error instanceof DuplicateEmail
}

/** Only entitlement fields ever reach Firestore. A purchase token never does. */
export function accountToDocument(account: Account): Record<string, unknown> {
  const doc: Record<string, unknown> = {
    email: account.email,
    passwordHash: account.passwordHash,
    plan: account.plan,
    accessExpiresAt:
      account.accessExpiresAt === null ? null : Timestamp.fromMillis(account.accessExpiresAt),
    billingAccountToken: account.billingAccountToken,
    providerExpiresAt: account.providerExpiresAt,
    createdAt: Timestamp.fromMillis(account.createdAt),
  }
  if (account.isGuest !== undefined) {
    doc.isGuest = account.isGuest
  }
  if (account.hasPassword !== undefined) {
    doc.hasPassword = account.hasPassword
  }
  if (account.googleSub !== undefined && account.googleSub.length > 0) {
    doc.googleSub = account.googleSub
  }
  if (account.freeQuotaMonth !== undefined) {
    doc.freeQuotaMonth = account.freeQuotaMonth
  }
  if (account.freeQuotaUsedBytes !== undefined) {
    doc.freeQuotaUsedBytes = account.freeQuotaUsedBytes
  }
  if (account.guestDeviceKey !== undefined && account.guestDeviceKey.length > 0) {
    doc.guestDeviceKey = account.guestDeviceKey
  }
  return doc
}

export function documentToAccount(id: string, data: Record<string, unknown>): Account {
  const account: Account = {
    id,
    email: typeof data.email === 'string' ? data.email : '',
    passwordHash: typeof data.passwordHash === 'string' ? data.passwordHash : null,
    plan: data.plan === 'paid' ? 'paid' : 'free',
    accessExpiresAt: toMillis(data.accessExpiresAt),
    billingAccountToken: billingToken(data.billingAccountToken),
    providerExpiresAt: providerExpires(data.providerExpiresAt),
    createdAt: toMillis(data.createdAt) ?? 0,
  }
  if (typeof data.isGuest === 'boolean') {
    account.isGuest = data.isGuest
  }
  if (typeof data.hasPassword === 'boolean') {
    account.hasPassword = data.hasPassword
  }
  if (typeof data.googleSub === 'string' && data.googleSub.length > 0) {
    account.googleSub = data.googleSub
  }
  if (typeof data.freeQuotaMonth === 'string' && data.freeQuotaMonth.length > 0) {
    account.freeQuotaMonth = data.freeQuotaMonth
  }
  if (
    typeof data.freeQuotaUsedBytes === 'number' &&
    Number.isFinite(data.freeQuotaUsedBytes) &&
    data.freeQuotaUsedBytes >= 0
  ) {
    account.freeQuotaUsedBytes = Math.floor(data.freeQuotaUsedBytes)
  }
  if (typeof data.guestDeviceKey === 'string' && data.guestDeviceKey.length > 0) {
    account.guestDeviceKey = data.guestDeviceKey
  }
  return account
}

function billingToken(value: unknown): string {
  if (typeof value !== 'string') {
    return ''
  }
  const token = value.toLowerCase()
  return isBillingAccountToken(token) ? token : ''
}

function providerExpires(value: unknown): ProviderExpiresAt {
  if (value === null || typeof value !== 'object') {
    return {}
  }
  const record = value as Record<string, unknown>
  const expires: ProviderExpiresAt = {}
  for (const key of ['stripe', 'play', 'appStore', 'revenuecat'] as const) {
    const entry = record[key]
    if (entry === null) {
      expires[key] = null
    } else if (typeof entry === 'number' && Number.isFinite(entry)) {
      expires[key] = entry
    }
  }
  return expires
}

function toMillis(value: unknown): number | null {
  if (typeof value === 'number') {
    return value
  }
  if (value instanceof Date) {
    return value.getTime()
  }
  if (value !== null && typeof value === 'object' && 'toMillis' in value) {
    const toMillisFn = (value as { toMillis?: unknown }).toMillis
    if (typeof toMillisFn === 'function') {
      return (toMillisFn as () => number).call(value)
    }
  }
  if (typeof value === 'string') {
    const parsed = Date.parse(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function optionalMillis(value: number | null | undefined): Timestamp | null {
  return value === null || value === undefined ? null : Timestamp.fromMillis(value)
}

export class FirestoreAccounts implements AccountStore {
  private db: Firestore
  private readonly log: Logger
  private readonly reconnectDb?: () => Firestore | Promise<Firestore>
  private readonly baseDelayMs: number
  private readonly maxBackoffRetries: number

  constructor(db: Firestore, options: FirestoreAccountsOptions = {}) {
    this.db = db
    this.log = options.log ?? new Logger((line) => console.log(line))
    this.reconnectDb = options.reconnectDb
    this.baseDelayMs = options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS
    this.maxBackoffRetries = options.maxBackoffRetries ?? DEFAULT_MAX_BACKOFF_RETRIES
  }

  private collection() {
    return this.db.collection(COLLECTION)
  }

  private async withReconnect<T>(operation: string, fn: () => Promise<T>): Promise<T> {
    try {
      return await fn()
    } catch (initialError) {
      if (isNonRetryableError(initialError)) {
        throw initialError
      }

      const totalReconnectAttempts = 1 + this.maxBackoffRetries
      let lastError: unknown = initialError

      this.log.info({
        msg: 'firestore_connection_lost',
        provider: 'firestore',
        operation,
        outcome: 'failed',
        err: errorSummary(initialError),
      })

      // 1 immediate reconnect (attempt 1, 0ms delay) + up to maxBackoffRetries with exponential backoff
      for (let attempt = 1; attempt <= totalReconnectAttempts; attempt++) {
        const delayMs = attempt === 1 ? 0 : this.baseDelayMs * 2 ** (attempt - 2)
        if (delayMs > 0) {
          await sleep(delayMs)
        }

        this.log.info({
          msg: 'firestore_reconnect_attempt',
          provider: 'firestore',
          operation,
          outcome: 'reconnecting',
          attempt,
          maxAttempts: totalReconnectAttempts,
          err: errorSummary(lastError),
        })

        try {
          if (this.reconnectDb) {
            this.db = await this.reconnectDb()
          }
          const result = await fn()
          this.log.info({
            msg: 'firestore_reconnected',
            provider: 'firestore',
            operation,
            outcome: 'recovered',
            attempt,
            maxAttempts: totalReconnectAttempts,
          })
          return result
        } catch (retryError) {
          if (isNonRetryableError(retryError)) {
            throw retryError
          }
          lastError = retryError
          this.log.info({
            msg: 'firestore_reconnect_attempt_failed',
            provider: 'firestore',
            operation,
            outcome: 'failed',
            attempt,
            maxAttempts: totalReconnectAttempts,
            err: errorSummary(retryError),
          })
        }
      }

      this.log.info({
        msg: 'firestore_reconnect_exhausted',
        provider: 'firestore',
        operation,
        outcome: 'exhausted',
        attempt: totalReconnectAttempts,
        maxAttempts: totalReconnectAttempts,
        err: errorSummary(lastError),
      })
      throw lastError
    }
  }

  async create(account: Account): Promise<void> {
    const normalizedEmail = account.email.trim().toLowerCase()
    await this.withReconnect('create', async () => {
      const ref = this.collection().doc(account.id)
      await this.db.runTransaction(async (transaction) => {
        if (normalizedEmail.length > 0) {
          const existing = await transaction.get(
            this.collection().where('email', '==', normalizedEmail).limit(1),
          )
          if (!existing.empty) {
            throw new DuplicateEmail()
          }
        }
        transaction.set(ref, accountToDocument({ ...account, email: normalizedEmail }))
      })
    })
  }

  async findById(id: string): Promise<Account | null> {
    return this.withReconnect('find_by_id', async () => {
      const snapshot = await this.collection().doc(id).get()
      return snapshot.exists ? documentToAccount(snapshot.id, snapshot.data() ?? {}) : null
    })
  }

  async findByBillingToken(token: string): Promise<Account | null> {
    const normalized = token.toLowerCase()
    if (!isBillingAccountToken(normalized)) {
      return null
    }
    return this.withReconnect('find_by_billing_token', async () => {
      const snapshot = await this.collection()
        .where('billingAccountToken', '==', normalized)
        .limit(1)
        .get()
      const document = snapshot.docs[0]
      return document ? documentToAccount(document.id, document.data()) : null
    })
  }

  async findByEmail(email: string): Promise<Account | null> {
    const normalizedEmail = email.trim().toLowerCase()
    if (normalizedEmail.length === 0) {
      return null
    }
    return this.withReconnect('find_by_email', async () => {
      const snapshot = await this.collection().where('email', '==', normalizedEmail).limit(1).get()
      const document = snapshot.docs[0]
      return document ? documentToAccount(document.id, document.data()) : null
    })
  }

  async findByGoogleSub(sub: string): Promise<Account | null> {
    const normalized = sub.trim()
    if (normalized.length === 0) {
      return null
    }
    return this.withReconnect('find_by_google_sub', async () => {
      const snapshot = await this.collection().where('googleSub', '==', normalized).limit(1).get()
      const document = snapshot.docs[0]
      return document ? documentToAccount(document.id, document.data()) : null
    })
  }

  async findGuestByDeviceKey(deviceKey: string): Promise<Account | null> {
    const normalized = deviceKey.trim().toLowerCase()
    if (normalized.length === 0) {
      return null
    }
    return this.withReconnect('find_guest_by_device_key', async () => {
      const snapshot = await this.collection()
        .where('guestDeviceKey', '==', normalized)
        .limit(5)
        .get()
      for (const document of snapshot.docs) {
        const account = documentToAccount(document.id, document.data())
        if (account.isGuest === true || account.email.trim().length === 0) {
          return account
        }
      }
      return null
    })
  }

  async update(id: string, patch: AccountPatch): Promise<void> {
    await this.withReconnect('update', async () => {
      const fields: Record<string, unknown> = {}
      if (patch.email !== undefined) {
        const normalizedEmail = patch.email.trim().toLowerCase()
        if (normalizedEmail.length > 0) {
          const existing = await this.collection()
            .where('email', '==', normalizedEmail)
            .limit(1)
            .get()
          const conflict = existing.docs.find((doc) => doc.id !== id)
          if (conflict) {
            throw new DuplicateEmail()
          }
        }
        fields.email = normalizedEmail
      }
      if (patch.isGuest !== undefined) {
        fields.isGuest = patch.isGuest
      }
      if (patch.hasPassword !== undefined) {
        fields.hasPassword = patch.hasPassword
      }
      if (patch.googleSub !== undefined) {
        fields.googleSub = patch.googleSub
      }
      if (patch.plan !== undefined) {
        fields.plan = patch.plan
      }
      if ('accessExpiresAt' in patch) {
        fields.accessExpiresAt = optionalMillis(patch.accessExpiresAt)
      }
      if ('passwordHash' in patch) {
        fields.passwordHash = patch.passwordHash ?? null
      }
      if (patch.billingAccountToken !== undefined) {
        fields.billingAccountToken = patch.billingAccountToken
      }
      if (patch.providerExpiresAt !== undefined) {
        fields.providerExpiresAt = patch.providerExpiresAt
      }
      if (patch.freeQuotaMonth !== undefined) {
        fields.freeQuotaMonth = patch.freeQuotaMonth
      }
      if (patch.freeQuotaUsedBytes !== undefined) {
        fields.freeQuotaUsedBytes = Math.max(0, Math.floor(patch.freeQuotaUsedBytes))
      }
      if (patch.guestDeviceKey !== undefined) {
        fields.guestDeviceKey = patch.guestDeviceKey
      }
      if (Object.keys(fields).length === 0) {
        return
      }
      await this.collection().doc(id).update(fields)
    })
  }

  async incrementFreeQuota(id: string, month: string, deltaBytes: number): Promise<Account | null> {
    const safeDelta = Math.max(0, Math.floor(deltaBytes))
    return this.withReconnect('increment_free_quota', async () => {
      const ref = this.collection().doc(id)
      return this.db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(ref)
        if (!snapshot.exists) {
          return null
        }
        const account = documentToAccount(snapshot.id, snapshot.data() ?? {})
        const baseUsed = account.freeQuotaMonth === month ? (account.freeQuotaUsedBytes ?? 0) : 0
        const nextUsed = baseUsed + safeDelta
        transaction.update(ref, {
          freeQuotaMonth: month,
          freeQuotaUsedBytes: nextUsed,
        })
        return {
          ...account,
          freeQuotaMonth: month,
          freeQuotaUsedBytes: nextUsed,
        }
      })
    })
  }

  async setFreeQuotaAtLeast(
    id: string,
    month: string,
    minUsedBytes: number,
  ): Promise<Account | null> {
    const safeMin = Math.max(0, Math.floor(minUsedBytes))
    return this.withReconnect('set_free_quota_at_least', async () => {
      const ref = this.collection().doc(id)
      return this.db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(ref)
        if (!snapshot.exists) {
          return null
        }
        const account = documentToAccount(snapshot.id, snapshot.data() ?? {})
        const currentUsed = account.freeQuotaMonth === month ? (account.freeQuotaUsedBytes ?? 0) : 0
        const nextUsed = Math.max(currentUsed, safeMin)
        if (account.freeQuotaMonth !== month || (account.freeQuotaUsedBytes ?? 0) !== nextUsed) {
          transaction.update(ref, {
            freeQuotaMonth: month,
            freeQuotaUsedBytes: nextUsed,
          })
        }
        return {
          ...account,
          freeQuotaMonth: month,
          freeQuotaUsedBytes: nextUsed,
        }
      })
    })
  }

  async getDeviceQuota(deviceKey: string, month: string): Promise<DeviceQuotaRecord | null> {
    const normalized = deviceKey.trim().toLowerCase()
    const docId = `${month}:${normalized}`
    return this.withReconnect('get_device_quota', async () => {
      const snapshot = await this.db.collection(DEVICE_QUOTAS_COLLECTION).doc(docId).get()
      if (!snapshot.exists) {
        return null
      }
      const data = snapshot.data() ?? {}
      const usedBytes =
        typeof data.usedBytes === 'number' && Number.isFinite(data.usedBytes) && data.usedBytes >= 0
          ? Math.floor(data.usedBytes)
          : 0
      return {
        deviceKey: normalized,
        month,
        usedBytes,
        updatedAt: toMillis(data.updatedAt) ?? 0,
      }
    })
  }

  async incrementDeviceQuota(
    deviceKey: string,
    month: string,
    deltaBytes: number,
    nowMs: number,
  ): Promise<DeviceQuotaRecord> {
    const normalized = deviceKey.trim().toLowerCase()
    const docId = `${month}:${normalized}`
    const safeDelta = Math.max(0, Math.floor(deltaBytes))
    return this.withReconnect('increment_device_quota', async () => {
      const ref = this.db.collection(DEVICE_QUOTAS_COLLECTION).doc(docId)
      return this.db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(ref)
        const data = snapshot.exists ? (snapshot.data() ?? {}) : {}
        const currentUsed =
          typeof data.usedBytes === 'number' &&
          Number.isFinite(data.usedBytes) &&
          data.usedBytes >= 0
            ? Math.floor(data.usedBytes)
            : 0
        const nextUsed = currentUsed + safeDelta
        transaction.set(
          ref,
          {
            deviceKey: normalized,
            month,
            usedBytes: nextUsed,
            updatedAt: Timestamp.fromMillis(nowMs),
          },
          { merge: true },
        )
        return {
          deviceKey: normalized,
          month,
          usedBytes: nextUsed,
          updatedAt: nowMs,
        }
      })
    })
  }

  async setDeviceQuotaAtLeast(
    deviceKey: string,
    month: string,
    minUsedBytes: number,
    nowMs: number,
  ): Promise<DeviceQuotaRecord> {
    const normalized = deviceKey.trim().toLowerCase()
    const docId = `${month}:${normalized}`
    const safeMin = Math.max(0, Math.floor(minUsedBytes))
    return this.withReconnect('set_device_quota_at_least', async () => {
      const ref = this.db.collection(DEVICE_QUOTAS_COLLECTION).doc(docId)
      return this.db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(ref)
        const data = snapshot.exists ? (snapshot.data() ?? {}) : {}
        const currentUsed =
          typeof data.usedBytes === 'number' &&
          Number.isFinite(data.usedBytes) &&
          data.usedBytes >= 0
            ? Math.floor(data.usedBytes)
            : 0
        const nextUsed = Math.max(currentUsed, safeMin)
        transaction.set(
          ref,
          {
            deviceKey: normalized,
            month,
            usedBytes: nextUsed,
            updatedAt: Timestamp.fromMillis(nowMs),
          },
          { merge: true },
        )
        return {
          deviceKey: normalized,
          month,
          usedBytes: nextUsed,
          updatedAt: nowMs,
        }
      })
    })
  }

  async recordDeletionRequest(request: DeletionRequestRecord): Promise<void> {
    await this.withReconnect('record_deletion_request', async () => {
      await this.db
        .collection(DELETION_REQUESTS_COLLECTION)
        .doc(request.ticketId)
        .set({
          ticketId: request.ticketId,
          email: request.email,
          accountId: request.accountId,
          scope: request.scope,
          reason: request.reason,
          status: 'received',
          createdAt: Timestamp.fromMillis(request.createdAt),
        })
    })
  }

  async delete(id: string): Promise<void> {
    await this.withReconnect('delete', async () => {
      await this.collection().doc(id).delete()
    })
  }

  async values(): Promise<string[]> {
    return this.withReconnect('values', async () => {
      const snapshot = await this.collection().limit(1000).get()
      return snapshot.docs.map((document) =>
        JSON.stringify(documentToAccount(document.id, document.data())),
      )
    })
  }
}
