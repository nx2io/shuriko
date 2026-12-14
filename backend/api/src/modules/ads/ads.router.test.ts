// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { call, createSignedInAccount, createTestApi } from '../../testing'

describe('ads.router', () => {
  test('wires /v1/ads/* endpoints with auth and validation', async () => {
    const { app } = await createTestApi({ env: { ADS_ENABLED: 'true', ADS_MODE: 'stub' } })

    expect((await call(app, 'POST', '/v1/ads/nonce')).status).toBe(401)
    expect((await call(app, 'GET', '/v1/ads/nonce/some-missing-nonce')).status).toBe(401)
    expect((await call(app, 'POST', '/v1/ads/no-fill', { body: {} })).status).toBe(401)

    const { token } = await createSignedInAccount(app)
    expect((await call(app, 'GET', '/v1/ads/nonce/does-not-exist-123', { token })).status).toBe(404)
    expect((await call(app, 'POST', '/v1/ads/no-fill', { token, body: { nonce: 'short' } })).status).toBe(400)
  })
})
