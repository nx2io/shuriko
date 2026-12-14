import type { Clock } from '../shared/clock'

export type Plan = 'free' | 'paid'

/** Per-store expiry. A null entry means that store has reported the subscription inactive. */
export type ProviderExpiresAt = {
  stripe?: number | null
  play?: number | null
  appStore?: number | null
  revenuecat?: number | null
}

export type Account = {
  id: string
  email: string
  passwordHash: string | null
  hasPassword?: boolean
  googleSub?: string
  isGuest?: boolean
  plan: Plan
  accessExpiresAt: number | null
  /** Opaque UUID echoed to Play and the App Store. Not a purchase token. */
  billingAccountToken: string
  providerExpiresAt: ProviderExpiresAt
  /** Active UTC month key ("YYYY-MM") for aggregate free-tier byte accounting. */
  freeQuotaMonth?: string
  /** Aggregate bytes transferred on free tier during freeQuotaMonth (zero traffic logs). */
  freeQuotaUsedBytes?: number
  /** Server-salted HMAC-SHA256 device quota key binding guest usage to a device. */
  guestDeviceKey?: string
  createdAt: number
}

const BILLING_TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function isBillingAccountToken(value: string): boolean {
  return BILLING_TOKEN.test(value)
}

export class DuplicateEmail extends Error {
  constructor() {
    super('duplicate_email')
  }
}

export type AccountPatch = Partial<
  Pick<
    Account,
    | 'email'
    | 'isGuest'
    | 'hasPassword'
    | 'googleSub'
    | 'plan'
    | 'accessExpiresAt'
    | 'passwordHash'
    | 'billingAccountToken'
    | 'providerExpiresAt'
    | 'freeQuotaMonth'
    | 'freeQuotaUsedBytes'
    | 'guestDeviceKey'
  >
>

export type DeviceQuotaRecord = {
  deviceKey: string
  month: string
  usedBytes: number
  updatedAt: number
}

export type DeletionRequestRecord = {
  ticketId: string
  email: string
  accountId: string | null
  scope: string
  reason: string
  createdAt: number
}

export interface AccountStore {
  create(account: Account): Promise<void>
  findByEmail(email: string): Promise<Account | null>
  findByGoogleSub?(sub: string): Promise<Account | null>
  findById(id: string): Promise<Account | null>
  findByBillingToken(token: string): Promise<Account | null>
  findGuestByDeviceKey?(deviceKey: string): Promise<Account | null>
  update(id: string, patch: AccountPatch): Promise<void>
  incrementFreeQuota?(id: string, month: string, deltaBytes: number): Promise<Account | null>
  setFreeQuotaAtLeast?(id: string, month: string, minUsedBytes: number): Promise<Account | null>
  getDeviceQuota?(deviceKey: string, month: string): Promise<DeviceQuotaRecord | null>
  incrementDeviceQuota?(
    deviceKey: string,
    month: string,
    deltaBytes: number,
    nowMs: number,
  ): Promise<DeviceQuotaRecord>
  setDeviceQuotaAtLeast?(
    deviceKey: string,
    month: string,
    minUsedBytes: number,
    nowMs: number,
  ): Promise<DeviceQuotaRecord>
  recordDeletionRequest?(request: DeletionRequestRecord): Promise<void>
  delete(id: string): Promise<void>
  values(): Promise<string[]>
}

export type RedeemOnceOutcome = 'admitted' | 'idempotent_retry' | 'replayed'

export interface Kv {
  get(key: string): Promise<string | null>
  getDelIfFieldEquals(key: string, field: string, expected: string): Promise<string | null>
  set(key: string, value: string, ttlSeconds: number): Promise<void>
  setIfAbsent(key: string, value: string, ttlSeconds: number): Promise<boolean>
  redeemOnce(
    key: string,
    redemptionId: string,
    ttlSeconds: number,
    nowMs: number,
    retryWindowMs: number,
  ): Promise<RedeemOnceOutcome>
  del(key: string): Promise<void>
  incr(key: string, ttlSeconds: number): Promise<number>
  incrBy(key: string, delta: number, ttlSeconds: number): Promise<number>
  sadd(key: string, member: string, ttlSeconds: number): Promise<void>
  smembers(key: string): Promise<string[]>
  srem(key: string, member: string): Promise<void>
  keys(prefix: string): Promise<string[]>
  values(): Promise<string[]>
}

type Entry = { value: string; expiresAt: number }

export class MemoryKv implements Kv {
  private readonly entries = new Map<string, Entry>()

  constructor(private readonly clock: Clock) {}

  private read(key: string): Entry | null {
    const entry = this.entries.get(key)
    if (!entry) {
      return null
    }
    if (entry.expiresAt <= this.clock.now()) {
      this.entries.delete(key)
      return null
    }
    return entry
  }

  async get(key: string): Promise<string | null> {
    return this.read(key)?.value ?? null
  }

  async getDelIfFieldEquals(key: string, field: string, expected: string): Promise<string | null> {
    const entry = this.read(key)
    if (!entry) {
      return null
    }
    try {
      const parsed = JSON.parse(entry.value) as Record<string, unknown>
      if (parsed?.[field] !== expected) {
        return null
      }
    } catch {
      return null
    }
    this.entries.delete(key)
    return entry.value
  }

  async set(key: string, value: string, ttlSeconds: number): Promise<void>
  async set(key: string, value: string, ttlSeconds: number): Promise<void> {
    this.entries.set(key, {
      value,
      expiresAt: this.clock.now() + ttlSeconds * 1000,
    })
  }

  async setIfAbsent(key: string, value: string, ttlSeconds: number): Promise<boolean> {
    if (this.read(key)) {
      return false
    }
    await this.set(key, value, ttlSeconds)
    return true
  }

  async redeemOnce(
    key: string,
    redemptionId: string,
    ttlSeconds: number,
    nowMs: number,
    retryWindowMs: number,
  ): Promise<RedeemOnceOutcome> {
    const existing = this.read(key)
    if (!existing) {
      const retryUntil = nowMs + retryWindowMs
      await this.set(key, `${redemptionId}:${retryUntil}`, ttlSeconds)
      return 'admitted'
    }
    const sep = existing.value.indexOf(':')
    if (sep > 0) {
      const storedId = existing.value.slice(0, sep)
      const retryUntil = Number(existing.value.slice(sep + 1)) || 0
      if (storedId === redemptionId && nowMs <= retryUntil) {
        return 'idempotent_retry'
      }
    }
    return 'replayed'
  }

  async del(key: string): Promise<void> {
    this.entries.delete(key)
  }

  async incr(key: string, ttlSeconds: number): Promise<number> {
    return this.incrBy(key, 1, ttlSeconds)
  }

  async incrBy(key: string, delta: number, ttlSeconds: number): Promise<number> {
    const current = this.read(key)
    const next = (current ? Number(current.value) : 0) + delta
    this.entries.set(key, {
      value: String(next),
      expiresAt: current?.expiresAt ?? this.clock.now() + ttlSeconds * 1000,
    })
    return next
  }

  async sadd(key: string, member: string, ttlSeconds: number): Promise<void> {
    const current = this.read(key)
    const members = new Set(current ? (JSON.parse(current.value) as string[]) : [])
    members.add(member)
    this.entries.set(key, {
      value: JSON.stringify([...members]),
      expiresAt: current?.expiresAt ?? this.clock.now() + ttlSeconds * 1000,
    })
  }

  async smembers(key: string): Promise<string[]> {
    const current = this.read(key)
    return current ? (JSON.parse(current.value) as string[]) : []
  }

  async srem(key: string, member: string): Promise<void> {
    const current = this.read(key)
    if (!current) {
      return
    }
    const members = (JSON.parse(current.value) as string[]).filter((item) => item !== member)
    this.entries.set(key, {
      value: JSON.stringify(members),
      expiresAt: current.expiresAt,
    })
  }

  async keys(prefix: string): Promise<string[]> {
    return [...this.entries.keys()].filter((key) => key.startsWith(prefix) && this.read(key))
  }

  async values(): Promise<string[]> {
    const values: string[] = []
    for (const key of this.entries.keys()) {
      const entry = this.read(key)
      if (entry) {
        values.push(entry.value)
      }
    }
    return values
  }
}

export class MemoryAccounts implements AccountStore {
  private readonly byId = new Map<string, Account>()
  private readonly byEmail = new Map<string, string>()

  async create(account: Account): Promise<void> {
    const normalizedEmail = account.email.trim().toLowerCase()
    if (normalizedEmail.length > 0 && this.byEmail.has(normalizedEmail)) {
      throw new DuplicateEmail()
    }
    this.byId.set(account.id, { ...account, email: normalizedEmail })
    if (normalizedEmail.length > 0) {
      this.byEmail.set(normalizedEmail, account.id)
    }
  }

  async findByEmail(email: string): Promise<Account | null> {
    const normalizedEmail = email.trim().toLowerCase()
    if (normalizedEmail.length === 0) {
      return null
    }
    const id = this.byEmail.get(normalizedEmail)
    return id ? this.copy(id) : null
  }

  async findByGoogleSub(sub: string): Promise<Account | null> {
    const normalized = sub.trim()
    if (normalized.length === 0) {
      return null
    }
    for (const account of this.byId.values()) {
      if (account.googleSub === normalized) {
        return { ...account }
      }
    }
    return null
  }

  async findById(id: string): Promise<Account | null> {
    return this.copy(id)
  }

  async findByBillingToken(token: string): Promise<Account | null> {
    const normalized = token.toLowerCase()
    if (!isBillingAccountToken(normalized)) {
      return null
    }
    for (const account of this.byId.values()) {
      if (account.billingAccountToken === normalized) {
        return { ...account }
      }
    }
    return null
  }

  async update(id: string, patch: AccountPatch): Promise<void> {
    const current = this.byId.get(id)
    if (!current) {
      throw new Error('missing account')
    }
    if (patch.email !== undefined) {
      const nextEmail = patch.email.trim().toLowerCase()
      if (nextEmail.length > 0) {
        const existingOwner = this.byEmail.get(nextEmail)
        if (existingOwner && existingOwner !== id) {
          throw new DuplicateEmail()
        }
      }
      if (current.email.length > 0 && current.email !== nextEmail) {
        this.byEmail.delete(current.email)
      }
      if (nextEmail.length > 0) {
        this.byEmail.set(nextEmail, id)
      }
      patch = { ...patch, email: nextEmail }
    }
    this.byId.set(id, { ...current, ...patch })
  }

  private readonly deletionRequests = new Map<string, DeletionRequestRecord>()
  private readonly deviceQuotas = new Map<string, DeviceQuotaRecord>()

  async findGuestByDeviceKey(deviceKey: string): Promise<Account | null> {
    const normalized = deviceKey.trim().toLowerCase()
    if (normalized.length === 0) {
      return null
    }
    for (const account of this.byId.values()) {
      const isGuest = account.isGuest === true || account.email.trim().length === 0
      if (isGuest && account.guestDeviceKey === normalized) {
        return { ...account }
      }
    }
    return null
  }

  async incrementFreeQuota(id: string, month: string, deltaBytes: number): Promise<Account | null> {
    const current = this.byId.get(id)
    if (!current) {
      return null
    }
    const safeDelta = Math.max(0, Math.floor(deltaBytes))
    const baseUsed = current.freeQuotaMonth === month ? (current.freeQuotaUsedBytes ?? 0) : 0
    const next: Account = {
      ...current,
      freeQuotaMonth: month,
      freeQuotaUsedBytes: baseUsed + safeDelta,
    }
    this.byId.set(id, next)
    return { ...next }
  }

  async setFreeQuotaAtLeast(
    id: string,
    month: string,
    minUsedBytes: number,
  ): Promise<Account | null> {
    const current = this.byId.get(id)
    if (!current) {
      return null
    }
    const safeMin = Math.max(0, Math.floor(minUsedBytes))
    const baseUsed = current.freeQuotaMonth === month ? (current.freeQuotaUsedBytes ?? 0) : 0
    const nextUsed = Math.max(baseUsed, safeMin)
    const next: Account = {
      ...current,
      freeQuotaMonth: month,
      freeQuotaUsedBytes: nextUsed,
    }
    this.byId.set(id, next)
    return { ...next }
  }

  async getDeviceQuota(deviceKey: string, month: string): Promise<DeviceQuotaRecord | null> {
    const key = `${month}:${deviceKey.trim().toLowerCase()}`
    const record = this.deviceQuotas.get(key)
    return record ? { ...record } : null
  }

  async incrementDeviceQuota(
    deviceKey: string,
    month: string,
    deltaBytes: number,
    nowMs: number,
  ): Promise<DeviceQuotaRecord> {
    const normalized = deviceKey.trim().toLowerCase()
    const key = `${month}:${normalized}`
    const safeDelta = Math.max(0, Math.floor(deltaBytes))
    const existing = this.deviceQuotas.get(key)
    const next: DeviceQuotaRecord = {
      deviceKey: normalized,
      month,
      usedBytes: (existing?.usedBytes ?? 0) + safeDelta,
      updatedAt: nowMs,
    }
    this.deviceQuotas.set(key, next)
    return { ...next }
  }

  async setDeviceQuotaAtLeast(
    deviceKey: string,
    month: string,
    minUsedBytes: number,
    nowMs: number,
  ): Promise<DeviceQuotaRecord> {
    const normalized = deviceKey.trim().toLowerCase()
    const key = `${month}:${normalized}`
    const safeMin = Math.max(0, Math.floor(minUsedBytes))
    const existing = this.deviceQuotas.get(key)
    const next: DeviceQuotaRecord = {
      deviceKey: normalized,
      month,
      usedBytes: Math.max(existing?.usedBytes ?? 0, safeMin),
      updatedAt: nowMs,
    }
    this.deviceQuotas.set(key, next)
    return { ...next }
  }

  async recordDeletionRequest(request: DeletionRequestRecord): Promise<void> {
    this.deletionRequests.set(request.ticketId, { ...request })
  }

  async delete(id: string): Promise<void> {
    const current = this.byId.get(id)
    if (!current) {
      return
    }
    if (current.email.length > 0) {
      this.byEmail.delete(current.email)
    }
    this.byId.delete(id)
  }

  async values(): Promise<string[]> {
    return [...this.byId.values()].map((account) => JSON.stringify(account))
  }

  private copy(id: string): Account | null {
    const account = this.byId.get(id)
    return account ? { ...account } : null
  }
}
