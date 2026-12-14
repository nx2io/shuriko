import {
  decodeInfo,
  type FreeTierV2,
  isFreeTier,
  isLegacyV1Allowed,
  quantizeExp,
  type TokenVersion,
} from '@vpn/token'

import type { ApiDeps } from '../../deps'
import {
  accountBlocksAdRenewal,
  accountIsActive,
  allowAppCheck,
  isGuestAccount,
  requiresStrictGuestAttestation,
  sessionFrom,
} from '../../shared/access'
import { bearer, fail, safeEqual, type Status } from '../../shared/http'
import { resolveEffectiveQuotaSnapshot, utcMonthKey } from '../../shared/quota'
import { grantSchema, redeemTokenSchema, signSchema } from './tokens.schema'
import {
  freeBudgetKvKey,
  freeBudgetSubjectKey,
  getFreeTokenBudgetSnapshot,
  issueGrant,
  resolveFreeTokenLimits,
  secondsUntilMonthBudgetExpiry,
} from './tokens.service'

const SIGN_RATE_LIMIT_PER_HOUR = 60
/** Window during which the same per-attempt redemptionId may safely retry a dropped HTTP 200. */
const REDEEM_IDEMPOTENT_RETRY_WINDOW_MS = 15_000

export function tokensController(deps: ApiDeps) {
  return {
    key() {
      return {
        kid: deps.signer.kid,
        publicKey: deps.signer.publicKeyPem,
      }
    },

    async grant({ body, request, set }: { body: unknown; request: Request; set: Status }) {
      const session = await sessionFrom(deps, request)
      if (!session) {
        return fail(set, 401, 'unauthorized')
      }
      const strictGuest =
        isGuestAccount(session.account) && requiresStrictGuestAttestation(deps, request)
      if (!(await allowAppCheck(deps, request, set, { strict: strictGuest }))) {
        return { error: 'app_check_required' }
      }
      const parsed = grantSchema.safeParse(body ?? {})
      if (!parsed.success) {
        return fail(set, 400, 'invalid_request')
      }
      const account = (await deps.accounts.findById(session.account.id)) ?? session.account
      const now = deps.clock.now()
      const nowSec = Math.floor(now / 1000)
      const slotSeconds = deps.config.tokenExpSlotSeconds
      const limits = await deps.limits.get()

      const requestedVersion: TokenVersion =
        parsed.data.tokenVersion ?? (parsed.data.tierHint ? 2 : 1)
      const count = parsed.data.count ?? 1

      if (requestedVersion === 1) {
        if (parsed.data.tierHint || count > 1) {
          return fail(set, 400, 'invalid_request')
        }
        if (!isLegacyV1Allowed(now, deps.config.legacyV1SunsetAtMs)) {
          return fail(set, 403, 'legacy_token_sunset')
        }
      }

      if (
        account.plan === 'paid' &&
        accountIsActive(account, now) &&
        account.accessExpiresAt !== null
      ) {
        const targetExpSec = Math.min(
          Math.floor(account.accessExpiresAt / 1000),
          nowSec + limits.paidTokenCapSeconds,
        )
        const expSec = quantizeExp(targetExpSec, slotSeconds)
        return issueGrant(deps, account.id, 'paid', expSec, {
          tokenVersion: requestedVersion,
          count,
        })
      }
      if (account.plan === 'paid') {
        return fail(set, 402, 'subscription_inactive')
      }

      const quota = await resolveEffectiveQuotaSnapshot(deps, account, now)
      if (quota.exceeded) {
        set.status = 403
        return {
          error: 'quota_exceeded',
          quota,
        }
      }

      const freeTier =
        requestedVersion === 2 ? (parsed.data.tierHint ?? 'free_16m') : ('free' as const)
      let tokenBudget: Awaited<ReturnType<typeof getFreeTokenBudgetSnapshot>> | undefined

      if (requestedVersion === 2) {
        tokenBudget = await getFreeTokenBudgetSnapshot(deps, account, quota.limitBytes, now)
        const bucket = tokenBudget[freeTier as FreeTierV2]
        if (bucket.remaining < count) {
          set.status = 403
          return {
            error: 'token_budget_exceeded',
            quota,
            tokenBudget,
          }
        }
      }

      if (!deps.config.adsEnabled) {
        const expSec = quantizeExp(nowSec + limits.rewardSeconds, slotSeconds)
        const expMs = expSec * 1000
        const grant = await issueGrant(deps, account.id, freeTier, expSec, {
          tokenVersion: requestedVersion,
          count,
        })
        if (deps.accounts.setFreeQuotaAtLeast) {
          await deps.accounts.setFreeQuotaAtLeast(account.id, quota.month, quota.usedBytes)
        }
        return {
          ...grant,
          rewardStartedAt: now,
          expiresAt: expMs,
          quota,
          ...(tokenBudget ? { tokenBudget } : {}),
        }
      }

      if (
        parsed.data.recover === true &&
        account.plan === 'free' &&
        accountIsActive(account, now) &&
        account.accessExpiresAt !== null
      ) {
        const expSec = quantizeExp(Math.floor(account.accessExpiresAt / 1000), slotSeconds)
        const expMs = expSec * 1000
        const grant = await issueGrant(deps, account.id, freeTier, expSec, {
          tokenVersion: requestedVersion,
          count,
        })
        return {
          ...grant,
          rewardStartedAt: now,
          expiresAt: expMs,
          quota,
          ...(tokenBudget ? { tokenBudget } : {}),
        }
      }
      if (accountBlocksAdRenewal(account, now)) {
        return fail(set, 409, 'window_active')
      }
      if (!parsed.data.nonce) {
        return fail(set, 403, 'reward_required')
      }
      const state = await deps.kv.get(`nonce:${parsed.data.nonce}`)
      const validNoFill = parsed.data.noFill === true && state === 'issued'
      const validBypass = deps.config.adsSsvBypass && state === 'issued'
      if (state !== 'earned' && !validNoFill && !validBypass) {
        return fail(set, 403, 'reward_required')
      }
      const expSec = quantizeExp(nowSec + limits.rewardSeconds, slotSeconds)
      const expMs = expSec * 1000
      const grant = await issueGrant(deps, account.id, freeTier, expSec, {
        tokenVersion: requestedVersion,
        count,
      })
      // Store only the quantized UTC slot boundary (never exact millisecond grant time).
      await deps.accounts.update(account.id, {
        plan: 'free',
        accessExpiresAt: expMs,
      })
      if (deps.accounts.setFreeQuotaAtLeast) {
        await deps.accounts.setFreeQuotaAtLeast(account.id, quota.month, quota.usedBytes)
      }
      await deps.kv.del(`nonce:${parsed.data.nonce}`)
      await deps.kv.del(`reward-at:${parsed.data.nonce}`)
      return {
        ...grant,
        rewardStartedAt: now,
        expiresAt: expMs,
        quota,
        ...(tokenBudget ? { tokenBudget } : {}),
      }
    },

    async sign({ body, request, set }: { body: unknown; request: Request; set: Status }) {
      const session = await sessionFrom(deps, request)
      if (!session) {
        return fail(set, 401, 'unauthorized')
      }
      if (!(await allowAppCheck(deps, request, set))) {
        return { error: 'app_check_required' }
      }
      const parsed = signSchema.safeParse(body)
      if (!parsed.success) {
        return fail(set, 400, 'invalid_request')
      }
      const isBatch = 'blindedMsgs' in parsed.data
      const rawBlindedList = isBatch ? parsed.data.blindedMsgs : [parsed.data.blindedMsg]
      const blindedBuffers = rawBlindedList.map((item) => Buffer.from(item, 'base64'))
      if (blindedBuffers.some((buf) => buf.length !== deps.signer.modulusBytes)) {
        return fail(set, 400, 'invalid_request')
      }

      const rateNext = await deps.kv.incrBy(
        `rate:sign:${session.account.id}`,
        blindedBuffers.length,
        3600,
      )
      if (rateNext > SIGN_RATE_LIMIT_PER_HOUR) {
        return fail(set, 429, 'rate_limited')
      }

      const stored = await deps.kv.getDelIfFieldEquals(
        `grant:${parsed.data.grantId}`,
        'accountId',
        session.account.id,
      )
      if (!stored) {
        return fail(set, 400, 'invalid_grant')
      }
      const grant = JSON.parse(stored) as {
        accountId: string
        info: string
        count?: number
      }
      const expectedCount = grant.count ?? 1
      if (blindedBuffers.length !== expectedCount) {
        return fail(set, 400, 'invalid_request')
      }

      const infoBytes = new Uint8Array(Buffer.from(grant.info, 'base64'))
      const info = decodeInfo(infoBytes)
      const account = await deps.accounts.findById(session.account.id)
      const now = deps.clock.now()
      const slotSeconds = deps.config.tokenExpSlotSeconds

      if (info.v === 1 && !isLegacyV1Allowed(now, deps.config.legacyV1SunsetAtMs)) {
        return fail(set, 403, 'legacy_token_sunset')
      }
      if (!account || info.exp * 1000 <= now) {
        return fail(set, 403, 'not_entitled')
      }
      if ((info.tier === 'paid') !== (account.plan === 'paid')) {
        return fail(set, 403, 'not_entitled')
      }
      if (info.tier === 'paid') {
        const maxAllowedExpMs =
          account.accessExpiresAt !== null
            ? quantizeExp(Math.floor(account.accessExpiresAt / 1000), slotSeconds) * 1000
            : 0
        if (!accountIsActive(account, now) || info.exp * 1000 > maxAllowedExpMs) {
          return fail(set, 403, 'not_entitled')
        }
      } else if (!deps.config.adsEnabled) {
        const quota = await resolveEffectiveQuotaSnapshot(deps, account, now)
        if (quota.exceeded) {
          return fail(set, 403, 'not_entitled')
        }
        if (info.v === 2 && isFreeTier(info.tier)) {
          const tierV2 = info.tier as FreeTierV2
          const limits = resolveFreeTokenLimits(deps, quota.limitBytes)
          const subject = freeBudgetSubjectKey(account)
          const month = utcMonthKey(now)
          const budgetKey = freeBudgetKvKey(subject, month, tierV2)
          const nextUsed = await deps.kv.incrBy(
            budgetKey,
            blindedBuffers.length,
            secondsUntilMonthBudgetExpiry(now),
          )
          if (nextUsed > limits[tierV2]) {
            return fail(set, 403, 'token_budget_exceeded')
          }
        }
      } else if (
        !accountIsActive(account, now) ||
        info.exp * 1000 > (account.accessExpiresAt ?? 0) + 1000
      ) {
        return fail(set, 403, 'not_entitled')
      } else if (info.v === 2 && isFreeTier(info.tier)) {
        const quota = await resolveEffectiveQuotaSnapshot(deps, account, now)
        const tierV2 = info.tier as FreeTierV2
        const limits = resolveFreeTokenLimits(deps, quota.limitBytes)
        const subject = freeBudgetSubjectKey(account)
        const month = utcMonthKey(now)
        const budgetKey = freeBudgetKvKey(subject, month, tierV2)
        const nextUsed = await deps.kv.incrBy(
          budgetKey,
          blindedBuffers.length,
          secondsUntilMonthBudgetExpiry(now),
        )
        if (nextUsed > limits[tierV2]) {
          return fail(set, 403, 'token_budget_exceeded')
        }
      }

      if (isBatch) {
        const blindSigs = await Promise.all(
          blindedBuffers.map(async (buf) =>
            Buffer.from(await deps.signer.sign(new Uint8Array(buf), infoBytes)).toString('base64'),
          ),
        )
        return { blindSigs }
      }
      const blindSig = await deps.signer.sign(new Uint8Array(blindedBuffers[0]), infoBytes)
      return { blindSig: Buffer.from(blindSig).toString('base64') }
    },

    /**
     * Atomic central single-use token redemption check invoked by exit-node agents.
     * Receives ONLY `(tokenHash, exp, tokenVersion?)` — zero user data, client IPs, or preimages.
     * Fails closed (503) if the backing Redis/KV store is unreachable so tokens can never be
     * double-spent across nodes or protocols during an outage.
     */
    async redeem({ body, request, set }: { body: unknown; request: Request; set: Status }) {
      const started = performance.now()
      const finish = (outcome: string, status: number, payload: Record<string, unknown>) => {
        deps.metrics.observeRedeem(outcome, performance.now() - started)
        set.status = status
        return payload
      }

      const secret = bearer(request.headers.get('authorization'))
      if (!secret || !safeEqual(secret, deps.config.nodeSecret)) {
        return finish('unauthorized', 401, { error: 'unauthorized' })
      }
      const parsed = redeemTokenSchema.safeParse(body)
      if (!parsed.success) {
        return finish('invalid', 400, { error: 'invalid_request' })
      }
      const now = deps.clock.now()
      const nowSec = Math.floor(now / 1000)
      const tokenVersion = parsed.data.tokenVersion ?? 2
      if (tokenVersion === 1 && !isLegacyV1Allowed(now, deps.config.legacyV1SunsetAtMs)) {
        return finish('sunset', 403, { error: 'legacy_token_sunset' })
      }
      if (parsed.data.exp <= nowSec) {
        return finish('expired', 403, { error: 'token_expired' })
      }
      const ttlSeconds = parsed.data.exp - nowSec
      if (ttlSeconds > deps.config.maxTokenRedeemTtlSeconds) {
        return finish('invalid', 400, { error: 'invalid_request' })
      }
      const redeemStore = deps.redeemKv ?? deps.kv
      try {
        if (parsed.data.redemptionId) {
          const outcome = await redeemStore.redeemOnce(
            `spent:${parsed.data.tokenHash}`,
            parsed.data.redemptionId,
            ttlSeconds,
            now,
            REDEEM_IDEMPOTENT_RETRY_WINDOW_MS,
          )
          if (outcome === 'replayed') {
            return finish('replayed', 409, { error: 'token_already_spent' })
          }
          return finish(outcome, 200, {
            redeemed: true,
            idempotentRetry: outcome === 'idempotent_retry',
            expiresAt: parsed.data.exp * 1000,
          })
        }
        const admitted = await redeemStore.setIfAbsent(
          `spent:${parsed.data.tokenHash}`,
          '1',
          ttlSeconds,
        )
        if (!admitted) {
          return finish('replayed', 409, { error: 'token_already_spent' })
        }
        return finish('admitted', 200, {
          redeemed: true,
          idempotentRetry: false,
          expiresAt: parsed.data.exp * 1000,
        })
      } catch {
        // Fail closed: never admit a token if the central spent-token store cannot confirm uniqueness.
        return finish('store_error', 503, { error: 'redemption_store_unavailable' })
      }
    },
  }
}
