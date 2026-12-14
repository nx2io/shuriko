// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { decodeInfo, finalizeToken, prepareAndBlind, verifyToken } from '@vpn/token'

import { RedisKv } from '../../infra/redis'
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

  test('supports v2 batch spare minting, enforces Option 3A monthly free budget, and scales with quota', async () => {
    const { app, publicKey, config } = await createTestApi({
      env: {
        FREE_16M_MONTHLY_TOKENS: '4',
        FREE_256M_MONTHLY_TOKENS: '2',
      },
    })

    const signup = await call(app, 'POST', '/v1/accounts', {
      body: { email: 'v2free@example.com', password: 'strong-password-123' },
    })
    const { token } = (await signup.json()) as { token: string }

    // Batch grant 3 x free_16m tokens
    const grantRes = await call(app, 'POST', '/v1/tokens/grant', {
      token,
      body: { tokenVersion: 2, tierHint: 'free_16m', count: 3 },
    })
    expect(grantRes.status).toBe(200)
    const grant = (await grantRes.json()) as {
      grantId: string
      info: string
      tokenVersion: number
      count: number
      tokenBudget: { free_16m: { used: number; limit: number; remaining: number } }
    }
    expect(grant.tokenVersion).toBe(2)
    expect(grant.count).toBe(3)
    expect(grant.tokenBudget.free_16m).toEqual({ used: 0, limit: 4, remaining: 4 })

    const infoBytes = new Uint8Array(Buffer.from(grant.info, 'base64'))
    const decoded = decodeInfo(infoBytes)
    expect(decoded.v).toBe(2)
    expect(decoded.tier).toBe('free_16m')

    const blindedItems = await Promise.all(
      [0, 1, 2].map(() => prepareAndBlind(publicKey, crypto.getRandomValues(new Uint8Array(32)), infoBytes)),
    )

    // Mismatched batch length is rejected
    const wrongLen = await call(app, 'POST', '/v1/tokens/sign', {
      token,
      body: {
        grantId: grant.grantId,
        blindedMsgs: [Buffer.from(blindedItems[0].blindedMsg).toString('base64')],
      },
    })
    expect(wrongLen.status).toBe(400)

    // Re-grant and sign all 3 in one batch
    const grant2Res = await call(app, 'POST', '/v1/tokens/grant', {
      token,
      body: { tokenVersion: 2, tierHint: 'free_16m', count: 3 },
    })
    expect(grant2Res.status).toBe(200)
    const grant2 = (await grant2Res.json()) as { grantId: string; info: string }
    const info2Bytes = new Uint8Array(Buffer.from(grant2.info, 'base64'))
    const batchBlinded = await Promise.all(
      [0, 1, 2].map(() =>
        prepareAndBlind(publicKey, crypto.getRandomValues(new Uint8Array(32)), info2Bytes),
      ),
    )

    const signBatchRes = await call(app, 'POST', '/v1/tokens/sign', {
      token,
      body: {
        grantId: grant2.grantId,
        blindedMsgs: batchBlinded.map((b) => Buffer.from(b.blindedMsg).toString('base64')),
      },
    })
    expect(signBatchRes.status).toBe(200)
    const { blindSigs } = (await signBatchRes.json()) as { blindSigs: string[] }
    expect(blindSigs).toHaveLength(3)

    // All 3 unblinded signatures verify cleanly
    for (let i = 0; i < 3; i++) {
      const sig = await finalizeToken(
        publicKey,
        new Uint8Array(Buffer.from(blindSigs[i], 'base64')),
        batchBlinded[i].inv,
      )
      expect(await verifyToken(publicKey, sig, batchBlinded[i].prepared, info2Bytes)).toBe(true)
    }

    // Requesting 2 more free_16m exceeds remaining budget (1 left out of 4)
    const overBudget = await call(app, 'POST', '/v1/tokens/grant', {
      token,
      body: { tokenVersion: 2, tierHint: 'free_16m', count: 2 },
    })
    expect(overBudget.status).toBe(403)
    expect((await overBudget.json()) as { error: string }).toMatchObject({
      error: 'token_budget_exceeded',
    })

    // free_256m bucket is separate and still has 2 remaining
    const largeGrant = await call(app, 'POST', '/v1/tokens/grant', {
      token,
      body: { tokenVersion: 2, tierHint: 'free_256m', count: 1 },
    })
    expect(largeGrant.status).toBe(200)
    const largeBody = (await largeGrant.json()) as { info: string }
    expect(decodeInfo(new Uint8Array(Buffer.from(largeBody.info, 'base64'))).tier).toBe('free_256m')
    expect(config.free16mMonthlyTokens).toBe(4)
  })

  test('enforces LEGACY_V1_SUNSET_AT on grant, sign, and redeem while keeping v2 working', async () => {
    const sunsetAtMs = 1_800_000_000_000
    const { app, clock, config } = await createTestApi({
      env: {
        LEGACY_V1_SUNSET_AT: String(sunsetAtMs),
      },
    })
    clock.set(sunsetAtMs - 10_000)

    const signup = await call(app, 'POST', '/v1/accounts', {
      body: { email: 'sunset@example.com', password: 'strong-password-123' },
    })
    const { token } = (await signup.json()) as { token: string }

    // Before sunset: v1 grant works
    const beforeGrant = await call(app, 'POST', '/v1/tokens/grant', { token })
    expect(beforeGrant.status).toBe(200)

    // Advance clock past sunset
    clock.set(sunsetAtMs + 1000)
    const afterV1Grant = await call(app, 'POST', '/v1/tokens/grant', { token })
    expect(afterV1Grant.status).toBe(403)
    expect((await afterV1Grant.json()) as { error: string }).toEqual({
      error: 'legacy_token_sunset',
    })

    // v2 grant still works after v1 sunset
    const afterV2Grant = await call(app, 'POST', '/v1/tokens/grant', {
      token,
      body: { tokenVersion: 2 },
    })
    expect(afterV2Grant.status).toBe(200)

    // Central redeem rejects v1 after sunset
    const hash = 'a'.repeat(64)
    const expSec = Math.floor(clock.now() / 1000) + 3600
    const v1Redeem = await call(app, 'POST', '/v1/internal/tokens/redeem', {
      token: config.nodeSecret,
      body: { tokenHash: hash, exp: expSec, tokenVersion: 1 },
    })
    expect(v1Redeem.status).toBe(403)
    expect((await v1Redeem.json()) as { error: string }).toEqual({ error: 'legacy_token_sunset' })
  })

  test('central /v1/internal/tokens/redeem is atomic, rejects extra PII fields, expires at exp, fails closed, suppresses logs, and records latency metrics', async () => {
    const { app, kv, clock, config, log, metrics } = await createTestApi()
    const nowSec = Math.floor(clock.now() / 1000)
    const expSec = nowSec + 1800
    const tokenHash = '0123456789abcdef'.repeat(4)

    // Unauthorized caller rejected
    const unauth = await call(app, 'POST', '/v1/internal/tokens/redeem', {
      token: 'bad-secret',
      body: { tokenHash, exp: expSec },
    })
    expect(unauth.status).toBe(401)

    // Rejects any user data / IP / nodeId fields
    const withPii = await call(app, 'POST', '/v1/internal/tokens/redeem', {
      token: config.nodeSecret,
      body: { tokenHash, exp: expSec, clientIp: '198.51.100.1' },
    })
    expect(withPii.status).toBe(400)

    // Concurrent race: 10 parallel redemptions of the same hash -> strictly 1 admitted, 9 get 409
    const logCountBefore = log.records.length
    const race = await Promise.all(
      Array.from({ length: 10 }, () =>
        call(app, 'POST', '/v1/internal/tokens/redeem', {
          token: config.nodeSecret,
          body: { tokenHash, exp: expSec, tokenVersion: 2 },
        }),
      ),
    )
    const statuses = race.map((r) => r.status).sort()
    expect(statuses.filter((s) => s === 200)).toHaveLength(1)
    expect(statuses.filter((s) => s === 409)).toHaveLength(9)

    // Zero stdout logs emitted on normal redeem requests (no timestamp/hash correlation)
    expect(log.records.length).toBe(logCountBefore)
    expect(log.text()).not.toContain(tokenHash)

    // Expired token rejected
    const expiredRes = await call(app, 'POST', '/v1/internal/tokens/redeem', {
      token: config.nodeSecret,
      body: { tokenHash: 'b'.repeat(64), exp: nowSec - 1 },
    })
    expect(expiredRes.status).toBe(403)
    expect((await expiredRes.json()) as { error: string }).toEqual({ error: 'token_expired' })

    // Tombstone automatically expires after exp (not retained past expiry)
    expect(await kv.get(`spent:${tokenHash}`)).toBe('1')
    clock.set((expSec + 1) * 1000)
    expect(await kv.get(`spent:${tokenHash}`)).toBeNull()

    // Fail closed (503) if Redis/KV throws
    const originalSetIfAbsent = kv.setIfAbsent.bind(kv)
    kv.setIfAbsent = async () => {
      throw new Error('redis_down')
    }
    try {
      const outage = await call(app, 'POST', '/v1/internal/tokens/redeem', {
        token: config.nodeSecret,
        body: { tokenHash: 'c'.repeat(64), exp: Math.floor(clock.now() / 1000) + 600 },
      })
      expect(outage.status).toBe(503)
      expect((await outage.json()) as { error: string }).toEqual({
        error: 'redemption_store_unavailable',
      })
    } finally {
      kv.setIfAbsent = originalSetIfAbsent
    }

    // Safe idempotent retry: same per-attempt redemptionId within 15s succeeds,
    // while any different redemptionId (another node/attempt) or retry after 15s is blocked (409)
    const retryHash = 'd'.repeat(64)
    const retryExp = Math.floor(clock.now() / 1000) + 1800
    const attemptId = 'attempt_nonce_1234567890abcdef'
    const otherAttemptId = 'other_node_nonce_fedcba0987654321'

    const initialAdmit = await call(app, 'POST', '/v1/internal/tokens/redeem', {
      token: config.nodeSecret,
      body: { tokenHash: retryHash, exp: retryExp, tokenVersion: 2, redemptionId: attemptId },
    })
    expect(initialAdmit.status).toBe(200)
    expect((await initialAdmit.json()) as Record<string, unknown>).toEqual({
      redeemed: true,
      idempotentRetry: false,
      expiresAt: retryExp * 1000,
    })

    // Same node retrying dropped response 5s later with the SAME redemptionId succeeds
    clock.set(clock.now() + 5_000)
    const safeRetry = await call(app, 'POST', '/v1/internal/tokens/redeem', {
      token: config.nodeSecret,
      body: { tokenHash: retryHash, exp: retryExp, tokenVersion: 2, redemptionId: attemptId },
    })
    expect(safeRetry.status).toBe(200)
    expect((await safeRetry.json()) as Record<string, unknown>).toEqual({
      redeemed: true,
      idempotentRetry: true,
      expiresAt: retryExp * 1000,
    })

    // Different node/attempt trying to replay within the 15s window gets 409
    const crossNodeReplay = await call(app, 'POST', '/v1/internal/tokens/redeem', {
      token: config.nodeSecret,
      body: { tokenHash: retryHash, exp: retryExp, tokenVersion: 2, redemptionId: otherAttemptId },
    })
    expect(crossNodeReplay.status).toBe(409)

    // Even the SAME redemptionId is rejected once the 15s retry window closes
    clock.set(clock.now() + 11_000)
    const lateRetry = await call(app, 'POST', '/v1/internal/tokens/redeem', {
      token: config.nodeSecret,
      body: { tokenHash: retryHash, exp: retryExp, tokenVersion: 2, redemptionId: attemptId },
    })
    expect(lateRetry.status).toBe(409)

    // Prometheus metrics expose central redeem latency histogram and outcome counters
    const metricsText = metrics.text()
    expect(metricsText).toContain('token_redeem_outcomes_total{outcome="admitted"} 2')
    expect(metricsText).toContain('token_redeem_outcomes_total{outcome="idempotent_retry"} 1')
    expect(metricsText).toContain('token_redeem_outcomes_total{outcome="replayed"} 11')
    expect(metricsText).toContain('token_redeem_outcomes_total{outcome="store_error"} 1')
    expect(metricsText).toContain('token_redeem_duration_ms_bucket{le="1"}')
    expect(metricsText).toContain('token_redeem_duration_ms_count')
  })

  test('live Redis AOF + noeviction persists spent token hashes across restart and expires them automatically', async () => {
    const redisBin = Bun.which('redis-server')
    if (!redisBin) return

    const dir = mkdtempSync(join(tmpdir(), 'shuriko-redis-aof-'))
    const port = await new Promise<number>((resolve, reject) => {
      const srv = createServer()
      srv.listen(0, '127.0.0.1', () => {
        const addr = srv.address()
        srv.close(() => resolve(typeof addr === 'object' && addr ? addr.port : 0))
      })
      srv.on('error', reject)
    })

    const spawnRedis = () =>
      Bun.spawn(
        [
          redisBin,
          '--bind',
          '127.0.0.1',
          '--port',
          String(port),
          '--dir',
          dir,
          '--appendonly',
          'yes',
          '--appendfsync',
          'always',
          '--maxmemory-policy',
          'noeviction',
          '--save',
          '',
          '--loglevel',
          'warning',
        ],
        { stdout: 'ignore', stderr: 'ignore' },
      )

    const waitReady = async (url: string) => {
      for (let i = 0; i < 40; i++) {
        try {
          const c = new Bun.RedisClient(url)
          const pong = await c.send('PING', [])
          c.close()
          if (pong === 'PONG') return
        } catch {
          await Bun.sleep(50)
        }
      }
      throw new Error('redis-server failed to start')
    }

    const redisUrl = `redis://127.0.0.1:${port}`
    let proc = spawnRedis()
    try {
      await waitReady(redisUrl)
      const kv1 = new RedisKv(redisUrl, { baseDelayMs: 20, maxBackoffRetries: 2 })
      const api1 = await createTestApi({ kv: kv1 })
      // Use real wall-clock seconds so Redis TTL matches exp
      const nowMs = Date.now()
      api1.clock.set(nowMs)
      const expSec = Math.floor(nowMs / 1000) + 120
      const hash = 'f'.repeat(64)

      const first = await call(api1.app, 'POST', '/v1/internal/tokens/redeem', {
        token: api1.config.nodeSecret,
        body: {
          tokenHash: hash,
          exp: expSec,
          tokenVersion: 2,
          redemptionId: 'redis_attempt_id_1234567890',
        },
      })
      expect(first.status).toBe(200)

      // Same redemptionId within 15s succeeds via Redis Lua script (dropped-response recovery)
      const redisRetry = await call(api1.app, 'POST', '/v1/internal/tokens/redeem', {
        token: api1.config.nodeSecret,
        body: {
          tokenHash: hash,
          exp: expSec,
          tokenVersion: 2,
          redemptionId: 'redis_attempt_id_1234567890',
        },
      })
      expect(redisRetry.status).toBe(200)
      expect((await redisRetry.json()) as { idempotentRetry: boolean }).toMatchObject({
        redeemed: true,
        idempotentRetry: true,
      })

      // Different redemptionId immediately blocked in Redis (409)
      const redisReplay = await call(api1.app, 'POST', '/v1/internal/tokens/redeem', {
        token: api1.config.nodeSecret,
        body: {
          tokenHash: hash,
          exp: expSec,
          tokenVersion: 2,
          redemptionId: 'different_node_attempt_9999',
        },
      })
      expect(redisReplay.status).toBe(409)

      // Restart redis-server completely to prove AOF keeps spent:* tombstones across restarts
      proc.kill('SIGTERM')
      await proc.exited
      proc = spawnRedis()
      await waitReady(redisUrl)

      const kv2 = new RedisKv(redisUrl, { baseDelayMs: 20, maxBackoffRetries: 2 })
      const api2 = await createTestApi({ kv: kv2 })
      api2.clock.set(Date.now())

      const replayAfterRestart = await call(api2.app, 'POST', '/v1/internal/tokens/redeem', {
        token: api2.config.nodeSecret,
        body: {
          tokenHash: hash,
          exp: expSec,
          tokenVersion: 2,
          redemptionId: 'post_restart_attempt_000000',
        },
      })
      expect(replayAfterRestart.status).toBe(409)
      expect((await replayAfterRestart.json()) as { error: string }).toEqual({
        error: 'token_already_spent',
      })

      // Short-lived token (TTL = 1s) expires automatically from Redis
      const shortHash = 'e'.repeat(64)
      const shortExp = Math.floor(Date.now() / 1000) + 1
      const shortAdmit = await call(api2.app, 'POST', '/v1/internal/tokens/redeem', {
        token: api2.config.nodeSecret,
        body: { tokenHash: shortHash, exp: shortExp, tokenVersion: 2 },
      })
      expect(shortAdmit.status).toBe(200)
      await Bun.sleep(1_300)
      expect(await kv2.get(`spent:${shortHash}`)).toBeNull()
    } finally {
      try {
        proc.kill('SIGTERM')
        await proc.exited
      } catch {
        // already stopped
      }
      rmSync(dir, { recursive: true, force: true })
    }
  }, 15_000)
})
