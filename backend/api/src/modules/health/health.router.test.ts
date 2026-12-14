// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { call, createTestApi } from '../../testing'

describe('health.router', () => {
  test('GET /healthz returns ok: true and GET /metrics enforces production Bearer auth', async () => {
    const dev = await createTestApi({ appEnv: 'development' })
    const devHealth = await call(dev.app, 'GET', '/healthz')
    expect(devHealth.status).toBe(200)
    expect(await devHealth.json()).toEqual({ ok: true })

    const devMetrics = await call(dev.app, 'GET', '/metrics')
    expect(devMetrics.status).toBe(200)
    expect(devMetrics.headers.get('content-type')).toContain('text/plain')

    const prod = await createTestApi({ appEnv: 'production' })
    expect((await call(prod.app, 'GET', '/healthz')).status).toBe(200)
    expect((await call(prod.app, 'GET', '/metrics')).status).toBe(401)
    expect((await call(prod.app, 'GET', '/metrics', { token: 'wrong-secret' })).status).toBe(401)
    const ok = await call(prod.app, 'GET', '/metrics', { token: prod.config.nodeSecret })
    expect(ok.status).toBe(200)
    expect(ok.headers.get('content-type')).toContain('text/plain')
  })
})
