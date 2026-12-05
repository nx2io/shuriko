import type { ApiDeps } from '../../deps'
import {
  accountBlocksAdRenewal,
  allowAppCheck,
  rateLimited,
  sessionFrom,
} from '../../shared/access'
import { fail, type Status } from '../../shared/http'
import { nonceSchema } from './ads.schema'
import { AD_TRANSACTION_TTL, newNonce, NONCE_TTL } from './ads.service'

export function adsController(deps: ApiDeps) {
  return {
    async nonce({ request, set }: { request: Request; set: Status }) {
      if (!deps.config.adsEnabled) {
        return fail(set, 503, 'ads_disabled')
      }
      const session = await sessionFrom(deps, request)
      if (!session) {
        return fail(set, 401, 'unauthorized')
      }
      if (!(await allowAppCheck(deps, request, set))) {
        return { error: 'app_check_required' }
      }
      if (accountBlocksAdRenewal(session.account, deps.clock.now())) {
        return fail(set, 409, 'window_active')
      }
      if (await rateLimited(deps.kv, `rate:nonce:${session.account.id}`, 60, 86_400)) {
        return fail(set, 429, 'rate_limited')
      }
      const nonce = newNonce()
      await deps.kv.set(`nonce:${nonce}`, 'issued', NONCE_TTL)
      return { nonce, expiresIn: NONCE_TTL }
    },

    async status({
      params,
      request,
      set,
    }: {
      params: { id: string }
      request: Request
      set: Status
    }) {
      if (!deps.config.adsEnabled) {
        return fail(set, 503, 'ads_disabled')
      }
      const session = await sessionFrom(deps, request)
      if (!session) {
        return fail(set, 401, 'unauthorized')
      }
      const state = await deps.kv.get(`nonce:${params.id}`)
      if (state !== 'issued' && state !== 'earned') {
        return fail(set, 404, 'unknown_nonce')
      }
      const isEarned = state === 'earned' || deps.config.adsSsvBypass
      const rewardAt = isEarned ? await deps.kv.get(`reward-at:${params.id}`) : null
      return {
        status: isEarned ? 'earned' : 'pending',
        ...(isEarned ? { rewardStartedAt: rewardAt ? Number(rewardAt) : deps.clock.now() } : {}),
      }
    },

    async devEarn({ body, request, set }: { body: unknown; request: Request; set: Status }) {
      if (!deps.config.adsEnabled) {
        return fail(set, 503, 'ads_disabled')
      }
      if (deps.config.appEnv !== 'development') {
        return fail(set, 404, 'not_found')
      }
      const session = await sessionFrom(deps, request)
      if (!session) {
        return fail(set, 401, 'unauthorized')
      }
      const parsed = nonceSchema.safeParse(body)
      if (!parsed.success) {
        return fail(set, 400, 'invalid_request')
      }
      const state = await deps.kv.get(`nonce:${parsed.data.nonce}`)
      if (state !== 'issued' && state !== 'earned') {
        return fail(set, 404, 'unknown_nonce')
      }
      const now = deps.clock.now()
      await deps.kv.set(`nonce:${parsed.data.nonce}`, 'earned', NONCE_TTL)
      await deps.kv.set(`reward-at:${parsed.data.nonce}`, String(now), NONCE_TTL)
      return { status: 'earned', rewardStartedAt: now }
    },

    async noFill({ body, request, set }: { body: unknown; request: Request; set: Status }) {
      if (!deps.config.adsEnabled) {
        return fail(set, 503, 'ads_disabled')
      }
      const session = await sessionFrom(deps, request)
      if (!session) {
        return fail(set, 401, 'unauthorized')
      }
      if (!(await allowAppCheck(deps, request, set))) {
        return { error: 'app_check_required' }
      }
      const parsed = nonceSchema.safeParse(body)
      if (!parsed.success) {
        return fail(set, 400, 'invalid_request')
      }
      const state = await deps.kv.get(`nonce:${parsed.data.nonce}`)
      if (state !== 'issued' && state !== 'earned') {
        return fail(set, 404, 'unknown_nonce')
      }
      const now = deps.clock.now()
      await deps.kv.set(`nonce:${parsed.data.nonce}`, 'earned', NONCE_TTL)
      await deps.kv.set(`reward-at:${parsed.data.nonce}`, String(now), NONCE_TTL)
      return { status: 'earned', rewardStartedAt: now }
    },

    async ssv({ request, set }: { request: Request; set: Status }) {
      const parts = await deps.ads.verify(new URL(request.url).search.slice(1))
      if (!parts) {
        return fail(set, 400, 'invalid_signature')
      }
      const fresh = await deps.kv.setIfAbsent(
        `admob-tx:${parts.transactionId}`,
        '1',
        AD_TRANSACTION_TTL,
      )
      if (!fresh) {
        return { status: 'duplicate' }
      }
      if (parts.customData) {
        const state = await deps.kv.get(`nonce:${parts.customData}`)
        if (state === 'issued' || state === 'earned') {
          const now = deps.clock.now()
          await deps.kv.set(`nonce:${parts.customData}`, 'earned', NONCE_TTL)
          await deps.kv.set(`reward-at:${parts.customData}`, String(now), NONCE_TTL)
        }
      }
      return { status: 'ok' }
    },
  }
}
