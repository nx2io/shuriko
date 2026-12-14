import { describe, expect, test } from 'bun:test'

import { generateWireGuardKeyPair, MemoryDriver } from '../../infra/wireguard'
import { clockAt, createTestNode, issuedToken, jsonRequest, tokenBody } from '../../testing'
import { createSessionStore, redeemSession } from './session.service'

describe('session.service WireGuard lifecycle', () => {
  test('accepts one key, supports idempotent reconnect, rejects key clash & forged tokens, and drops expired peer', async () => {
    const now = Date.parse('2026-10-16T00:00:00Z')
    const clock = clockAt(now)
    const token = await issuedToken(Math.floor(now / 1000) + 3600)
    const driver = new MemoryDriver()
    const keys = await generateWireGuardKeyPair()
    const other = await generateWireGuardKeyPair()
    const { node, log } = await createTestNode({
      clock,
      driver,
      idleMs: 180_000,
    })

    const body = tokenBody(token, { wgPublicKey: keys.publicKey })
    const ok = await node.app.handle(jsonRequest('/v1/session', body))
    expect(ok.status).toBe(200)
    const session = (await ok.json()) as {
      protocol: string
      address: string
      dns: string
      serverPublicKey: string
      endpoint: string
      allowedIps: string[]
      persistentKeepalive: number
      expiresAt: number
      sessionSecret: string
    }
    expect(session.protocol).toBe('wireguard')
    expect(session.address).toBe('10.8.0.2/32')
    expect(session.dns).toBe('10.8.0.1')
    expect(session.serverPublicKey).toBe('server-public')
    expect(session.endpoint).toBe('203.0.113.5:51820')
    expect(session.allowedIps).toEqual(['0.0.0.0/0', '::/0'])
    expect(session.persistentKeepalive).toBe(25)
    expect(driver.installed.has(keys.publicKey)).toBe(true)

    // Idempotent same-key reconnect
    const again = await node.app.handle(jsonRequest('/v1/session', body))
    expect(again.status).toBe(200)
    expect(((await again.json()) as { address: string }).address).toBe('10.8.0.2/32')

    // Different WG key with same token -> 409 token_in_use
    const clash = await node.app.handle(
      jsonRequest('/v1/session', { ...body, wgPublicKey: other.publicKey }),
    )
    expect(clash.status).toBe(409)
    expect(await clash.json()).toEqual({ error: 'token_in_use' })

    // Forged signature -> 401 invalid_token
    const flipped = new Uint8Array(token.signature)
    flipped[0] ^= 0xff
    const forged = await node.app.handle(
      jsonRequest('/v1/session', {
        ...body,
        signature: Buffer.from(flipped).toString('base64'),
      }),
    )
    expect(forged.status).toBe(401)
    expect(await forged.json()).toEqual({ error: 'invalid_token' })

    // Malformed info bytes -> 400 invalid_request
    const badInfo = await node.app.handle(
      jsonRequest('/v1/session', {
        ...body,
        info: Buffer.from('bad-info').toString('base64'),
      }),
    )
    expect(badInfo.status).toBe(400)
    expect(await badInfo.json()).toEqual({ error: 'invalid_request' })

    // Token expiry drops peer
    clock.set(now + 3600 * 1000 + 1000)
    await node.sweep()
    expect(driver.installed.size).toBe(0)
    expect(log.text()).not.toContain(body.message)
    expect(log.text()).not.toContain(keys.publicKey)
  }, 20_000)

  test('evicts free-tier peers at hard byte cap while keeping paid peers uncapped', async () => {
    const now = Date.parse('2026-10-16T00:00:00Z')
    const clock = clockAt(now)
    const exp = Math.floor(now / 1000) + 3600
    const freeToken = await issuedToken(exp, 'free')
    const paidToken = await issuedToken(exp, 'paid')
    const driver = new MemoryDriver()
    const freeKeys = await generateWireGuardKeyPair()
    const paidKeys = await generateWireGuardKeyPair()
    const capBytes = 2 * 1024 * 1024 * 1024

    const { node } = await createTestNode({
      clock,
      driver,
      idleMs: 180_000,
      freePeerMaxBytes: capBytes,
    })

    const freeRes = await node.app.handle(
      jsonRequest('/v1/session', tokenBody(freeToken, { wgPublicKey: freeKeys.publicKey })),
    )
    expect(freeRes.status).toBe(200)

    const paidRes = await node.app.handle(
      jsonRequest('/v1/session', tokenBody(paidToken, { wgPublicKey: paidKeys.publicKey })),
    )
    expect(paidRes.status).toBe(200)

    // Both peers exceed 2 GiB transfer
    driver.setHandshake(freeKeys.publicKey, now)
    driver.setHandshake(paidKeys.publicKey, now)
    driver.setTransfer(freeKeys.publicKey, capBytes, 1024)
    driver.setTransfer(paidKeys.publicKey, capBytes * 2, 1024)

    await node.sweep(now + 1000)
    expect(driver.installed.has(freeKeys.publicKey)).toBe(false)
    expect(driver.installed.has(paidKeys.publicKey)).toBe(true)

    // Evicted free token cannot be redeemed again before expiresAt (same or new WG key).
    const replaySameKey = await node.app.handle(
      jsonRequest('/v1/session', tokenBody(freeToken, { wgPublicKey: freeKeys.publicKey })),
    )
    expect(replaySameKey.status).toBe(409)
    expect(await replaySameKey.json()).toEqual({ error: 'token_in_use' })

    const freshKeys = await generateWireGuardKeyPair()
    const replayNewKey = await node.app.handle(
      jsonRequest('/v1/session', tokenBody(freeToken, { wgPublicKey: freshKeys.publicKey })),
    )
    expect(replayNewKey.status).toBe(409)
    expect(await replayNewKey.json()).toEqual({ error: 'token_in_use' })
  }, 20_000)

  test('enforces maxPeers capacity while allowing idempotent reconnect at capacity', async () => {
    const now = Date.parse('2026-10-16T00:00:00Z')
    const clock = clockAt(now)
    const exp = Math.floor(now / 1000) + 3600
    const firstToken = await issuedToken(exp, 'paid')
    const secondToken = await issuedToken(exp, 'paid')
    const firstKeys = await generateWireGuardKeyPair()
    const secondKeys = await generateWireGuardKeyPair()

    const { node } = await createTestNode({
      clock,
      idleMs: 180_000,
      maxPeers: 1,
    })

    const firstBody = tokenBody(firstToken, { wgPublicKey: firstKeys.publicKey })
    const firstRes = await node.app.handle(jsonRequest('/v1/session', firstBody))
    expect(firstRes.status).toBe(200)
    expect(node.sessions.size).toBe(1)

    // Idempotent reconnect for already-connected peer still succeeds at capacity
    const reconnectRes = await node.app.handle(jsonRequest('/v1/session', firstBody))
    expect(reconnectRes.status).toBe(200)

    // New peer rejected with 503 node_at_capacity
    const secondRes = await node.app.handle(
      jsonRequest('/v1/session', tokenBody(secondToken, { wgPublicKey: secondKeys.publicKey })),
    )
    expect(secondRes.status).toBe(503)
    expect(await secondRes.json()).toEqual({ error: 'node_at_capacity' })
  }, 20_000)

  test('allocates 10.8.x.y addresses skipping .0/.255 and returns pool_exhausted when full', async () => {
    const now = Date.parse('2026-10-16T00:00:00Z')
    const clock = clockAt(now)
    const exp = Math.floor(now / 1000) + 3600
    const token1 = await issuedToken(exp, 'paid')
    const token2 = await issuedToken(exp, 'paid')
    const keys1 = await generateWireGuardKeyPair()
    const keys2 = await generateWireGuardKeyPair()
    const store = createSessionStore()
    const driver = new MemoryDriver()

    // Occupy 10.8.0.2..10.8.0.254 so allocator must jump across .255/.0 to 10.8.1.1
    for (let i = 2; i <= 254; i++) {
      store.usedAddresses.add(`10.8.0.${i}`)
    }

    const deps = {
      publicKey: token1.publicKey,
      clock,
      serverPublicKey: 'srv',
      endpoint: '203.0.113.5:51820',
    }

    const res1 = await redeemSession(
      deps,
      tokenBody(token1, { wgPublicKey: keys1.publicKey }),
      store,
      driver,
    )
    expect(res1.status).toBe(200)
    expect(res1.body.address).toBe('10.8.1.1/32')

    // Fill the entire remaining 10.8.0.0/16 pool -> 503 pool_exhausted
    for (let index = 256; index <= 65_534; index++) {
      const fourth = index % 256
      if (fourth === 0 || fourth === 255) continue
      store.usedAddresses.add(`10.8.${Math.floor(index / 256)}.${fourth}`)
    }
    const res2 = await redeemSession(
      deps,
      tokenBody(token2, { wgPublicKey: keys2.publicKey }),
      store,
      driver,
    )
    expect(res2.status).toBe(503)
    expect(res2.body).toEqual({ error: 'pool_exhausted' })
  })
})
