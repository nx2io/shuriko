// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { decodeInfo, finalizeToken, prepareAndBlind, verifyToken } from '@vpn/token'

import { call, createTestApi } from '../../testing'
import { signerFromPrivateKey } from './tokens.service'

describe('tokens module', () => {
  test('signerFromPrivateKey reports 256-byte modulus for 2048-bit RSA test key', async () => {
    const { privateKey, signer } = await createTestApi()
    const built = await signerFromPrivateKey(privateKey, signer.publicKeyPem, 'kid-test')
    expect(built.kid).toBe('kid-test')
    expect(built.modulusBytes).toBe(256)
    expect(built.publicKeyPem).toContain('PUBLIC KEY')
  })

  test('grants, blind-signs, verifies an unlinkable token, and prevents double-signing or cross-account burn', async () => {
    const { app, publicKey, clock } = await createTestApi()

    const user1Res = await call(app, 'POST', '/v1/accounts', {
      body: { email: 'tok1@example.com', password: 'strong-password-123' },
    })
    const { token: token1 } = (await user1Res.json()) as { token: string }

    const user2Res = await call(app, 'POST', '/v1/accounts', {
      body: { email: 'tok2@example.com', password: 'strong-password-123' },
    })
    const { token: token2 } = (await user2Res.json()) as { token: string }

    const grantRes = await call(app, 'POST', '/v1/tokens/grant', { token: token1 })
    expect(grantRes.status).toBe(200)
    const grant = (await grantRes.json()) as {
      grantId: string
      info: string
      publicKey: string
      kid: string
    }

    const infoBytes = new Uint8Array(Buffer.from(grant.info, 'base64'))
    const decoded = decodeInfo(infoBytes)
    expect(decoded.tier).toBe('free')
    expect(decoded.kid).toBe(grant.kid)

    const message = crypto.getRandomValues(new Uint8Array(32))
    const blinded = await prepareAndBlind(publicKey, message, infoBytes)
    const blindedB64 = Buffer.from(blinded.blindedMsg).toString('base64')

    // Another account cannot burn user1's grant
    const stolen = await call(app, 'POST', '/v1/tokens/sign', {
      token: token2,
      body: { grantId: grant.grantId, blindedMsg: blindedB64 },
    })
    expect(stolen.status).toBe(400)

    // User1 signs and unblinds successfully
    const signRes = await call(app, 'POST', '/v1/tokens/sign', {
      token: token1,
      body: { grantId: grant.grantId, blindedMsg: blindedB64 },
    })
    expect(signRes.status).toBe(200)
    const { blindSig } = (await signRes.json()) as { blindSig: string }

    const signature = await finalizeToken(
      publicKey,
      new Uint8Array(Buffer.from(blindSig, 'base64')),
      blinded.inv,
    )
    const valid = await verifyToken(publicKey, signature, blinded.prepared, infoBytes)
    expect(valid).toBe(true)
    expect(decoded.exp).toBeGreaterThan(Math.floor(clock.now() / 1000))

    // Replaying the same grantId is rejected
    const replay = await call(app, 'POST', '/v1/tokens/sign', {
      token: token1,
      body: { grantId: grant.grantId, blindedMsg: blindedB64 },
    })
    expect(replay.status).toBe(400)
  })
})
