import { createHash } from 'node:crypto'

import type { ApiDeps } from '../../deps'
import {
  accountHasPassword,
  allowAppCheck,
  clientHash,
  DEVICE_ID_HEX_PATTERN,
  hashDeviceQuotaKey,
  isGuestAccount,
  rateLimited,
  requiresStrictGuestAttestation,
  sessionFrom,
} from '../../shared/access'
import { fail, type Status } from '../../shared/http'
import { effectiveQuotaUsedBytes, utcMonthKey } from '../../shared/quota'
import { revokeAllSessions } from '../sessions/sessions.service'
import {
  credentialsSchema,
  deleteAccountSchema,
  deletionRequestSchema,
  EMAIL,
  googleIdTokenSchema,
  guestAccountSchema,
} from './accounts.schema'
import {
  registerAccount,
  registerGuestAccount,
  upgradeGuestAccount,
  upgradeGuestAccountWithGoogle,
} from './accounts.service'

export function accountsController(deps: ApiDeps) {
  return {
    async signup({ body, request, set }: { body: unknown; request: Request; set: Status }) {
      const parsed = credentialsSchema.safeParse(body)
      if (!parsed.success || !EMAIL.test(parsed.data.email)) {
        return fail(set, 400, 'invalid_request')
      }
      if (
        await rateLimited(
          deps.kv,
          `rate:signup:${clientHash(request, deps.config.ipSalt)}`,
          5,
          3600,
        )
      ) {
        return fail(set, 429, 'rate_limited')
      }
      if (!(await allowAppCheck(deps, request, set))) {
        return { error: 'app_check_required' }
      }
      const existingSession = await sessionFrom(deps, request)
      if (existingSession && isGuestAccount(existingSession.account)) {
        const upgraded = await upgradeGuestAccount(
          deps,
          existingSession.account,
          parsed.data.email.toLowerCase(),
          parsed.data.password,
          existingSession.token,
        )
        if ('error' in upgraded) {
          return fail(set, 409, 'email_taken')
        }
        set.status = 201
        return upgraded
      }
      const created = await registerAccount(
        deps,
        parsed.data.email.toLowerCase(),
        parsed.data.password,
      )
      if ('error' in created) {
        return fail(set, 409, 'email_taken')
      }
      set.status = 201
      return created
    },

    async guest({ body, request, set }: { body?: unknown; request: Request; set: Status }) {
      if (
        await rateLimited(
          deps.kv,
          `rate:guest:${clientHash(request, deps.config.ipSalt)}`,
          15,
          3600,
        )
      ) {
        return fail(set, 429, 'rate_limited')
      }
      const strictAndroid = requiresStrictGuestAttestation(deps, request)
      if (!(await allowAppCheck(deps, request, set, { strict: strictAndroid }))) {
        return { error: 'app_check_required' }
      }

      let rawDeviceId: string | undefined
      if (body !== undefined && body !== null && body !== '') {
        const parsed = guestAccountSchema.safeParse(body)
        if (!parsed.success) {
          return fail(set, 400, 'invalid_request')
        }
        rawDeviceId = parsed.data.deviceId
      }
      if (!rawDeviceId) {
        const headerDeviceId = request.headers.get('x-device-id')?.trim()
        if (headerDeviceId && headerDeviceId.length > 0) {
          if (!DEVICE_ID_HEX_PATTERN.test(headerDeviceId)) {
            return fail(set, 400, 'invalid_request')
          }
          rawDeviceId = headerDeviceId
        }
      }
      if (strictAndroid && !rawDeviceId) {
        return fail(set, 400, 'device_id_required')
      }

      const guestDeviceKey = rawDeviceId
        ? hashDeviceQuotaKey(rawDeviceId, deps.config.deviceQuotaSalt)
        : undefined
      const { resumed, ...payload } = await registerGuestAccount(deps, guestDeviceKey)
      set.status = resumed ? 200 : 201
      return payload
    },

    async upgrade({ body, request, set }: { body: unknown; request: Request; set: Status }) {
      const session = await sessionFrom(deps, request)
      if (!session) {
        return fail(set, 401, 'unauthorized')
      }
      const parsed = credentialsSchema.safeParse(body)
      if (!parsed.success || !EMAIL.test(parsed.data.email)) {
        return fail(set, 400, 'invalid_request')
      }
      if (
        await rateLimited(
          deps.kv,
          `rate:signup:${clientHash(request, deps.config.ipSalt)}`,
          5,
          3600,
        )
      ) {
        return fail(set, 429, 'rate_limited')
      }
      if (!(await allowAppCheck(deps, request, set))) {
        return { error: 'app_check_required' }
      }
      const upgraded = await upgradeGuestAccount(
        deps,
        session.account,
        parsed.data.email.toLowerCase(),
        parsed.data.password,
        session.token,
      )
      if ('error' in upgraded) {
        return fail(set, 409, upgraded.error as string)
      }
      return upgraded
    },

    async upgradeGoogle({ body, request, set }: { body: unknown; request: Request; set: Status }) {
      const session = await sessionFrom(deps, request)
      if (!session) {
        return fail(set, 401, 'unauthorized')
      }
      const parsed = googleIdTokenSchema.safeParse(body)
      if (!parsed.success) {
        return fail(set, 400, 'invalid_request')
      }
      if (
        await rateLimited(
          deps.kv,
          `rate:signup:${clientHash(request, deps.config.ipSalt)}`,
          10,
          3600,
        )
      ) {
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
      const upgraded = await upgradeGuestAccountWithGoogle(
        deps,
        session.account,
        verified,
        session.token,
      )
      if ('error' in upgraded) {
        return fail(set, 409, upgraded.error as string)
      }
      return upgraded
    },

    async remove({ body, request, set }: { body: unknown; request: Request; set: Status }) {
      const session = await sessionFrom(deps, request)
      if (!session) {
        return fail(set, 401, 'unauthorized')
      }
      if (!(await allowAppCheck(deps, request, set))) {
        return { error: 'app_check_required' }
      }
      if (!isGuestAccount(session.account)) {
        const parsed = deleteAccountSchema.safeParse(body)
        if (!parsed.success || (!parsed.data.password && !parsed.data.googleIdToken)) {
          return fail(set, 400, 'invalid_request')
        }
        if (parsed.data.googleIdToken) {
          if (!deps.googleAuth.isConfigured) {
            return fail(set, 503, 'google_auth_unavailable')
          }
          const verified = await deps.googleAuth.verify(parsed.data.googleIdToken)
          if (!verified) {
            return fail(set, 401, 'invalid_credentials')
          }
          const matchesAccount = session.account.googleSub
            ? verified.sub === session.account.googleSub
            : verified.emailVerified &&
              verified.email === session.account.email.trim().toLowerCase()
          if (!matchesAccount) {
            return fail(set, 401, 'invalid_credentials')
          }
        } else if (parsed.data.password) {
          if (!accountHasPassword(session.account)) {
            return fail(set, 401, 'invalid_credentials')
          }
          const passwordOk = await deps.identity.verify(
            session.account.email,
            parsed.data.password,
            session.account.passwordHash,
          )
          if (!passwordOk) {
            return fail(set, 401, 'invalid_credentials')
          }
        }
      }
      if (isGuestAccount(session.account) && deps.accounts.setDeviceQuotaAtLeast) {
        const rawDeviceId = request.headers.get('x-device-id')?.trim()
        const deviceKey =
          session.account.guestDeviceKey && session.account.guestDeviceKey.length > 0
            ? session.account.guestDeviceKey
            : rawDeviceId && DEVICE_ID_HEX_PATTERN.test(rawDeviceId)
              ? hashDeviceQuotaKey(rawDeviceId, deps.config.deviceQuotaSalt)
              : undefined
        if (deviceKey) {
          const now = deps.clock.now()
          const month = utcMonthKey(now)
          const accountUsed = effectiveQuotaUsedBytes(session.account, now)
          if (accountUsed > 0) {
            await deps.accounts.setDeviceQuotaAtLeast(deviceKey, month, accountUsed, now)
          }
        }
      }
      await revokeAllSessions(deps.kv, session.account.id)
      await deps.accounts.delete(session.account.id)
      await deps.identity.remove(session.account.id)
      return { ok: true }
    },

    async deletionRequest({
      body,
      request,
      set,
    }: {
      body: unknown
      request: Request
      set: Status
    }) {
      const parsed = deletionRequestSchema.safeParse(body)
      if (!parsed.success || !EMAIL.test(parsed.data.email)) {
        return fail(set, 400, 'invalid_request')
      }
      if (
        await rateLimited(
          deps.kv,
          `rate:deletion-req:${clientHash(request, deps.config.ipSalt)}`,
          5,
          3600,
        )
      ) {
        return fail(set, 429, 'rate_limited')
      }

      const email = parsed.data.email.toLowerCase()
      const ticketHash = createHash('sha256')
        .update(`deletion:${email}`)
        .digest('hex')
        .slice(0, 8)
        .toUpperCase()
      const ticketId = `DEL-${ticketHash}`

      const account = await deps.accounts.findByEmail(email)
      if (parsed.data.password) {
        if (!account || !accountHasPassword(account)) {
          return fail(set, 401, 'invalid_credentials')
        }
        const passwordOk = await deps.identity.verify(
          account.email,
          parsed.data.password,
          account.passwordHash,
        )
        if (!passwordOk) {
          return fail(set, 401, 'invalid_credentials')
        }
        await revokeAllSessions(deps.kv, account.id)
        await deps.accounts.delete(account.id)
        await deps.identity.remove(account.id)
        return {
          ok: true,
          ticketId,
          status: 'deleted_immediately' as const,
          accountDeleted: true,
        }
      }

      const record = {
        ticketId,
        email,
        accountId: account?.id ?? null,
        scope: parsed.data.scope ?? 'both',
        reason: parsed.data.reason ?? '',
        createdAt: deps.clock.now(),
      }
      if (deps.accounts.recordDeletionRequest) {
        await deps.accounts.recordDeletionRequest(record)
      }
      await deps.kv.set(`deletion-req:${ticketId}`, JSON.stringify(record), 7 * 86400)
      set.status = 202
      return {
        ok: true,
        ticketId,
        status: 'received' as const,
        accountDeleted: false,
      }
    },
  }
}
