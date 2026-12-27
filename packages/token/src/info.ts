import { timingSafeEqual, utf8 } from './bytes'

export type TokenVersion = 1 | 2
export type FreeTierV2 = 'free_16m' | 'free_256m'
export type TierV1 = 'free' | 'paid'
export type TierV2 = FreeTierV2 | 'paid'
export type Tier = TierV1 | TierV2

export type TokenInfo =
  | {
      v: 1
      exp: number
      kid: string
      tier: TierV1
    }
  | {
      v: 2
      exp: number
      kid: string
      tier: TierV2
    }

export const DEFAULT_EXP_SLOT_SECONDS = 6 * 3600

export const FREE_16M_MAX_BYTES = 16 * 1024 * 1024
export const FREE_256M_MAX_BYTES = 256 * 1024 * 1024
export const DEFAULT_FREE_V1_MAX_BYTES = 5 * 1024 * 1024 * 1024

/** Monthly quota covered by the base token budgets below. Larger quotas add free_256m tokens. */
export const FREE_TOKEN_BUDGET_BASE_QUOTA_BYTES = 2 * 1024 * 1024 * 1024

/** Option 3A base monthly free-tier token budgets at 2 GiB (4.00 GiB worst-case ceiling). */
export const DEFAULT_FREE_16M_MONTHLY_TOKENS = 128
export const DEFAULT_FREE_256M_MONTHLY_TOKENS = 8

/** Short session resume defaults (idle eviction & hard max session TTL). */
export const DEFAULT_SESSION_RESUME_IDLE_SECONDS = 30 * 60
export const DEFAULT_FREE_SESSION_MAX_TTL_SECONDS = 6 * 3600
export const DEFAULT_PAID_SESSION_MAX_TTL_SECONDS = 24 * 3600

const KID = /^[A-Za-z0-9._-]{1,32}$/

export function isFreeTier(tier: Tier): boolean {
  return tier === 'free' || tier === 'free_16m' || tier === 'free_256m'
}

export function isLegacyV1Allowed(nowMs: number, sunsetAtMs: number | null): boolean {
  return sunsetAtMs === null || nowMs < sunsetAtMs
}

/**
 * Returns the per-session byte ceiling enforced on the exit node for [tier], or `null` for paid
 * unlimited sessions.
 */
export function tokenSessionMaxBytes(
  tier: Tier,
  fallbackFreeV1Bytes: number = DEFAULT_FREE_V1_MAX_BYTES,
): number | null {
  switch (tier) {
    case 'paid':
      return null
    case 'free_16m':
      return FREE_16M_MAX_BYTES
    case 'free_256m':
      return FREE_256M_MAX_BYTES
    case 'free':
      return fallbackFreeV1Bytes
  }
}

/**
 * Quantizes a Unix timestamp (seconds) up to a coarse fixed UTC slot boundary so tokens minted
 * within the same UTC window share identical `info` bytes.
 */
export function quantizeExp(
  expSeconds: number,
  slotSeconds: number = DEFAULT_EXP_SLOT_SECONDS,
): number {
  if (!Number.isSafeInteger(expSeconds) || expSeconds < 0) {
    throw new Error('bad exp')
  }
  if (!Number.isSafeInteger(slotSeconds) || slotSeconds <= 0) {
    throw new Error('bad slot')
  }
  return Math.ceil(expSeconds / slotSeconds) * slotSeconds
}

export type EncodeInfoInput = {
  exp: number
  kid: string
  tier: Tier
  v?: TokenVersion
}

export function encodeInfo(info: EncodeInfoInput): Uint8Array {
  if (!Number.isSafeInteger(info.exp) || info.exp < 0) {
    throw new Error('bad exp')
  }
  if (!KID.test(info.kid)) {
    throw new Error('bad kid')
  }
  const version: TokenVersion =
    info.v ?? (info.tier === 'free_16m' || info.tier === 'free_256m' ? 2 : 1)
  if (version === 1) {
    if (info.tier !== 'free' && info.tier !== 'paid') {
      throw new Error('bad tier')
    }
  } else if (version === 2) {
    if (info.tier !== 'free_16m' && info.tier !== 'free_256m' && info.tier !== 'paid') {
      throw new Error('bad tier')
    }
  } else {
    throw new Error('bad version')
  }
  return utf8(`{"exp":${info.exp},"kid":"${info.kid}","tier":"${info.tier}","v":${version}}`)
}

export function decodeInfo(bytes: Uint8Array): TokenInfo {
  let parsed: unknown
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    throw new Error('bad info')
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('bad info')
  }
  const record = parsed as Record<string, unknown>
  if (typeof record.exp !== 'number' || typeof record.kid !== 'string') {
    throw new Error('bad info')
  }
  if (record.v === 1) {
    if (record.tier !== 'free' && record.tier !== 'paid') {
      throw new Error('bad info')
    }
    const canonical = encodeInfo({
      v: 1,
      exp: record.exp,
      kid: record.kid,
      tier: record.tier,
    })
    if (!timingSafeEqual(canonical, bytes)) {
      throw new Error('bad info')
    }
    return { v: 1, exp: record.exp, kid: record.kid, tier: record.tier }
  }
  if (record.v === 2) {
    if (record.tier !== 'free_16m' && record.tier !== 'free_256m' && record.tier !== 'paid') {
      throw new Error('bad info')
    }
    const canonical = encodeInfo({
      v: 2,
      exp: record.exp,
      kid: record.kid,
      tier: record.tier,
    })
    if (!timingSafeEqual(canonical, bytes)) {
      throw new Error('bad info')
    }
    return { v: 2, exp: record.exp, kid: record.kid, tier: record.tier }
  }
  throw new Error('bad info')
}
