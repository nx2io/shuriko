import { Elysia } from 'elysia'

import type { ApiDeps } from '../../deps'
import { errorResponseTypeBox } from '../accounts/accounts.schema'
import { bearerHeadersTypeBox } from '../billing/billing.schema'
import { serversController } from './servers.controller'
import {
  heartbeatBodyTypeBox,
  heartbeatResponseTypeBox,
  nodeSecretHeadersTypeBox,
  serversListResponseTypeBox,
} from './servers.schema'

export function serversRouter(deps: ApiDeps) {
  const servers = serversController(deps)
  return new Elysia({ normalize: false })
    .get('/v1/servers', (context) => servers.list(context), {
      detail: {
        tags: ['Servers'],
        summary: 'List active VPN exit nodes visible to the caller tier',
        operationId: 'servers',
        security: [{ bearerAuth: [] }],
      },
      headers: bearerHeadersTypeBox,
      response: {
        200: serversListResponseTypeBox,
        401: errorResponseTypeBox('unauthorized'),
      },
    })
    .post('/v1/internal/nodes/heartbeat', (context) => servers.heartbeat(context), {
      detail: {
        tags: ['Internal'],
        summary: 'Exit node heartbeat',
        operationId: 'heartbeat',
        security: [{ nodeSecret: [] }],
      },
      headers: nodeSecretHeadersTypeBox,
      body: heartbeatBodyTypeBox,
      response: {
        200: heartbeatResponseTypeBox,
        400: errorResponseTypeBox('invalid_request'),
        401: errorResponseTypeBox('unauthorized'),
      },
    })
}
