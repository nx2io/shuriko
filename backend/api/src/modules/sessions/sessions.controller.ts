import type { ApiDeps } from '../../deps'
import {
  accountHasPassword,
  allowAppCheck,
  clientHash,
  DEVICE_ID_HEX_PATTERN,
  hashDeviceQuotaKey,
  publicAccount,
  rateLimited,
  sessionFrom,
} from '../../shared/access'
import { fail, type Status } from '../../shared/http'
import { type QuotaSnapshot, resolveEffectiveQuotaSnapshot } from '../../shared/quota'
import { EMAIL } from '../accounts/accounts.schema'
import { signInWithGoogle } from '../accounts/accounts.service'
import { reportAccountQuota } from '../billing/billing.service'
import {
  completeDesktopGoogleOAuth,
  handleDesktopGoogleOAuthCallback,
  startDesktopGoogleOAuth,
} from './desktop-google-oauth'
import { credentialsSchema, googleIdTokenSchema, logoutSessionSchema } from './sessions.schema'
import { createSession, revokeSession } from './sessions.service'

export function sessionsController(deps: ApiDeps) {
  return {
    async login({ body, request, set }: { body: unknown; request: Request; set: Status }) {
      const parsed = credentialsSchema.safeParse(body)
      if (!parsed.success) {
        return fail(set, 400, 'invalid_request')
      }
      const email = parsed.data.email.toLowerCase()
      const bucket = clientHash(request, deps.config.ipSalt)
      const emailBucket = new Bun.CryptoHasher('sha256').update(email).digest('hex').slice(0, 32)
      if (
        (await rateLimited(deps.kv, `rate:login:ip:${bucket}`, 10, 900)) ||
        (await rateLimited(deps.kv, `rate:login:email:${emailBucket}`, 10, 900))
      ) {
        return fail(set, 429, 'rate_limited')
      }
      const account = EMAIL.test(email) ? await deps.accounts.findByEmail(email) : null
      const canUsePassword = account !== null && accountHasPassword(account)
      const passwordOk = await deps.identity.verify(
        email,
        parsed.data.password,
        canUsePassword ? (account?.passwordHash ?? null) : null,
      )
      if (!account || !canUsePassword || !passwordOk) {
        return fail(set, 401, 'invalid_credentials')
      }
      const token = await createSession(deps, account.id)
      const quota = await resolveEffectiveQuotaSnapshot(deps, account, deps.clock.now())
      return { token, account: publicAccount(account), quota }
    },

    async loginWithGoogle({
      body,
      request,
      set,
    }: {
      body: unknown
      request: Request
      set: Status
    }) {
      const parsed = googleIdTokenSchema.safeParse(body)
      if (!parsed.success) {
        return fail(set, 400, 'invalid_request')
      }
      const bucket = clientHash(request, deps.config.ipSalt)
      if (await rateLimited(deps.kv, `rate:google:ip:${bucket}`, 20, 900)) {
        return fail(set, 429, 'rate_limited')
      }
      if (!(await allowAppCheck(deps, request, set))) {
        return { error: 'app_check_required' }
      }
      if (!deps.googleAuth.isConfigured) {
        return fail(set, 503, 'google_auth_unavailable')
      }
      const verified = await deps.googleAuth.verify(parsed.data.idToken)
      if (!verified) {
        return fail(set, 401, 'invalid_credentials')
      }
      const result = await signInWithGoogle(deps, verified)
      if ('error' in result) {
        return fail(set, 401, result.error)
      }
      if (result.created) {
        set.status = 201
      }
      return {
        token: result.token,
        account: result.account,
        quota: result.quota,
      }
    },

    async logout({ body, request, set }: { body?: unknown; request: Request; set: Status }) {
      const session = await sessionFrom(deps, request)
      if (!session) {
        return fail(set, 401, 'unauthorized')
      }
      let finalDeltaBytes = 0
      if (body !== undefined && body !== null && body !== '') {
        const parsed = logoutSessionSchema.safeParse(body)
        if (!parsed.success) {
          return fail(set, 400, 'invalid_request')
        }
        finalDeltaBytes = parsed.data.deltaBytes ?? 0
      }
      let quota: QuotaSnapshot | undefined
      if (finalDeltaBytes > 0) {
        const rawDeviceId = request.headers.get('x-device-id')?.trim()
        const fallbackDeviceKey =
          rawDeviceId && DEVICE_ID_HEX_PATTERN.test(rawDeviceId)
            ? hashDeviceQuotaKey(rawDeviceId, deps.config.deviceQuotaSalt)
            : undefined
        quota = await reportAccountQuota(deps, session.account, finalDeltaBytes, fallbackDeviceKey)
      }
      await revokeSession(deps.kv, session.account.id, session.token)
      return quota ? { ok: true, quota } : { ok: true }
    },

    startDesktopGoogle({ body, request, set }: { body: unknown; request: Request; set: Status }) {
      return startDesktopGoogleOAuth(deps, { body, request, set })
    },

    desktopGoogleCallback({ request }: { request: Request }) {
      return handleDesktopGoogleOAuthCallback(deps, request)
    },

    completeDesktopGoogle({
      body,
      request,
      set,
    }: {
      body: unknown
      request: Request
      set: Status
    }) {
      return completeDesktopGoogleOAuth(deps, { body, request, set })
    },
  }
}
