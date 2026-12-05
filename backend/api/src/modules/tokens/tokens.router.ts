import { Elysia } from 'elysia'

import type { ApiDeps } from '../../deps'
import { errorResponseTypeBox } from '../accounts/accounts.schema'
import { bearerAppCheckHeadersTypeBox } from '../billing/billing.schema'
import { tokensController } from './tokens.controller'
import {
  grantBodyTypeBox,
  grantResponseTypeBox,
  signBodyTypeBox,
  signResponseTypeBox,
  tokenKeyResponseTypeBox,
} from './tokens.schema'

export function tokensRouter(deps: ApiDeps) {
  const tokens = tokensController(deps)
  return new Elysia({ normalize: false })
    .get('/v1/token-key', () => tokens.key(), {
      detail: {
        tags: ['Tokens'],
        summary: 'RSA blind-signing public key',
        operationId: 'tokenKey',
      },
      response: {
        200: tokenKeyResponseTypeBox,
      },
    })
    .post('/v1/tokens/grant', (context) => tokens.grant(context), {
      detail: {
        tags: ['Tokens'],
        summary: 'Request a blind-signing grant',
        operationId: 'tokenGrant',
        security: [{ bearerAuth: [], appCheck: [] }],
      },
      headers: bearerAppCheckHeadersTypeBox,
      body: grantBodyTypeBox,
      response: {
        200: grantResponseTypeBox,
        400: errorResponseTypeBox('invalid_request'),
        401: errorResponseTypeBox(['unauthorized', 'app_check_required', 'app_check_invalid']),
        402: errorResponseTypeBox('ad_required'),
        403: errorResponseTypeBox(['invalid_nonce', 'reward_pending', 'nonce_expired']),
        409: errorResponseTypeBox('nonce_consumed'),
      },
    })
    .post('/v1/tokens/sign', (context) => tokens.sign(context), {
      detail: {
        tags: ['Tokens'],
        summary: 'Blind-sign a blinded session token message',
        operationId: 'tokenSign',
        security: [{ bearerAuth: [], appCheck: [] }],
      },
      headers: bearerAppCheckHeadersTypeBox,
      body: signBodyTypeBox,
      response: {
        200: signResponseTypeBox,
        400: errorResponseTypeBox('invalid_request'),
        401: errorResponseTypeBox(['unauthorized', 'app_check_required', 'app_check_invalid']),
        403: errorResponseTypeBox(['invalid_grant', 'grant_used', 'grant_expired']),
        429: errorResponseTypeBox('rate_limited'),
      },
    })
}
