// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { call, createTestApi } from '../../testing'

describe('tokens.router', () => {
  test('GET /v1/token-key returns public key and kid, and auth guards protect token endpoints', async () => {
    const { app, signer } = await createTestApi()

    const keyRes = await call(app, 'GET', '/v1/token-key')
    expect(keyRes.status).toBe(200)
    expect(await keyRes.json()).toEqual({ kid: signer.kid, publicKey: signer.publicKeyPem })

    expect((await call(app, 'POST', '/v1/tokens/grant')).status).toBe(401)
    expect((await call(app, 'POST', '/v1/tokens/sign', { body: {} })).status).toBe(401)
    expect((await call(app, 'POST', '/v1/internal/tokens/redeem', { body: {} })).status).toBe(401)
  })
})
