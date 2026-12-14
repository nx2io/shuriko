// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { call, createSignedInAccount, createTestApi } from '../../testing'

describe('accounts.router', () => {
  test('wires all /v1/accounts* and /v1/account routes and enforces auth/validation', async () => {
    const { app } = await createTestApi()

    expect((await call(app, 'POST', '/v1/accounts', { body: {} })).status).toBe(400)
    expect((await call(app, 'POST', '/v1/accounts/upgrade', { body: {} })).status).toBe(401)
    expect((await call(app, 'POST', '/v1/accounts/upgrade/google', { body: {} })).status).toBe(401)
    expect((await call(app, 'DELETE', '/v1/account')).status).toBe(401)

    // Inline guest upgrade via POST /v1/accounts with Bearer guest token
    const guest = await createSignedInAccount(app, { guest: true })
    const inlineUpgrade = await call(app, 'POST', '/v1/accounts', {
      token: guest.token,
      headers: { 'x-forwarded-for': 'router-inline-ip' },
      body: { email: 'inline@example.com', password: 'strong-password-123' },
    })
    expect(inlineUpgrade.status).toBe(201)
    const upgradedBody = (await inlineUpgrade.json()) as { account: { id: string; isGuest: boolean } }
    expect(upgradedBody.account.id).toBe(guest.account.id)
    expect(upgradedBody.account.isGuest).toBe(false)
  })
})
