// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { call, createTestApi } from '../../testing'

describe('sessions.router', () => {
  test('wires /v1/sessions* auth and validation gates', async () => {
    const { app } = await createTestApi()

    expect((await call(app, 'POST', '/v1/sessions', { body: {} })).status).toBe(400)
    expect((await call(app, 'POST', '/v1/sessions/google', { body: { idToken: 'bad' } })).status).toBe(400)
    expect(
      (
        await call(app, 'POST', '/v1/sessions/google', {
          body: { idToken: 'x'.repeat(30) },
        })
      ).status,
    ).toBe(503)
    expect((await call(app, 'DELETE', '/v1/sessions')).status).toBe(401)
    expect(
      (await call(app, 'GET', '/v1/sessions/google/desktop/callback?state=invalid')).status,
    ).toBe(400)
  })
})
