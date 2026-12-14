import {
  encodeInfo,
  FREE_256M_MAX_BYTES,
  type FreeTierV2,
  signBlinded,
  type Tier,
  type TokenVersion,
} from '@vpn/token'

import { DEFAULT_FREE_MONTHLY_QUOTA_BYTES } from '../../config'
import type { ApiDeps, Signer } from '../../deps'
import type { Account } from '../../infra/store'
import { isGuestAccount } from '../../shared/access'
import { nextUtcMonthStartMs, utcMonthKey } from '../../shared/quota'

const GRANT_TTL = 120

export type FreeTokenBudgetSnapshot = {
  month: string
  free_16m: { used: number; limit: number; remaining: number }
  free_256m: { used: number; limit: number; remaining: number }
}

export function freeBudgetSubjectKey(account: Account): string {
  if (isGuestAccount(account) && account.guestDeviceKey && account.guestDeviceKey.length > 0) {
    return `dev:${account.guestDeviceKey}`
  }
  return `acc:${account.id}`
}

export function resolveFreeTokenLimits(
  deps: ApiDeps,
  monthlyQuotaBytes: number,
): Record<FreeTierV2, number> {
  const free16m = deps.config.free16mMonthlyTokens
  const extraQuotaBytes = Math.max(0, monthlyQuotaBytes - DEFAULT_FREE_MONTHLY_QUOTA_BYTES)
  const extraLargeTokens = Math.ceil(extraQuotaBytes / FREE_256M_MAX_BYTES)
  const free256m = deps.config.free256mMonthlyTokens + extraLargeTokens
  return {
    free_16m: free16m,
    free_256m: free256m,
  }
}

export function freeBudgetKvKey(subjectKey: string, month: string, tier: FreeTierV2): string {
  return `tokbudget:${month}:${subjectKey}:${tier}`
}

export function secondsUntilMonthBudgetExpiry(nowMs: number): number {
  const nextMonthMs = nextUtcMonthStartMs(nowMs)
  return Math.max(3600, Math.ceil((nextMonthMs - nowMs) / 1000) + 86_400)
}

export async function getFreeTokenBudgetSnapshot(
  deps: ApiDeps,
  account: Account,
  monthlyQuotaBytes: number,
  nowMs: number,
): Promise<FreeTokenBudgetSnapshot> {
  const month = utcMonthKey(nowMs)
  const subject = freeBudgetSubjectKey(account)
  const limits = resolveFreeTokenLimits(deps, monthlyQuotaBytes)
  const [raw16, raw256] = await Promise.all([
    deps.kv.get(freeBudgetKvKey(subject, month, 'free_16m')),
    deps.kv.get(freeBudgetKvKey(subject, month, 'free_256m')),
  ])
  const used16 = Math.max(0, Number(raw16 ?? 0) || 0)
  const used256 = Math.max(0, Number(raw256 ?? 0) || 0)
  return {
    month,
    free_16m: {
      used: used16,
      limit: limits.free_16m,
      remaining: Math.max(0, limits.free_16m - used16),
    },
    free_256m: {
      used: used256,
      limit: limits.free_256m,
      remaining: Math.max(0, limits.free_256m - used256),
    },
  }
}

export async function issueGrant(
  deps: ApiDeps,
  accountId: string,
  tier: Tier,
  exp: number,
  options: { tokenVersion?: TokenVersion; count?: number } = {},
) {
  const tokenVersion: TokenVersion =
    options.tokenVersion ?? (tier === 'free_16m' || tier === 'free_256m' ? 2 : 1)
  const count = options.count ?? 1
  const info = encodeInfo({ exp, kid: deps.signer.kid, tier, v: tokenVersion })
  const grantId = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')
  await deps.kv.set(
    `grant:${grantId}`,
    JSON.stringify({
      accountId,
      info: Buffer.from(info).toString('base64'),
      count,
    }),
    GRANT_TTL,
  )
  return {
    grantId,
    info: Buffer.from(info).toString('base64'),
    publicKey: deps.signer.publicKeyPem,
    kid: deps.signer.kid,
    ...(tokenVersion === 2 ? { tokenVersion, count } : {}),
  }
}

export async function signerFromPrivateKey(
  privateKey: CryptoKey,
  publicKeyPem: string,
  kid: string,
): Promise<Signer> {
  const jwk = await crypto.subtle.exportKey('jwk', privateKey)
  const modulus = BigInt(`0x${Buffer.from(jwk.n ?? '', 'base64url').toString('hex')}`)
  return {
    kid,
    publicKeyPem,
    modulusBytes: Math.ceil(modulus.toString(2).length / 8),
    sign: (blinded, info) => signBlinded(privateKey, blinded, info),
  }
}
