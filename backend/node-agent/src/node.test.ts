import { describe, expect, test } from 'bun:test'

import { encodeInfo, finalizeToken, prepareAndBlind, signBlinded } from '@vpn/token'
import { loadTestSigningKey } from '@vpn/token/test-key'

import { createNode } from './app'
import { generateWireGuardKeyPair, MemoryDriver } from './infra/wireguard'
import { assertNodeEnv, calculateLoadPercent, DEFAULT_MAX_PEERS, loadNodeEnv } from './shared/env'
import { Logger } from './shared/log'

async function issuedToken(exp: number, tier: 'free' | 'paid' = 'paid') {
  const { privateKey, publicKey } = await loadTestSigningKey()
  const info = encodeInfo({ exp, kid: '1', tier })
  const blinded = await prepareAndBlind(publicKey, crypto.getRandomValues(new Uint8Array(32)), info)
  const blindSig = await signBlinded(privateKey, blinded.blindedMsg, info)
  const signature = await finalizeToken(publicKey, blindSig, blinded.inv)
  return { publicKey, info, prepared: blinded.prepared, signature }
}

function clockAt(start: number) {
  let now = start
  return { now: () => now, set: (value: number) => (now = value) }
}

describe('node agent', () => {
  test('accepts one key, rejects another, and drops the peer when the token expires', async () => {
    const now = Date.parse('2026-10-16T00:00:00Z')
    const clock = clockAt(now)
    const token = await issuedToken(Math.floor(now / 1000) + 3600)
    const driver = new MemoryDriver()
    const keys = await generateWireGuardKeyPair()
    const other = await generateWireGuardKeyPair()
    const log = new Logger()
    const node = createNode({
      publicKey: token.publicKey,
      driver,
      clock,
      serverPublicKey: 'server-public',
      endpoint: '203.0.113.5:51820',
      idleMs: 180_000,
      log,
    })
    const body = {
      message: Buffer.from(token.prepared).toString('base64'),
      signature: Buffer.from(token.signature).toString('base64'),
      info: Buffer.from(token.info).toString('base64'),
      wgPublicKey: keys.publicKey,
    }
    const ok = await node.app.handle(json('/v1/session', body))
    expect(ok.status).toBe(200)
    const session = (await ok.json()) as {
      address: string
      dns: string
      allowedIps: string[]
    }
    expect(session.address).toBe('10.8.0.2/32')
    expect(session.dns).toBe('10.8.0.1')
    expect(session.allowedIps).toEqual(['0.0.0.0/0', '::/0'])
    expect(driver.installed.has(keys.publicKey)).toBe(true)

    const again = await node.app.handle(json('/v1/session', body))
    expect(((await again.json()) as { address: string }).address).toBe('10.8.0.2/32')

    const clash = await node.app.handle(
      json('/v1/session', { ...body, wgPublicKey: other.publicKey }),
    )
    expect(clash.status).toBe(409)

    const flipped = new Uint8Array(token.signature)
    flipped[0] ^= 0xff
    const forged = await node.app.handle(
      json('/v1/session', {
        ...body,
        signature: Buffer.from(flipped).toString('base64'),
      }),
    )
    expect(forged.status).toBe(401)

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
    const node = createNode({
      publicKey: freeToken.publicKey,
      driver,
      clock,
      serverPublicKey: 'server-public',
      endpoint: '203.0.113.5:51820',
      idleMs: 180_000,
      freePeerMaxBytes: capBytes,
      log: new Logger(),
    })

    const freeRes = await node.app.handle(
      json('/v1/session', {
        message: Buffer.from(freeToken.prepared).toString('base64'),
        signature: Buffer.from(freeToken.signature).toString('base64'),
        info: Buffer.from(freeToken.info).toString('base64'),
        wgPublicKey: freeKeys.publicKey,
      }),
    )
    expect(freeRes.status).toBe(200)

    const paidRes = await node.app.handle(
      json('/v1/session', {
        message: Buffer.from(paidToken.prepared).toString('base64'),
        signature: Buffer.from(paidToken.signature).toString('base64'),
        info: Buffer.from(paidToken.info).toString('base64'),
        wgPublicKey: paidKeys.publicKey,
      }),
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
      json('/v1/session', {
        message: Buffer.from(freeToken.prepared).toString('base64'),
        signature: Buffer.from(freeToken.signature).toString('base64'),
        info: Buffer.from(freeToken.info).toString('base64'),
        wgPublicKey: freeKeys.publicKey,
      }),
    )
    expect(replaySameKey.status).toBe(409)
    expect(await replaySameKey.json()).toEqual({ error: 'token_in_use' })

    const freshKeys = await generateWireGuardKeyPair()
    const replayNewKey = await node.app.handle(
      json('/v1/session', {
        message: Buffer.from(freeToken.prepared).toString('base64'),
        signature: Buffer.from(freeToken.signature).toString('base64'),
        info: Buffer.from(freeToken.info).toString('base64'),
        wgPublicKey: freshKeys.publicKey,
      }),
    )
    expect(replayNewKey.status).toBe(409)
    expect(await replayNewKey.json()).toEqual({ error: 'token_in_use' })
  }, 20_000)

  test('keeps spent tokenHash tombstones after idle eviction and prunes them after expiresAt', async () => {
    const now = Date.parse('2026-10-16T00:00:00Z')
    const clock = clockAt(now)
    const exp = Math.floor(now / 1000) + 3600
    const token = await issuedToken(exp, 'paid')
    const driver = new MemoryDriver()
    const keys = await generateWireGuardKeyPair()
    const otherKeys = await generateWireGuardKeyPair()
    const node = createNode({
      publicKey: token.publicKey,
      driver,
      clock,
      serverPublicKey: 'server-public',
      endpoint: '203.0.113.5:51820',
      idleMs: 180_000,
      log: new Logger(),
    })

    const body = {
      message: Buffer.from(token.prepared).toString('base64'),
      signature: Buffer.from(token.signature).toString('base64'),
      info: Buffer.from(token.info).toString('base64'),
      wgPublicKey: keys.publicKey,
    }
    const ok = await node.app.handle(json('/v1/session', body))
    expect(ok.status).toBe(200)
    expect(node.spentTokens.size).toBe(1)

    // Evict peer for being idle well before token expiresAt.
    clock.set(now + 200_000)
    await node.sweep()
    expect(driver.installed.size).toBe(0)
    expect(node.sessions.size).toBe(0)
    expect(node.spentTokens.size).toBe(1)

    // Re-redeeming the evicted token must fail with 409 token_in_use.
    const replaySame = await node.app.handle(json('/v1/session', body))
    expect(replaySame.status).toBe(409)
    const replayOther = await node.app.handle(
      json('/v1/session', { ...body, wgPublicKey: otherKeys.publicKey }),
    )
    expect(replayOther.status).toBe(409)

    // Once token expiresAt passes, sweep prunes the tombstone from memory.
    clock.set(exp * 1000 + 1000)
    await node.sweep()
    expect(node.spentTokens.size).toBe(0)

    const expired = await node.app.handle(json('/v1/session', body))
    expect(expired.status).toBe(403)
  }, 20_000)

  test('requires Bearer auth on /metrics and rate-limits by rightmost X-Forwarded-For hop', async () => {
    const now = Date.parse('2026-10-16T00:00:00Z')
    const clock = clockAt(now)
    const token = await issuedToken(Math.floor(now / 1000) + 3600)
    const node = createNode({
      publicKey: token.publicKey,
      driver: new MemoryDriver(),
      clock,
      serverPublicKey: 'server-public',
      endpoint: '203.0.113.5:51820',
      idleMs: 180_000,
      log: new Logger(),
      nodeId: 'test-1',
      region: 'us-central',
      metricsToken: 'super-secret-metrics-token-32-bytes',
    })

    const unauth = await node.app.handle(new Request('http://node.local/metrics'))
    expect(unauth.status).toBe(401)

    const wrong = await node.app.handle(
      new Request('http://node.local/metrics', {
        headers: { authorization: 'Bearer wrong-token' },
      }),
    )
    expect(wrong.status).toBe(401)

    const ok = await node.app.handle(
      new Request('http://node.local/metrics', {
        headers: { authorization: 'Bearer super-secret-metrics-token-32-bytes' },
      }),
    )
    expect(ok.status).toBe(200)
    expect(await ok.text()).toContain('wireguard_peers{node_id="test-1",region="us-central"} 0')

    // Spoofing different leftmost X-Forwarded-For values cannot bypass rate limiting
    // because the rightmost hop (203.0.113.77) is used.
    let got429 = false
    for (let i = 0; i < 32; i++) {
      const res = await node.app.handle(
        new Request('http://node.local/v1/session', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-forwarded-for': `198.51.100.${i}, 203.0.113.77`,
          },
          body: JSON.stringify({}),
        }),
      )
      if (res.status === 429) {
        got429 = true
        break
      }
    }
    expect(got429).toBe(true)
  }, 20_000)

  test('enforces MAX_PEERS capacity and computes load percentage from connected peers', async () => {
    const samplePem =
      '-----BEGIN PUBLIC KEY-----\nMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA\n-----END PUBLIC KEY-----'
    expect(loadNodeEnv({ TOKEN_PUBLIC_KEY_PEM: samplePem }).nodeLabel).toBe('')
    expect(loadNodeEnv({ TOKEN_PUBLIC_KEY_PEM: samplePem, NODE_LABEL: '  No-Log  ' }).nodeLabel).toBe(
      'No-Log',
    )
    expect(() =>
      loadNodeEnv({ TOKEN_PUBLIC_KEY_PEM: samplePem, NODE_LABEL: 'a'.repeat(49) }),
    ).toThrow('NODE_LABEL')
    expect(loadNodeEnv({ TOKEN_PUBLIC_KEY_PEM: samplePem }).maxPeers).toBe(DEFAULT_MAX_PEERS)
    expect(loadNodeEnv({ TOKEN_PUBLIC_KEY_PEM: samplePem, MAX_PEERS: '250' }).maxPeers).toBe(250)
    expect(loadNodeEnv({ TOKEN_PUBLIC_KEY_PEM: samplePem, MAX_PEERS: '0' }).maxPeers).toBe(
      DEFAULT_MAX_PEERS,
    )

    expect(calculateLoadPercent(0, 500)).toBe(0)
    expect(calculateLoadPercent(125, 500)).toBe(25)
    expect(calculateLoadPercent(250, 500)).toBe(50)
    expect(calculateLoadPercent(500, 500)).toBe(100)
    expect(calculateLoadPercent(600, 500)).toBe(100)

    const now = Date.parse('2026-10-16T00:00:00Z')
    const clock = clockAt(now)
    const exp = Math.floor(now / 1000) + 3600
    const firstToken = await issuedToken(exp, 'paid')
    const secondToken = await issuedToken(exp, 'paid')
    const firstKeys = await generateWireGuardKeyPair()
    const secondKeys = await generateWireGuardKeyPair()
    const node = createNode({
      publicKey: firstToken.publicKey,
      driver: new MemoryDriver(),
      clock,
      serverPublicKey: 'server-public',
      endpoint: '203.0.113.5:51820',
      idleMs: 180_000,
      maxPeers: 1,
      log: new Logger(),
    })

    const firstBody = {
      message: Buffer.from(firstToken.prepared).toString('base64'),
      signature: Buffer.from(firstToken.signature).toString('base64'),
      info: Buffer.from(firstToken.info).toString('base64'),
      wgPublicKey: firstKeys.publicKey,
    }
    const firstRes = await node.app.handle(json('/v1/session', firstBody))
    expect(firstRes.status).toBe(200)
    expect(calculateLoadPercent(node.sessions.size, 1)).toBe(100)

    // Idempotent reconnect for the already-connected peer still succeeds at capacity.
    const reconnectRes = await node.app.handle(json('/v1/session', firstBody))
    expect(reconnectRes.status).toBe(200)

    // A new peer is rejected with 503 node_at_capacity.
    const secondRes = await node.app.handle(
      json('/v1/session', {
        message: Buffer.from(secondToken.prepared).toString('base64'),
        signature: Buffer.from(secondToken.signature).toString('base64'),
        info: Buffer.from(secondToken.info).toString('base64'),
        wgPublicKey: secondKeys.publicKey,
      }),
    )
    expect(secondRes.status).toBe(503)
    expect(await secondRes.json()).toEqual({ error: 'node_at_capacity' })
  }, 20_000)

  test('refuses data-store credentials and does not reference them outside env', async () => {
    expect(() => assertNodeEnv({ REDIS_URL: 'redis://localhost' })).toThrow('refuses')
    expect(() => assertNodeEnv({ FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' })).toThrow('refuses')
    const glob = new Bun.Glob('src/**/*')
    for await (const file of glob.scan({ cwd: 'backend/node-agent' })) {
      if (file.endsWith('env.ts') || file.endsWith('.test.ts')) {
        continue
      }
      const text = await Bun.file(`backend/node-agent/${file}`).text()
      expect(text.toLowerCase()).not.toContain('firestore')
      expect(text).not.toContain('ioredis')
      expect(text).not.toContain('REDIS_URL')
    }
  })
})

function json(path: string, body: unknown) {
  return new Request(`http://node.local${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}
