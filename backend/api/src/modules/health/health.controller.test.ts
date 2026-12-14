// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { loadConfig } from '../../config'
import { Metrics } from '../../shared/metrics'
import { healthController } from './health.controller'

describe('health.controller', () => {
  test('live() returns { ok: true }', () => {
    const controller = healthController({
      config: loadConfig({}),
      metrics: new Metrics(),
    } as never)
    expect(controller.live()).toEqual({ ok: true })
  })

  test('metrics() is open in development and requires timing-safe NODE_SECRET Bearer auth in production', async () => {
    const metrics = new Metrics()
    metrics.inc('/healthz', 200)

    const devController = healthController({
      config: loadConfig({ APP_ENV: 'development' }),
      metrics,
    } as never)
    const devRes = devController.metrics()
    expect(devRes.status).toBe(200)
    expect(await devRes.text()).toContain('http_requests_total{route="/healthz",status="2xx"} 1')

    const prodConfig = loadConfig({
      APP_ENV: 'production',
      TOKEN_SIGNING_KEY_PEM: '-----BEGIN PRIVATE KEY-----\nA\n-----END PRIVATE KEY-----',
      PLAY_BILLING_MODE: 'live',
      ADS_MODE: 'live',
      GOOGLE_SERVICE_ACCOUNT: '{}',
      APP_CHECK_PROJECT_NUMBER: '123',
      REDIS_URL: 'redis://127.0.0.1:6379',
      FIREBASE_PROJECT_ID: 'vpn-test',
      FIREBASE_API_KEY: 'key',
      NODE_SECRET: 'production-node-secret-must-be-long',
    })
    const prodController = healthController({ config: prodConfig, metrics } as never)

    expect(prodController.metrics(new Request('http://vpn.local/metrics')).status).toBe(401)
    expect(
      prodController.metrics(
        new Request('http://vpn.local/metrics', { headers: { authorization: 'Bearer wrong' } }),
      ).status,
    ).toBe(401)

    const ok = prodController.metrics(
      new Request('http://vpn.local/metrics', {
        headers: { authorization: `Bearer ${prodConfig.nodeSecret}` },
      }),
    )
    expect(ok.status).toBe(200)
    expect(ok.headers.get('content-type')).toContain('text/plain')
  })
})
