import { swagger } from '@elysiajs/swagger'
import { Elysia } from 'elysia'

import type { ApiDeps } from './deps'
import { accountsRouter } from './modules/accounts/accounts.router'
import { adsRouter } from './modules/ads/ads.router'
import { billingRouter } from './modules/billing/billing.router'
import { healthRouter } from './modules/health/health.router'
import { serversRouter } from './modules/servers/servers.router'
import { sessionsRouter } from './modules/sessions/sessions.router'
import { tokensRouter } from './modules/tokens/tokens.router'
import { routeTemplate } from './shared/log'

export type { ApiDeps, NodeRecord, Signer } from './deps'
export { signerFromPrivateKey } from './modules/tokens/tokens.service'

export function createApi(deps: ApiDeps) {
  const starts = new WeakMap<Request, number>()

  let app = new Elysia({ normalize: false })
  if (deps.config.appEnv !== 'production') {
    app = app.use(
      swagger({
        path: '/swagger',
        documentation: {
          info: {
            title: 'VPN control plane',
            version: '1.0.0',
            description:
              'HTTP API for account signup, session management, billing, blind-signed session tokens, and exit-node discovery.',
          },
          tags: [
            {
              name: 'Health',
              description: 'Health check and Prometheus metrics endpoints.',
            },
            {
              name: 'Accounts',
              description: 'Account registration and deletion.',
            },
            {
              name: 'Sessions',
              description: 'Session login and revocation.',
            },
            {
              name: 'Billing',
              description:
                'Subscription entitlement status, checkout, receipt validation, and billing webhooks.',
            },
            {
              name: 'Ads',
              description: 'Rewarded ad nonces and Google AdMob Server-Side Verification (SSV).',
            },
            {
              name: 'Tokens',
              description: 'RSA-PSS blind-signing public key, grant issuance, and token signing.',
            },
            {
              name: 'Servers',
              description: 'Active VPN exit node discovery.',
            },
            {
              name: 'Internal',
              description: 'Internal node-agent reporting endpoints.',
            },
          ],
          components: {
            securitySchemes: {
              bearerAuth: {
                type: 'http',
                scheme: 'bearer',
                description: 'Session token (`Bearer <sessionToken>`) or Firebase ID token.',
              },
              appCheck: {
                type: 'apiKey',
                in: 'header',
                name: 'X-Firebase-AppCheck',
                description:
                  'Firebase App Check token required when App Check enforcement is enabled.',
              },
              nodeSecret: {
                type: 'http',
                scheme: 'bearer',
                description: 'Shared secret (`Bearer <NODE_SECRET>`) used by exit-node agents.',
              },
              googleOidc: {
                type: 'http',
                scheme: 'bearer',
                bearerFormat: 'JWT',
                description:
                  'Google Pub/Sub OIDC push token (`Bearer <OIDC_JWT>`) for Play RTDN webhooks.',
              },
            },
          },
        },
      }),
    )
  }

  return app
    .onBeforeHandle(({ request }) => {
      starts.set(request, performance.now())
    })
    .onAfterHandle(({ request, route, set }) => {
      const status = Number(set.status ?? 200)
      deps.telemetry?.request(route, status, elapsedMs(starts.get(request)))
      record(deps, request, status, starts.get(request))
    })
    .onError(({ code, error, set, request, route }) => {
      const status =
        code === 'VALIDATION' || code === 'PARSE' ? 400 : code === 'NOT_FOUND' ? 404 : 500
      set.status = status
      deps.telemetry?.request(route, status, elapsedMs(starts.get(request)))
      if (status === 500) {
        deps.telemetry?.capture(error)
      }
      record(deps, request, status, starts.get(request), code as string)
      if (status === 400) {
        return { error: 'invalid_request' }
      }
      if (status === 404) {
        return { error: 'not_found' }
      }
      return { error: 'internal' }
    })
    .use(healthRouter(deps))
    .use(accountsRouter(deps))
    .use(sessionsRouter(deps))
    .use(billingRouter(deps))
    .use(adsRouter(deps))
    .use(tokensRouter(deps))
    .use(serversRouter(deps))
}

function elapsedMs(started: number | undefined): number {
  return Math.max(0, Math.round(performance.now() - (started ?? performance.now())))
}

function record(
  deps: ApiDeps,
  request: Request,
  status: number,
  started: number | undefined,
  err?: string,
) {
  const route = routeTemplate(new URL(request.url).pathname)
  deps.metrics.inc(route, status)
  // Suppress per-request stdout logs on /v1/tokens/sign and /v1/internal/tokens/redeem
  // (unless an error occurred) so external log collectors cannot correlate signing timestamps
  // with node redemption / session setup calls.
  if ((route === '/v1/tokens/sign' || route === '/v1/internal/tokens/redeem') && !err) {
    return
  }
  deps.log.info({
    msg: err ? 'error' : 'request',
    route,
    status,
    durationMs: elapsedMs(started),
    ...(err ? { err } : {}),
  })
}
