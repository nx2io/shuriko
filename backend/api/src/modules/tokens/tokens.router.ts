import { Elysia } from 'elysia'

import type { ApiDeps } from '../../deps'
import { errorResponseTypeBox } from '../accounts/accounts.schema'
import { bearerAppCheckHeadersTypeBox } from '../billing/billing.schema'
import { nodeSecretHeadersTypeBox } from '../servers/servers.schema'
import { tokensController } from './tokens.controller'
import {
  grantBodyTypeBox,
  grantResponseTypeBox,
  redeemTokenBodyTypeBox,
  redeemTokenResponseTypeBox,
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
        summary: 'Request a blind-signing grant (single or batch)',
        operationId: 'tokenGrant',
        security: [{ bearerAuth: [], appCheck: [] }],
      },
      headers: bearerAppCheckHeadersTypeBox,
      body: grantBodyTypeBox,
      response: {
        200: grantResponseTypeBox,
        400: errorResponseTypeBox('invalid_request'),
        401: errorResponseTypeBox(['unauthorized', 'app_check_required', 'app_check_invalid']),
        402: errorResponseTypeBox(['ad_required', 'subscription_inactive']),
        403: errorResponseTypeBox([
          'invalid_nonce',
          'reward_pending',
          'nonce_expired',
          'quota_exceeded',
          'token_budget_exceeded',
          'legacy_token_sunset',
        ]),
        409: errorResponseTypeBox(['nonce_consumed', 'window_active']),
      },
    })
    .post('/v1/tokens/sign', (context) => tokens.sign(context), {
      detail: {
        tags: ['Tokens'],
        summary: 'Blind-sign one or a batch of blinded session token messages',
        operationId: 'tokenSign',
        security: [{ bearerAuth: [], appCheck: [] }],
      },
      headers: bearerAppCheckHeadersTypeBox,
      body: signBodyTypeBox,
      response: {
        200: signResponseTypeBox,
        400: errorResponseTypeBox('invalid_request'),
        401: errorResponseTypeBox(['unauthorized', 'app_check_required', 'app_check_invalid']),
        403: errorResponseTypeBox([
          'not_entitled',
          'token_budget_exceeded',
          'legacy_token_sunset',
        ]),
        429: errorResponseTypeBox('rate_limited'),
      },
    })
    .post('/v1/internal/tokens/redeem', (context) => tokens.redeem(context), {
      detail: {
        tags: ['Internal'],
        summary: 'Atomic central single-use blind-token redemption check (hash + exp only)',
        operationId: 'redeemToken',
        security: [{ nodeSecret: [] }],
      },
      headers: nodeSecretHeadersTypeBox,
      body: redeemTokenBodyTypeBox,
      response: {
        200: redeemTokenResponseTypeBox,
        400: errorResponseTypeBox('invalid_request'),
        401: errorResponseTypeBox('unauthorized'),
        403: errorResponseTypeBox(['token_expired', 'legacy_token_sunset']),
        409: errorResponseTypeBox('token_already_spent'),
        503: errorResponseTypeBox('redemption_store_unavailable'),
      },
    })
}
