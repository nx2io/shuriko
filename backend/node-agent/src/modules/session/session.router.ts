import { Elysia } from 'elysia'

import type { WireGuard } from '../../infra/wireguard'
import { sessionController } from './session.controller'
import type { PeerSession, RedeemDeps } from './session.service'

export function sessionRouter(
  deps: RedeemDeps & { driver: WireGuard },
  sessions: Map<string, PeerSession>,
  byToken: Map<string, string>,
  used: Set<string>,
  spentTokens: Map<string, number>,
) {
  const session = sessionController(deps, sessions, byToken, used, spentTokens)
  return new Elysia().post('/v1/session', (context) => session.open(context))
}
