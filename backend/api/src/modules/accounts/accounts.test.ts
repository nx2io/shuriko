// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { call, createTestApi } from '../../testing'

describe('accounts module', () => {
  test('registers an email account, rejects duplicate emails, and exposes /v1/accounts/me', async () => {
    const { app, accounts } = await createTestApi()

    const created = await call(app, 'POST', '/v1/accounts', {
      body: { email: 'Alice@Example.com', password: 'strong-password-123' },
    })
    expect(created.status).toBe(201)
    const body = (await created.json()) as {
      token: string
      account: { id: string; email: string; plan: string; isGuest?: boolean }
    }
    expect(body.token).toBeTruthy()
    expect(body.account.email).toBe('alice@example.com')
    expect(body.account.plan).toBe('free')

    const stored = await accounts.findById(body.account.id)
    expect(stored?.billingAccountToken).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    )

    const duplicate = await call(app, 'POST', '/v1/accounts', {
      body: { email: 'alice@example.com', password: 'another-password-456' },
    })
    expect(duplicate.status).toBe(409)

    const status = await call(app, 'GET', '/v1/billing/status', { token: body.token })
    expect(status.status).toBe(200)
    const statusBody = (await status.json()) as {
      plan: string
      billingAccountToken: string
    }
    expect(statusBody.plan).toBe('free')
    expect(statusBody.billingAccountToken).toBe(stored?.billingAccountToken)
  })

  test('creates a guest account, upgrades to email/password preserving billingAccountToken, and rejects re-upgrade', async () => {
    const { app, accounts } = await createTestApi()

    const guestRes = await call(app, 'POST', '/v1/accounts/guest')
    expect(guestRes.status).toBe(201)
    const guest = (await guestRes.json()) as {
      token: string
      account: { id: string; isGuest: boolean }
    }
    expect(guest.account.isGuest).toBe(true)
    const before = await accounts.findById(guest.account.id)
    expect(before?.billingAccountToken).toBeTruthy()

    const upgradedRes = await call(app, 'POST', '/v1/accounts/upgrade', {
      token: guest.token,
      body: { email: 'upgraded@example.com', password: 'strong-password-123' },
    })
    expect(upgradedRes.status).toBe(200)
    const after = await accounts.findById(guest.account.id)
    expect(after?.isGuest).toBe(false)
    expect(after?.email).toBe('upgraded@example.com')
    expect(after?.billingAccountToken).toBe(before?.billingAccountToken)

    const secondUpgrade = await call(app, 'POST', '/v1/accounts/upgrade', {
      token: guest.token,
      body: { email: 'second@example.com', password: 'strong-password-123' },
    })
    expect(secondUpgrade.status).toBe(409)
  })

  test('deletes a registered account only with the matching password and revokes its session', async () => {
    const { app, accounts } = await createTestApi()

    const created = await call(app, 'POST', '/v1/accounts', {
      body: { email: 'delete-me@example.com', password: 'correct-password-123' },
    })
    const { token, account } = (await created.json()) as {
      token: string
      account: { id: string }
    }

    const wrongPw = await call(app, 'DELETE', '/v1/account', {
      token,
      body: { password: 'wrong-password-123' },
    })
    expect(wrongPw.status).toBe(401)
    expect(await accounts.findById(account.id)).not.toBeNull()

    const ok = await call(app, 'DELETE', '/v1/account', {
      token,
      body: { password: 'correct-password-123' },
    })
    expect(ok.status).toBe(200)
    expect(await accounts.findById(account.id)).toBeNull()

    const afterDelete = await call(app, 'GET', '/v1/billing/status', { token })
    expect(afterDelete.status).toBe(401)
  })
})
