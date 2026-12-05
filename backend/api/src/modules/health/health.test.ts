// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { call, createTestApi } from '../../testing'

describe('health module', () => {
  test('GET /healthz returns ok: true in both development and production', async () => {
    const dev = await createTestApi({ appEnv: 'development' })
    const devRes = await call(dev.app, 'GET', '/healthz')
    expect(devRes.status).toBe(200)
    expect(await devRes.json()).toEqual({ ok: true })

    const prod = await createTestApi({ appEnv: 'production' })
    const prodRes = await call(prod.app, 'GET', '/healthz')
    expect(prodRes.status).toBe(200)
    expect(await prodRes.json()).toEqual({ ok: true })
  })

  test('GET /metrics is open in development and requires NODE_SECRET Bearer auth in production', async () => {
    const dev = await createTestApi({ appEnv: 'development' })
    const devMetrics = await call(dev.app, 'GET', '/metrics')
    expect(devMetrics.status).toBe(200)
    expect(devMetrics.headers.get('content-type')).toContain('text/plain')

    const prod = await createTestApi({ appEnv: 'production' })
    const unauth = await call(prod.app, 'GET', '/metrics')
    expect(unauth.status).toBe(401)

    const wrong = await call(prod.app, 'GET', '/metrics', { token: 'wrong-secret' })
    expect(wrong.status).toBe(401)

    const ok = await call(prod.app, 'GET', '/metrics', { token: prod.config.nodeSecret })
    expect(ok.status).toBe(200)
    expect(ok.headers.get('content-type')).toContain('text/plain')
  })
})
