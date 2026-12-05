import type { ApiDeps } from '../../deps'
import type { Kv } from '../../infra/store'
import { SESSION_PREFIX } from '../../shared/access'

export async function createSession(deps: ApiDeps, accountId: string): Promise<string> {
  const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')
  await deps.kv.set(`${SESSION_PREFIX}${token}`, accountId, deps.config.sessionTtlSeconds)
  await deps.kv.sadd(`sessions:${accountId}`, token, deps.config.sessionTtlSeconds)
  return token
}

export async function revokeSession(kv: Kv, accountId: string, token: string) {
  await kv.del(`${SESSION_PREFIX}${token}`)
  await kv.srem(`sessions:${accountId}`, token)
}

export async function revokeAllSessions(kv: Kv, accountId: string) {
  for (const token of await kv.smembers(`sessions:${accountId}`)) {
    await kv.del(`${SESSION_PREFIX}${token}`)
  }
  await kv.del(`sessions:${accountId}`)
}
