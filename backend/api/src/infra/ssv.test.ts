// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import {
  derToRaw,
  googleAdKeyLoader,
  importEcSpki,
  KeyedAdVerifier,
  rawToDer,
  signSsv,
  splitSsvQuery,
  verifyEcdsaDer,
} from './ssv'

describe('infra/ssv', () => {
  test('splitSsvQuery extracts signed content, signature, key_id, custom_data, and transaction_id', () => {
    const query = 'ad_network=test&custom_data=nonce-1&transaction_id=tx-1&signature=SIG&key_id=7'
    expect(splitSsvQuery(query)).toEqual({
      content: 'ad_network=test&custom_data=nonce-1&transaction_id=tx-1',
      signature: 'SIG',
      keyId: '7',
      customData: 'nonce-1',
      transactionId: 'tx-1',
    })
    expect(splitSsvQuery('custom_data=x&transaction_id=tx-1')).toBeNull()
    expect(splitSsvQuery('signature=SIG&key_id=7')).toBeNull()
  })

  test('rawToDer and derToRaw round-trip 64-byte ECDSA signatures', () => {
    const raw = new Uint8Array(64)
    raw[0] = 0x80 // triggers leading 0x00 pad in DER
    raw[31] = 0x01
    raw[32] = 0x00
    raw[33] = 0x7f
    const der = rawToDer(raw)
    expect(der[0]).toBe(0x30)
    expect(derToRaw(der)).toEqual(raw)
    expect(derToRaw(new Uint8Array([0x00, 0x01]))).toBeNull()
  })

  test('signSsv, verifyEcdsaDer, and KeyedAdVerifier verify valid callbacks and reject tampering', async () => {
    const key = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
      'sign',
      'verify',
    ])
    const verifier = new KeyedAdVerifier(async () => new Map([['7', key.publicKey]]))

    const content = 'ad_network=test&custom_data=my-nonce&transaction_id=tx-1'
    const sig = await signSsv(key.privateKey, content)
    expect(await verifyEcdsaDer(key.publicKey, sig, content)).toBe(true)

    const validQuery = `${content}&signature=${encodeURIComponent(sig)}&key_id=7`
    const verified = await verifier.verify(validQuery)
    expect(verified?.customData).toBe('my-nonce')
    expect(verified?.transactionId).toBe('tx-1')

    expect(
      await verifier.verify(`${content}&signature=${encodeURIComponent(sig)}&key_id=999`),
    ).toBeNull()
    expect(await verifier.verify(`${content}&signature=AAAA&key_id=7`)).toBeNull()
  })

  test('googleAdKeyLoader imports SPKI PEM keys, caches for 24h, and throws when unavailable', async () => {
    const key = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
      'sign',
      'verify',
    ])
    const spki = await crypto.subtle.exportKey('spki', key.publicKey)
    const pem = `-----BEGIN PUBLIC KEY-----\n${Buffer.from(spki).toString('base64')}\n-----END PUBLIC KEY-----`

    let fetches = 0
    const loader = googleAdKeyLoader((async () => {
      fetches++
      return Response.json({ keys: [{ keyId: 42, pem }] })
    }) as unknown as typeof fetch)

    const imported = await importEcSpki(pem)
    expect(imported.type).toBe('public')

    const map1 = await loader()
    const map2 = await loader()
    expect(fetches).toBe(1)
    expect(map1.get('42')).toBeDefined()
    expect(map2).toBe(map1)

    const failing = googleAdKeyLoader(
      (async () => new Response('down', { status: 503 })) as unknown as typeof fetch,
    )
    await expect(failing()).rejects.toThrow('admob keys unavailable')
  })
})
