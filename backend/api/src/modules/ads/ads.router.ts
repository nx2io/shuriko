import { Elysia } from 'elysia'

import type { ApiDeps } from '../../deps'
import { adsController } from './ads.controller'
import {
  bearerAppCheckHeadersTypeBox,
  bearerHeadersTypeBox,
  devEarnBodyTypeBox,
  devEarnResponseTypeBox,
  errorResponseTypeBox,
  nonceIdParamsTypeBox,
  nonceIssuedResponseTypeBox,
  nonceStatusResponseTypeBox,
  ssvQueryTypeBox,
  ssvResponseTypeBox,
} from './ads.schema'

export function adsRouter(deps: ApiDeps) {
  const ads = adsController(deps)
  return new Elysia({ normalize: false })
    .post('/v1/ads/nonce', (context) => ads.nonce(context), {
      detail: {
        tags: ['Ads'],
        operationId: 'adNonce',
        summary: 'Issue ad reward nonce',
        description:
          'Issues a short-lived, unlinkable nonce for AdMob Server-Side Verification when the account is eligible for ad renewal.',
        security: [{ bearerAuth: [], appCheck: [] }],
      },
      headers: bearerAppCheckHeadersTypeBox,
      response: {
        200: nonceIssuedResponseTypeBox,
        401: errorResponseTypeBox('Missing session or failed App Check', [
          'unauthorized',
          'app_check_required',
        ]),
        409: errorResponseTypeBox(
          'Account is paid or has more than 15 minutes remaining on current access window',
          ['window_active'],
        ),
        429: errorResponseTypeBox('Daily ad nonce rate limit exceeded', ['rate_limited']),
      },
    })
    .get('/v1/ads/nonce/:id', (context) => ads.status(context), {
      detail: {
        tags: ['Ads'],
        operationId: 'adNonceStatus',
        summary: 'Get ad nonce status',
        description: 'Checks whether an issued ad nonce is still pending or has been earned.',
        security: [{ bearerAuth: [] }],
      },
      params: nonceIdParamsTypeBox,
      headers: bearerHeadersTypeBox,
      response: {
        200: nonceStatusResponseTypeBox,
        401: errorResponseTypeBox('Missing or invalid Bearer session token', ['unauthorized']),
        404: errorResponseTypeBox('Nonce does not exist or has expired', ['unknown_nonce']),
      },
    })
    .post('/v1/ads/dev-earn', (context) => ads.devEarn(context), {
      detail: {
        tags: ['Ads'],
        operationId: 'devEarn',
        summary: 'Mark ad nonce earned (development)',
        description:
          'Development-only endpoint that marks an issued ad nonce as earned without an AdMob SSV callback.',
        security: [{ bearerAuth: [] }],
      },
      headers: bearerHeadersTypeBox,
      body: devEarnBodyTypeBox,
      response: {
        200: devEarnResponseTypeBox,
        400: errorResponseTypeBox('Invalid nonce format in request body', ['invalid_request']),
        401: errorResponseTypeBox('Missing or invalid Bearer session token', ['unauthorized']),
        404: errorResponseTypeBox('Disabled outside development environment or nonce is unknown', [
          'not_found',
          'unknown_nonce',
        ]),
      },
    })
    .post('/v1/ads/no-fill', (context) => ads.noFill(context), {
      detail: {
        tags: ['Ads'],
        operationId: 'adNoFill',
        summary: 'Claim fallback session when AdMob has no ad inventory',
        description:
          'Marks a previously issued ad nonce as earned when AdMob returns NO_FILL (no ad inventory available).',
        security: [{ bearerAuth: [], appCheck: [] }],
      },
      headers: bearerAppCheckHeadersTypeBox,
      body: devEarnBodyTypeBox,
      response: {
        200: devEarnResponseTypeBox,
        400: errorResponseTypeBox('Invalid nonce format in request body', ['invalid_request']),
        401: errorResponseTypeBox('Missing session or failed App Check', [
          'unauthorized',
          'app_check_required',
        ]),
        404: errorResponseTypeBox('Nonce is unknown or expired', ['unknown_nonce']),
      },
    })
    .get('/v1/ads/ssv', (context) => ads.ssv(context), {
      detail: {
        tags: ['Ads'],
        operationId: 'adSsv',
        summary: 'AdMob SSV callback',
        description:
          'Verifies Google AdMob Server-Side Verification ECDSA signatures and marks the custom_data nonce as earned.',
      },
      query: ssvQueryTypeBox,
      response: {
        200: ssvResponseTypeBox,
        400: errorResponseTypeBox('Invalid AdMob SSV ECDSA signature or query string', [
          'invalid_signature',
        ]),
      },
    })
}
