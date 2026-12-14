// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { RedisKv } from '../../infra/redis'
import { call, createTestApi } from '../../testing'

describe('tokens.controller (redeem)', () => {
  test('central /v1/internal/tokens/redeem is atomic, rejects extra PII fields, expires at exp, fails closed, suppresses logs, and records latency metrics', async () => {
    const { app, kv, clock, config, log, metrics } = await createTestApi()
    const nowSec = Math.floor(clock.now() / 1000)
    const expSec = nowSec + 1800
    const tokenHash = '0123456789abcdef'.repeat(4)

    expect(
      (
        await call(app, 'POST', '/v1/internal/tokens/redeem', {
          token: 'bad-secret',
          body: { tokenHash, exp: expSec },
        })
      ).status,
    ).toBe(401)

    expect(
      (
        await call(app, 'POST', '/v1/internal/tokens/redeem', {
          token: config.nodeSecret,
          body: { tokenHash, exp: expSec, clientIp: '198.51.100.1' },
        })
      ).status,
    ).toBe(400)

    // Exceeding maxTokenRedeemTtlSeconds is rejected
    expect(
      (
        await call(app, 'POST', '/v1/internal/tokens/redeem', {
          token: config.nodeSecret,
          body: { tokenHash, exp: nowSec + config.maxTokenRedeemTtlSeconds + 10 },
        })
      ).status,
    ).toBe(400)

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
    const statuses = race.map((r) => r.status)
    expect(statuses.filter((s) => s === 200)).toHaveLength(1)
    expect(statuses.filter((s) => s === 409)).toHaveLength(9)

    // Zero stdout logs emitted on normal redeem requests
    expect(log.records.length).toBe(logCountBefore)
    expect(log.text()).not.toContain(tokenHash)

    // Expired token rejected
    const expiredRes = await call(app, 'POST', '/v1/internal/tokens/redeem', {
      token: config.nodeSecret,
      body: { tokenHash: 'b'.repeat(64), exp: nowSec - 1 },
    })
    expect(expiredRes.status).toBe(403)
    expect(await expiredRes.json()).toEqual({ error: 'token_expired' })

    // Tombstone automatically expires after exp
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
      expect(await outage.json()).toEqual({ error: 'redemption_store_unavailable' })
    } finally {
      kv.setIfAbsent = originalSetIfAbsent
    }

    // Safe idempotent retry within 15s for identical redemptionId
    const retryHash = 'd'.repeat(64)
    const retryExp = Math.floor(clock.now() / 1000) + 1800
    const attemptId = 'attempt_nonce_1234567890abcdef'
    const otherAttemptId = 'other_node_nonce_fedcba0987654321'

    const initialAdmit = await call(app, 'POST', '/v1/internal/tokens/redeem', {
      token: config.nodeSecret,
      body: { tokenHash: retryHash, exp: retryExp, tokenVersion: 2, redemptionId: attemptId },
    })
    expect(initialAdmit.status).toBe(200)
    expect(await initialAdmit.json()).toEqual({
      redeemed: true,
      idempotentRetry: false,
      expiresAt: retryExp * 1000,
    })

    clock.set(clock.now() + 5_000)
    const safeRetry = await call(app, 'POST', '/v1/internal/tokens/redeem', {
      token: config.nodeSecret,
      body: { tokenHash: retryHash, exp: retryExp, tokenVersion: 2, redemptionId: attemptId },
    })
    expect(safeRetry.status).toBe(200)
    expect(await safeRetry.json()).toEqual({
      redeemed: true,
      idempotentRetry: true,
      expiresAt: retryExp * 1000,
    })

    const crossNodeReplay = await call(app, 'POST', '/v1/internal/tokens/redeem', {
      token: config.nodeSecret,
      body: { tokenHash: retryHash, exp: retryExp, tokenVersion: 2, redemptionId: otherAttemptId },
    })
    expect(crossNodeReplay.status).toBe(409)

    clock.set(clock.now() + 11_000)
    const lateRetry = await call(app, 'POST', '/v1/internal/tokens/redeem', {
      token: config.nodeSecret,
      body: { tokenHash: retryHash, exp: retryExp, tokenVersion: 2, redemptionId: attemptId },
    })
    expect(lateRetry.status).toBe(409)

    const metricsText = metrics.text()
    expect(metricsText).toContain('token_redeem_outcomes_total{outcome="admitted"} 2')
    expect(metricsText).toContain('token_redeem_outcomes_total{outcome="idempotent_retry"} 1')
    expect(metricsText).toContain('token_redeem_outcomes_total{outcome="replayed"} 11')
    expect(metricsText).toContain('token_redeem_outcomes_total{outcome="store_error"} 1')
    expect(metricsText).toContain('token_redeem_duration_ms_bucket{le="1"}')
    expect(metricsText).toContain('token_redeem_duration_ms_count')
  })

  test('enforces LEGACY_V1_SUNSET_AT on central /v1/internal/tokens/redeem', async () => {
    const sunsetAtMs = 1_800_000_000_000
    const { app, clock, config } = await createTestApi({
      env: { LEGACY_V1_SUNSET_AT: String(sunsetAtMs) },
    })
    clock.set(sunsetAtMs + 1000)
    const expSec = Math.floor(clock.now() / 1000) + 3600
    const v1Redeem = await call(app, 'POST', '/v1/internal/tokens/redeem', {
      token: config.nodeSecret,
      body: { tokenHash: 'a'.repeat(64), exp: expSec, tokenVersion: 1 },
    })
    expect(v1Redeem.status).toBe(403)
    expect(await v1Redeem.json()).toEqual({ error: 'legacy_token_sunset' })
  })

  test.skipIf(process.env.SHURIKO_STAGING !== '1')(
    '[STAGING] live Redis AOF + noeviction persists spent token hashes across restart and expires them automatically',
    async () => {
      const redisBin = Bun.which('redis-server')
      if (!redisBin) {
        throw new Error('SHURIKO_STAGING=1 requires redis-server binary on PATH')
      }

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
        expect(await redisRetry.json()).toMatchObject({
          redeemed: true,
          idempotentRetry: true,
        })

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
        expect(await replayAfterRestart.json()).toEqual({ error: 'token_already_spent' })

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
    },
    15_000,
  )
})
