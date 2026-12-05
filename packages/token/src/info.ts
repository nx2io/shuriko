import { timingSafeEqual, utf8 } from './bytes'

export type Tier = 'free' | 'paid'

export type TokenInfo = {
  v: 1
  exp: number
  kid: string
  tier: Tier
}

export const DEFAULT_EXP_SLOT_SECONDS = 6 * 3600

const KID = /^[A-Za-z0-9._-]{1,32}$/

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

export function encodeInfo(info: Pick<TokenInfo, 'exp' | 'kid' | 'tier'>): Uint8Array {
  if (!Number.isSafeInteger(info.exp) || info.exp < 0) {
    throw new Error('bad exp')
  }
  if (!KID.test(info.kid)) {
    throw new Error('bad kid')
  }
  if (info.tier !== 'free' && info.tier !== 'paid') {
    throw new Error('bad tier')
  }
  return utf8(`{"exp":${info.exp},"kid":"${info.kid}","tier":"${info.tier}","v":1}`)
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
  if (record.v !== 1 || typeof record.exp !== 'number' || typeof record.kid !== 'string') {
    throw new Error('bad info')
  }
  if (record.tier !== 'free' && record.tier !== 'paid') {
    throw new Error('bad info')
  }
  const canonical = encodeInfo({
    exp: record.exp,
    kid: record.kid,
    tier: record.tier,
  })
  if (!timingSafeEqual(canonical, bytes)) {
    throw new Error('bad info')
  }
  return { v: 1, exp: record.exp, kid: record.kid, tier: record.tier }
}
