import { decodeInfo, quantizeExp } from '@vpn/token'

import type { ApiDeps } from '../../deps'
import {
  accountBlocksAdRenewal,
  accountIsActive,
  allowAppCheck,
  isGuestAccount,
  rateLimited,
  requiresStrictGuestAttestation,
  sessionFrom,
} from '../../shared/access'
import { fail, type Status } from '../../shared/http'
import { resolveEffectiveQuotaSnapshot } from '../../shared/quota'
import { grantSchema, signSchema } from './tokens.schema'
import { issueGrant } from './tokens.service'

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
        return issueGrant(deps, account.id, 'paid', expSec)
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

      if (!deps.config.adsEnabled) {
        const expSec = quantizeExp(nowSec + limits.rewardSeconds, slotSeconds)
        const expMs = expSec * 1000
        const grant = await issueGrant(deps, account.id, 'free', expSec)
        if (deps.accounts.setFreeQuotaAtLeast) {
          await deps.accounts.setFreeQuotaAtLeast(account.id, quota.month, quota.usedBytes)
        }
        return {
          ...grant,
          rewardStartedAt: now,
          expiresAt: expMs,
          quota,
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
        const grant = await issueGrant(deps, account.id, 'free', expSec)
        return {
          ...grant,
          rewardStartedAt: now,
          expiresAt: expMs,
          quota,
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
      const grant = await issueGrant(deps, account.id, 'free', expSec)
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
      if (await rateLimited(deps.kv, `rate:sign:${session.account.id}`, 60, 3600)) {
        return fail(set, 429, 'rate_limited')
      }
      const blinded = Buffer.from(parsed.data.blindedMsg, 'base64')
      if (blinded.length !== deps.signer.modulusBytes) {
        return fail(set, 400, 'invalid_request')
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
      }
      const infoBytes = new Uint8Array(Buffer.from(grant.info, 'base64'))
      const info = decodeInfo(infoBytes)
      const account = await deps.accounts.findById(session.account.id)
      const now = deps.clock.now()
      const slotSeconds = deps.config.tokenExpSlotSeconds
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
      } else if (
        !accountIsActive(account, now) ||
        info.exp * 1000 > (account.accessExpiresAt ?? 0) + 1000
      ) {
        return fail(set, 403, 'not_entitled')
      }
      const blindSig = await deps.signer.sign(new Uint8Array(blinded), infoBytes)
      return { blindSig: Buffer.from(blindSig).toString('base64') }
    },
  }
}
