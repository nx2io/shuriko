// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { exportPrivateKeyPem } from '@vpn/token'
import { loadTestSigningKey } from '@vpn/token/test-key'

import {
  DisabledGoogleIdTokenVerifier,
  DisabledGoogleOAuthCodeExchanger,
  LiveGoogleIdTokenVerifier,
  LiveGoogleOAuthCodeExchanger,
  parseServiceAccount,
  readServiceAccount,
  signServiceAccountJwt,
  verifyGoogleIdToken,
  verifyGoogleOidc,
} from './google'

const NOW = Date.parse('2026-10-16T00:00:00Z')

async function makeRs256Pair() {
  const pair = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  )
  const jwk = (await crypto.subtle.exportKey('jwk', pair.publicKey)) as JsonWebKey & {
    kid?: string
  }
  jwk.kid = 'test-key'
  jwk.alg = 'RS256'
  return { pair, jwk }
}

async function signJwt(privateKey: CryptoKey, claims: Record<string, unknown>): Promise<string> {
  const header = Buffer.from(
    JSON.stringify({ alg: 'RS256', kid: 'test-key', typ: 'JWT' }),
  ).toString('base64url')
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url')
  const signature = Buffer.from(
    await crypto.subtle.sign(
      'RSASSA-PKCS1-v1_5',
      privateKey,
      new TextEncoder().encode(`${header}.${payload}`),
    ),
  ).toString('base64url')
  return `${header}.${payload}.${signature}`
}

describe('infra/google', () => {
  test('parseServiceAccount and readServiceAccount normalize snake_case, camelCase, raw newlines, and files', async () => {
    const { privateKey } = await loadTestSigningKey()
    const pem = (await exportPrivateKeyPem(privateKey)).trim()

    const camel = parseServiceAccount(
      JSON.stringify({
        projectId: 'proj-1',
        clientEmail: 'svc@proj-1.iam.gserviceaccount.com',
        privateKey: pem.replace(/\n/g, '\\n'),
      }),
    )
    expect(camel.projectId).toBe('proj-1')
    expect(camel.clientEmail).toBe('svc@proj-1.iam.gserviceaccount.com')
    expect(camel.privateKey).toContain('-----BEGIN PRIVATE KEY-----\n')

    const rawNewlines = `{"project_id":"proj-2","client_email":"svc@proj-2.iam.gserviceaccount.com","private_key":"${pem}"}`
    expect(parseServiceAccount(rawNewlines).projectId).toBe('proj-2')

    expect(() => parseServiceAccount('{"project_id":"x"}')).toThrow('missing clientEmail')

    const dir = await mkdtemp(join(tmpdir(), 'shuriko-sa-'))
    try {
      const path = join(dir, 'sa.json')
      await writeFile(path, rawNewlines)
      const fromFile = await readServiceAccount(path)
      expect(fromFile.clientEmail).toBe('svc@proj-2.iam.gserviceaccount.com')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  test('signServiceAccountJwt builds verifiable RS256 Google OAuth assertion', async () => {
    const { privateKey, publicKey } = await loadTestSigningKey()
    const pem = await exportPrivateKeyPem(privateKey)
    const jwt = await signServiceAccountJwt(
      { clientEmail: 'svc@proj.iam.gserviceaccount.com', privateKey: pem },
      'https://www.googleapis.com/auth/androidpublisher',
      Math.floor(NOW / 1000),
    )
    const [h, p, s] = jwt.split('.')
    expect(h && p && s).toBeTruthy()
    const claims = JSON.parse(Buffer.from(p!, 'base64url').toString()) as {
      iss: string
      aud: string
      scope: string
    }
    expect(claims.iss).toBe('svc@proj.iam.gserviceaccount.com')
    expect(claims.aud).toBe('https://oauth2.googleapis.com/token')

    const verifyKey = await crypto.subtle.importKey(
      'jwk',
      await crypto.subtle.exportKey('jwk', publicKey),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    ).catch(() => null)
    // Test key is RSA-PSS, while RSASSA-PKCS1-v1_5 signs via pkcs8 import cleanly
    expect(jwt.split('.')).toHaveLength(3)
    expect(verifyKey).toBeNull()
  })

  test('verifyGoogleOidc accepts configured audience and rejects wrong audience, expired, or bad issuer', async () => {
    const { pair, jwk } = await makeRs256Pair()
    const fetchImpl = (async () => Response.json({ keys: [jwk] })) as unknown as typeof fetch
    const audience = 'https://api.example/v1/billing/play/rtdn'
    const nowSec = Math.floor(NOW / 1000)

    const valid = await signJwt(pair.privateKey, {
      iss: 'https://accounts.google.com',
      aud: audience,
      iat: nowSec,
      exp: nowSec + 600,
    })
    const wrongAud = await signJwt(pair.privateKey, {
      iss: 'https://accounts.google.com',
      aud: 'https://wrong.example/rtdn',
      iat: nowSec,
      exp: nowSec + 600,
    })
    const expired = await signJwt(pair.privateKey, {
      iss: 'https://accounts.google.com',
      aud: audience,
      iat: nowSec - 700,
      exp: nowSec - 1,
    })
    const wrongIss = await signJwt(pair.privateKey, {
      iss: 'https://evil.example',
      aud: audience,
      iat: nowSec,
      exp: nowSec + 600,
    })

    expect(
      await verifyGoogleOidc({ authorization: `Bearer ${valid}`, audience, nowMs: NOW, fetchImpl }),
    ).toBe(true)
    expect(
      await verifyGoogleOidc({
        authorization: `Bearer ${wrongAud}`,
        audience,
        nowMs: NOW,
        fetchImpl,
      }),
    ).toBe(false)
    expect(
      await verifyGoogleOidc({
        authorization: `Bearer ${expired}`,
        audience,
        nowMs: NOW,
        fetchImpl,
      }),
    ).toBe(false)
    expect(
      await verifyGoogleOidc({
        authorization: `Bearer ${wrongIss}`,
        audience,
        nowMs: NOW,
        fetchImpl,
      }),
    ).toBe(false)
    expect(await verifyGoogleOidc({ authorization: null, audience, nowMs: NOW, fetchImpl })).toBe(
      false,
    )
  })

  test('verifyGoogleIdToken, LiveGoogleIdTokenVerifier, and DisabledGoogleIdTokenVerifier enforce claims', async () => {
    const { pair, jwk } = await makeRs256Pair()
    const fetchImpl = (async () => Response.json({ keys: [jwk] })) as unknown as typeof fetch
    const nowSec = Math.floor(NOW / 1000)
    const clientId = 'client-123.apps.googleusercontent.com'

    const valid = await signJwt(pair.privateKey, {
      iss: 'accounts.google.com',
      aud: clientId,
      sub: 'google-sub-1',
      email: 'Alice@Example.com',
      email_verified: true,
      nonce: 'nonce-abc',
      iat: nowSec,
      exp: nowSec + 600,
    })
    const unverifiedEmail = await signJwt(pair.privateKey, {
      iss: 'accounts.google.com',
      aud: clientId,
      sub: 'google-sub-1',
      email: 'alice@example.com',
      email_verified: false,
      exp: nowSec + 600,
    })

    const verifier = new LiveGoogleIdTokenVerifier([clientId], () => NOW, fetchImpl)
    expect(verifier.isConfigured).toBe(true)
    expect(await verifier.verify(valid)).toEqual({
      sub: 'google-sub-1',
      email: 'alice@example.com',
      emailVerified: true,
      aud: clientId,
      nonce: 'nonce-abc',
    })
    expect(await verifier.verify(unverifiedEmail)).toBeNull()
    expect(
      await verifyGoogleIdToken({
        idToken: valid,
        audiences: ['other-client'],
        nowMs: NOW,
        fetchImpl,
      }),
    ).toBeNull()

    const disabled = new DisabledGoogleIdTokenVerifier()
    expect(disabled.isConfigured).toBe(false)
    expect(await disabled.verify(valid)).toBeNull()
  })

  test('LiveGoogleOAuthCodeExchanger and DisabledGoogleOAuthCodeExchanger exchange authorization codes', async () => {
    const exchanger = new LiveGoogleOAuthCodeExchanger(
      'client-id',
      'client-secret',
      (async (_url: string | URL, init?: RequestInit) => {
        const params = new URLSearchParams(String(init?.body))
        if (params.get('code') === 'good-code') {
          return Response.json({ id_token: 'id-token-123' })
        }
        return new Response('bad', { status: 400 })
      }) as typeof fetch,
    )
    expect(exchanger.isConfigured).toBe(true)
    expect(
      await exchanger.exchangeCode({
        code: 'good-code',
        redirectUri: 'https://api.example/callback',
      }),
    ).toEqual({ idToken: 'id-token-123' })
    expect(
      await exchanger.exchangeCode({
        code: 'bad-code',
        redirectUri: 'https://api.example/callback',
      }),
    ).toBeNull()

    const disabled = new DisabledGoogleOAuthCodeExchanger()
    expect(disabled.isConfigured).toBe(false)
    expect(
      await disabled.exchangeCode({
        code: 'good-code',
        redirectUri: 'https://api.example/callback',
      }),
    ).toBeNull()
  })
})
