import { describe, expect, test } from 'bun:test'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import * as http2 from 'node:http2'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  encodeInfo,
  finalizeToken,
  prepareAndBlind,
  signBlinded,
  type Tier,
  type TokenVersion,
} from '@vpn/token'
import { loadTestSigningKey } from '@vpn/token/test-key'

import { createNode } from './app'
import { HysteriaHttpDriver, MemoryHysteriaDriver } from './infra/hysteria'
import { HttpCentralRedeemer, MemoryCentralRedeemer } from './infra/redeem-client'
import { generateWireGuardKeyPair, MemoryDriver } from './infra/wireguard'
import {
  frameGrpcMessage,
  MemoryXrayDriver,
  unframeGrpcMessage,
  XrayGrpcDriver,
} from './infra/xray'
import {
  assertNodeEnv,
  calculateLoadPercent,
  DEFAULT_FREE_SESSION_MAX_TTL_MS,
  DEFAULT_MAX_PEERS,
  DEFAULT_PEER_IDLE_MS,
  loadNodeEnv,
} from './shared/env'
import { Logger } from './shared/log'

async function issuedToken(exp: number, tier: Tier = 'paid', v?: TokenVersion) {
  const { privateKey, publicKey } = await loadTestSigningKey()
  const info = encodeInfo({ exp, kid: '1', tier, v })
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

  test('VLESS + REALITY live gRPC driver round-trips over real local HTTP/2 server', async () => {
    const receivedPaths: string[] = []
    const receivedPayloads: Uint8Array[] = []
    const server = http2.createServer()
    server.on('stream', (stream, headers) => {
      const path = String(headers[':path'] ?? '')
      receivedPaths.push(path)
      const chunks: Uint8Array[] = []
      stream.on('data', (chunk: Buffer) => chunks.push(new Uint8Array(chunk)))
      stream.on('end', () => {
        const merged = Buffer.concat(chunks)
        receivedPayloads.push(unframeGrpcMessage(new Uint8Array(merged)))
        // Return a valid empty or QueryStatsResponse protobuf frame
        let respProto: Uint8Array = new Uint8Array(0)
        if (path.endsWith('/QueryStats')) {
          // Encode one Stat { name="user>>>s_abc@shuriko.local>>>traffic>>>downlink", value=4096 }
          const nameBytes = new TextEncoder().encode(
            'user>>>s_abc@shuriko.local>>>traffic>>>downlink',
          )
          // Stat: field 1 (len-delim) + field 2 (varint 4096 = 0x80 0x20)
          const statMsg = new Uint8Array([0x0a, nameBytes.length, ...nameBytes, 0x10, 0x80, 0x20])
          // QueryStatsResponse: field 1 (len-delim) = statMsg
          respProto = new Uint8Array([0x0a, statMsg.length, ...statMsg])
        }
        stream.respond({ ':status': 200, 'content-type': 'application/grpc' })
        stream.end(frameGrpcMessage(respProto))
      })
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
    const addr = server.address() as { port: number }
    try {
      const grpc = new XrayGrpcDriver({
        endpoint: `127.0.0.1:${addr.port}`,
        inboundTag: 'vless-reality-in',
      })
      expect(await grpc.isHealthy()).toBe(true)
      await grpc.addVlessUser(
        's_abc@shuriko.local',
        '23333333-4444-5555-6666-777788889999',
        'xtls-rprx-vision',
      )
      const stats = await grpc.queryUserTraffic()
      expect(stats.get('s_abc@shuriko.local')).toEqual({ uplink: 0, downlink: 4096 })
      await grpc.removeVlessUser('s_abc@shuriko.local')

      expect(receivedPaths).toEqual([
        '/xray.app.proxyman.command.HandlerService/GetInboundUsersCount',
        '/xray.app.proxyman.command.HandlerService/AlterInbound',
        '/xray.app.stats.command.StatsService/QueryStats',
        '/xray.app.proxyman.command.HandlerService/AlterInbound',
      ])
      // Verify AddUserOperation payload contains xtls-rprx-vision & UUID
      const addText = new TextDecoder().decode(receivedPayloads[1])
      expect(addText).toContain('vless-reality-in')
      expect(addText).toContain('xray.app.proxyman.command.AddUserOperation')
      expect(addText).toContain('xray.proxy.vless.Account')
      expect(addText).toContain('23333333-4444-5555-6666-777788889999')
      expect(addText).toContain('xtls-rprx-vision')
      // Verify RemoveUserOperation payload contains email
      const remText = new TextDecoder().decode(receivedPayloads[3])
      expect(remText).toContain('xray.app.proxyman.command.RemoveUserOperation')
      expect(remText).toContain('s_abc@shuriko.local')

      // Refuses non-loopback gRPC endpoint
      expect(() => new XrayGrpcDriver({ endpoint: '198.51.100.10:10085' })).toThrow('loopback')
    } finally {
      server.close()
    }
  })

  test('Hysteria 2 localhost HTTP auth, trafficStats, kick, and public-port isolation work end-to-end', async () => {
    const kickedIds: string[] = []
    const statsSrv = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      async fetch(req) {
        if (req.headers.get('authorization') !== 'hy2-secret') {
          return new Response('unauthorized', { status: 401 })
        }
        const path = new URL(req.url).pathname
        if (path === '/online') return Response.json({})
        if (path === '/traffic') {
          return Response.json({ s_live: { rx: 1024, tx: 2048 } })
        }
        if (path === '/kick') {
          const ids = (await req.json()) as string[]
          kickedIds.push(...ids)
          return Response.json({ ok: true })
        }
        return new Response('not found', { status: 404 })
      },
    })
    try {
      const hy2Http = new HysteriaHttpDriver({
        statsUrl: `http://127.0.0.1:${statsSrv.port}`,
        secret: 'hy2-secret',
      })
      expect(await hy2Http.isHealthy()).toBe(true)
      const traffic = await hy2Http.queryTraffic()
      expect(traffic.get('s_live')).toEqual({ rx: 1024, tx: 2048 })
      await hy2Http.kickUsers(['s_live'])
      expect(kickedIds).toEqual(['s_live'])
      expect(() =>
        new HysteriaHttpDriver({ statsUrl: 'http://198.51.100.10:9999', secret: 'x' }),
      ).toThrow('loopback')
    } finally {
      statsSrv.stop(true)
    }
  })

  test('enforces 30m idle resume, 6h hard free cap, shared 16 MiB cap across same-node protocol fallback, and explicit teardown', async () => {
    const now = Date.parse('2026-10-16T00:00:00Z')
    const clock = clockAt(now)
    // Token expires in 12h, but free session hard max is 6h!
    const token = await issuedToken(Math.floor(now / 1000) + 12 * 3600, 'free_16m', 2)
    const wgDriver = new MemoryDriver()
    const xrayDriver = new MemoryXrayDriver()
    const hy2Driver = new MemoryHysteriaDriver()
    const redeemer = new MemoryCentralRedeemer(clock)
    const log = new Logger()

    const node = createNode({
      publicKey: token.publicKey,
      driver: wgDriver,
      xray: xrayDriver,
      hysteria: hy2Driver,
      redeemer,
      clock,
      serverPublicKey: 'server-public',
      endpoint: '203.0.113.5:51820',
      hostname: '203.0.113.5',
      idleMs: DEFAULT_PEER_IDLE_MS, // 30 minutes
      freeSessionMaxTtlMs: DEFAULT_FREE_SESSION_MAX_TTL_MS, // 6 hours
      log,
      vlessConfig: {
        enabled: true,
        port: 443,
        grpcEndpoint: '127.0.0.1:10085',
        inboundTag: 'vless-reality-in',
        realityPublicKey: 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG',
        shortIds: ['a1b2c3d4'],
        sni: 'www.cloudflare.com',
        fingerprint: 'chrome',
      },
      hysteriaConfig: {
        enabled: true,
        port: 443,
        authBindHost: '127.0.0.1',
        authPort: 3003,
        statsUrl: 'http://127.0.0.1:9999',
        statsSecret: 'secret',
        sni: '203.0.113.5',
        obfs: 'none',
        certMode: 'acme',
      },
    })

    // Public app must NOT expose /internal/hysteria/auth (strictly on hysteriaAuthApp)
    const leakedAuth = await node.app.handle(
      json('/internal/hysteria/auth', { addr: '198.51.100.9:5555', auth: 'x:y', tx: 0 }),
    )
    expect(leakedAuth.status).toBe(404)

    // 1. Open VLESS + REALITY session with v2 free_16m token
    const openRes = await node.app.handle(
      json('/v1/session', {
        message: Buffer.from(token.prepared).toString('base64'),
        signature: Buffer.from(token.signature).toString('base64'),
        info: Buffer.from(token.info).toString('base64'),
        protocol: 'vless',
      }),
    )
    expect(openRes.status).toBe(200)
    const vlessBody = (await openRes.json()) as {
      protocol: string
      uuid: string
      flow: string
      expiresAt: number
      sessionSecret: string
    }
    expect(vlessBody.protocol).toBe('vless')
    expect(vlessBody.flow).toBe('xtls-rprx-vision')
    // Hard 6-hour cap even though token exp was 12 hours away
    expect(vlessBody.expiresAt).toBe(Math.floor((now + DEFAULT_FREE_SESSION_MAX_TTL_MS) / 1000))
    expect(xrayDriver.users.size).toBe(1)
    expect(redeemer.spent.size).toBe(1)

    // 2. Idle 29 minutes (< 30m resume window) -> session survives sweep and resumes on Hysteria 2 with 0 new tokens!
    clock.set(now + 29 * 60 * 1000)
    await node.sweep()
    expect(node.sessions.size).toBe(1)

    const resumeHy2 = await node.app.handle(
      json('/v1/session/resume', {
        sessionSecret: vlessBody.sessionSecret,
        protocol: 'hysteria2',
      }),
    )
    expect(resumeHy2.status).toBe(200)
    const hy2Body = (await resumeHy2.json()) as { protocol: string; auth: string }
    expect(hy2Body.protocol).toBe('hysteria2')
    // Still only 1 central token spent!
    expect(redeemer.spent.size).toBe(1)

    // Hysteria 2 localhost auth accepts the ephemeral session credential and never logs client IP
    const hy2AuthOk = await node.hysteriaAuthApp.handle(
      json('/internal/hysteria/auth', {
        addr: '198.51.100.88:44321',
        auth: hy2Body.auth,
        tx: 12_500_000,
      }),
    )
    expect(hy2AuthOk.status).toBe(200)
    const hy2AuthJson = (await hy2AuthOk.json()) as { ok: boolean; id: string }
    expect(hy2AuthJson.ok).toBe(true)
    expect(hy2AuthJson.id.startsWith('s_')).toBe(true)
    expect(log.text()).not.toContain('198.51.100.88')
    expect(log.text()).not.toContain(vlessBody.uuid)
    expect(log.text()).not.toContain(vlessBody.sessionSecret)

    // 3. Shared 16 MiB cap across VLESS (10 MiB) + Hysteria 2 (6 MiB) -> evicted & kicked!
    const activeSession = [...node.sessions.values()][0]
    expect(activeSession?.vlessEmail).toBeDefined()
    xrayDriver.setTraffic(activeSession?.vlessEmail ?? '', 5 * 1024 * 1024, 5 * 1024 * 1024)
    hy2Driver.setTraffic(activeSession.sessionId, 3 * 1024 * 1024, 3 * 1024 * 1024)
    await node.sweep(clock.now() + 5_000)

    expect(node.sessions.size).toBe(0)
    expect(xrayDriver.users.size).toBe(0)
    expect(hy2Driver.kicked).toEqual([activeSession.sessionId])

    // Localhost Hysteria auth now rejects reconnects
    const hy2AuthAfter = await node.hysteriaAuthApp.handle(
      json('/internal/hysteria/auth', {
        addr: '198.51.100.88:44322',
        auth: hy2Body.auth,
      }),
    )
    expect(await hy2AuthAfter.json()).toEqual({ ok: false, id: '' })

    // 4. Test hard 6-hour cap eviction even with active traffic AND explicit DELETE teardown
    const token2 = await issuedToken(Math.floor(clock.now() / 1000) + 12 * 3600, 'free_16m', 2)
    const open2 = await node.app.handle(
      json('/v1/session', {
        message: Buffer.from(token2.prepared).toString('base64'),
        signature: Buffer.from(token2.signature).toString('base64'),
        info: Buffer.from(token2.info).toString('base64'),
        protocol: 'vless',
      }),
    )
    expect(open2.status).toBe(200)
    const body2 = (await open2.json()) as { sessionSecret: string }
    const sess2 = [...node.sessions.values()][0]
    // Keep session active up to 5h59m, then cross 6h hard cap
    clock.set(sess2.addedAt + DEFAULT_FREE_SESSION_MAX_TTL_MS - 60_000)
    xrayDriver.setTraffic(sess2.vlessEmail ?? '', 1024, 1024)
    await node.sweep()
    expect(node.sessions.size).toBe(1)
    clock.set(sess2.addedAt + DEFAULT_FREE_SESSION_MAX_TTL_MS + 1_000)
    await node.sweep()
    expect(node.sessions.size).toBe(0)
    expect(xrayDriver.users.size).toBe(0)

    // Explicit DELETE /v1/session immediately removes session without waiting 30m idle
    const token3 = await issuedToken(Math.floor(clock.now() / 1000) + 12 * 3600, 'paid', 2)
    const open3 = await node.app.handle(
      json('/v1/session', {
        message: Buffer.from(token3.prepared).toString('base64'),
        signature: Buffer.from(token3.signature).toString('base64'),
        info: Buffer.from(token3.info).toString('base64'),
        protocol: 'vless',
      }),
    )
    const body3 = (await open3.json()) as { sessionSecret: string }
    expect(xrayDriver.users.size).toBe(1)
    const delRes = await node.app.handle(
      new Request('http://node.local/v1/session', {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionSecret: body3.sessionSecret }),
      }),
    )
    expect(delRes.status).toBe(200)
    expect(node.sessions.size).toBe(0)
    expect(xrayDriver.users.size).toBe(0)
    expect(body2.sessionSecret.length).toBeGreaterThan(20)
  }, 20_000)

  test('blocks cross-node and cross-protocol replay, retries dropped central 200 safely, and fails closed on outage', async () => {
    const now = Date.parse('2026-10-16T00:00:00Z')
    const clock = clockAt(now)
    const token = await issuedToken(Math.floor(now / 1000) + 3600, 'free_16m', 2)
    const token2 = await issuedToken(Math.floor(now / 1000) + 3600, 'free_16m', 2)
    const sharedRedeemer = new MemoryCentralRedeemer(clock)

    const vlessCfg = {
      enabled: true,
      port: 443,
      grpcEndpoint: '127.0.0.1:10085',
      inboundTag: 'vless-reality-in',
      realityPublicKey: 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG',
      shortIds: ['a1b2c3d4'],
      sni: 'www.cloudflare.com',
      fingerprint: 'chrome' as const,
    }

    const nodeA = createNode({
      publicKey: token.publicKey,
      driver: new MemoryDriver(),
      xray: new MemoryXrayDriver(),
      vlessConfig: vlessCfg,
      redeemer: sharedRedeemer,
      clock,
      serverPublicKey: 'server-a',
      endpoint: '203.0.113.10:51820',
      idleMs: DEFAULT_PEER_IDLE_MS,
      log: new Logger(),
    })
    const nodeB = createNode({
      publicKey: token.publicKey,
      driver: new MemoryDriver(),
      xray: new MemoryXrayDriver(),
      vlessConfig: vlessCfg,
      redeemer: sharedRedeemer,
      clock,
      serverPublicKey: 'server-b',
      endpoint: '203.0.113.20:51820',
      idleMs: DEFAULT_PEER_IDLE_MS,
      log: new Logger(),
    })

    // Redeem token on Node A via VLESS
    const resA = await nodeA.app.handle(
      json('/v1/session', {
        message: Buffer.from(token.prepared).toString('base64'),
        signature: Buffer.from(token.signature).toString('base64'),
        info: Buffer.from(token.info).toString('base64'),
        protocol: 'vless',
      }),
    )
    expect(resA.status).toBe(200)

    // Replay same token on Node B via WireGuard -> 409 token_in_use
    const wgKeys = await generateWireGuardKeyPair()
    const resB = await nodeB.app.handle(
      json('/v1/session', {
        message: Buffer.from(token.prepared).toString('base64'),
        signature: Buffer.from(token.signature).toString('base64'),
        info: Buffer.from(token.info).toString('base64'),
        protocol: 'wireguard',
        wgPublicKey: wgKeys.publicKey,
      }),
    )
    expect(resB.status).toBe(409)
    expect(nodeB.sessions.size).toBe(0)

    // Outage: central redeemer unavailable -> FAIL CLOSED (503), zero peers admitted!
    sharedRedeemer.unavailable = true
    const outageRes = await nodeB.app.handle(
      json('/v1/session', {
        message: Buffer.from(token2.prepared).toString('base64'),
        signature: Buffer.from(token2.signature).toString('base64'),
        info: Buffer.from(token2.info).toString('base64'),
        protocol: 'wireguard',
        wgPublicKey: wgKeys.publicKey,
      }),
    )
    expect(outageRes.status).toBe(503)
    expect(await outageRes.json()).toEqual({ error: 'redemption_unavailable' })
    expect(nodeB.sessions.size).toBe(0)

    // HttpCentralRedeemer retries once with SAME redemptionId if first HTTP 200 is dropped in flight
    let serverCalls = 0
    const seenRedemptionIds: string[] = []
    const httpRedeemer = new HttpCentralRedeemer({
      apiBase: 'http://control.local',
      nodeSecret: 'secret',
      retryDelayMs: 5,
      fetchImpl: (async (_url, init) => {
        serverCalls += 1
        const payload = JSON.parse(String(init?.body ?? '{}')) as { redemptionId: string }
        seenRedemptionIds.push(payload.redemptionId)
        if (serverCalls === 1) {
          throw new Error('simulated_dropped_200_after_commit')
        }
        return Response.json({ redeemed: true, idempotentRetry: true, expiresAt: now + 3_600_000 })
      }) as typeof fetch,
    })
    const retryResult = await httpRedeemer.redeem({
      tokenHash: 'a'.repeat(64),
      exp: Math.floor(now / 1000) + 3600,
      tokenVersion: 2,
      redemptionId: 'node_attempt_1234567890abcdef',
    })
    expect(retryResult.outcome).toBe('admitted')
    if (retryResult.outcome === 'admitted') {
      expect(retryResult.idempotentRetry).toBe(true)
    }
    expect(serverCalls).toBe(2)
    expect(seenRedemptionIds).toEqual([
      'node_attempt_1234567890abcdef',
      'node_attempt_1234567890abcdef',
    ])

    // Multi-protocol health probe reports degraded protocol accurately
    const degradedXray = new MemoryXrayDriver()
    degradedXray.healthy = false
    const healthNode = createNode({
      publicKey: token.publicKey,
      driver: new MemoryDriver(),
      xray: degradedXray,
      vlessConfig: vlessCfg,
      hysteria: new MemoryHysteriaDriver(),
      hysteriaConfig: {
        enabled: true,
        port: 443,
        authBindHost: '127.0.0.1',
        authPort: 3003,
        statsUrl: 'http://127.0.0.1:9999',
        statsSecret: 's',
        sni: '203.0.113.10',
        obfs: 'none',
        certMode: 'acme',
      },
      clock,
      serverPublicKey: 'server-h',
      endpoint: '203.0.113.10:51820',
      idleMs: DEFAULT_PEER_IDLE_MS,
      log: new Logger(),
    })
    const protoHealth = await healthNode.protocolHealth()
    expect(protoHealth.wireguard.healthy).toBe(true)
    expect(protoHealth.vless?.healthy).toBe(false)
    expect(protoHealth.hysteria2?.healthy).toBe(true)
  }, 20_000)

  test('shuriko-cert-sync.sh atomically syncs Caddy ACME cert renewals and bumps mtime for Hysteria hot-reload', async () => {
    const root = mkdtempSync(join(tmpdir(), 'shuriko-cert-sync-'))
    const caddyRoot = join(root, 'caddy-certs')
    const issuerDir = join(caddyRoot, 'acme-v02.api.letsencrypt.org-directory', '198.51.100.42')
    const hy2Dir = join(root, 'hysteria-certs')
    mkdirSync(issuerDir, { recursive: true })
    writeFileSync(join(issuerDir, '198.51.100.42.crt'), 'CERT-V1\n')
    writeFileSync(join(issuerDir, '198.51.100.42.key'), 'KEY-V1\n')

    const scriptPath = join(process.cwd(), 'infra/systemd/node/shuriko-cert-sync.sh')
    const runSync = () =>
      Bun.spawnSync(['bash', scriptPath], {
        env: {
          ...process.env,
          NODE_HOSTNAME: '198.51.100.42',
          CADDY_CERT_ROOT: caddyRoot,
          HYSTERIA_CERT_DIR: hy2Dir,
        },
      })

    try {
      const first = runSync()
      expect(first.exitCode).toBe(0)
      expect(readFileSync(join(hy2Dir, 'tls.crt'), 'utf8')).toBe('CERT-V1\n')
      expect(readFileSync(join(hy2Dir, 'tls.key'), 'utf8')).toBe('KEY-V1\n')
      const mtime1 = statSync(join(hy2Dir, 'tls.crt')).mtimeMs

      // Unchanged cert is a no-op (mtime preserved)
      await Bun.sleep(20)
      expect(runSync().exitCode).toBe(0)
      expect(statSync(join(hy2Dir, 'tls.crt')).mtimeMs).toBe(mtime1)

      // Renewed shortlived IP cert updates atomically with bumped mtime
      await Bun.sleep(20)
      writeFileSync(join(issuerDir, '198.51.100.42.crt'), 'CERT-V2-RENEWED\n')
      writeFileSync(join(issuerDir, '198.51.100.42.key'), 'KEY-V2-RENEWED\n')
      expect(runSync().exitCode).toBe(0)
      expect(readFileSync(join(hy2Dir, 'tls.crt'), 'utf8')).toBe('CERT-V2-RENEWED\n')
      expect(readFileSync(join(hy2Dir, 'tls.key'), 'utf8')).toBe('KEY-V2-RENEWED\n')
      expect(statSync(join(hy2Dir, 'tls.crt')).mtimeMs).toBeGreaterThan(mtime1)
    } finally {
      rmSync(root, { recursive: true, force: true })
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
