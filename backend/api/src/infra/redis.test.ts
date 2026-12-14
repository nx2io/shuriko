// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { Logger } from '../shared/log'
import { type RedisClient, RedisKv } from './redis'

describe('infra/redis', () => {
  test('encodes KV commands, Lua scripts, and SCAN pagination accurately', async () => {
    const sent: { command: string; args: string[] }[] = []
    let scanCalls = 0
    const kv = new RedisKv('redis://127.0.0.1:6379', {
      log: new Logger(),
      createClient: () => ({
        send: async (command: string, args: string[]) => {
          sent.push({ command, args })
          if (command === 'GET') return 'val-1'
          if (command === 'SET') return 'OK'
          if (command === 'SMEMBERS') return ['tok-1', 'tok-2']
          if (command === 'SCAN') {
            scanCalls++
            return scanCalls === 1 ? ['1', ['k:1', 'k:2']] : ['0', ['k:2', 'k:3']]
          }
          if (command === 'EVAL') {
            if (args[2] === 'grant:abc') {
              return JSON.stringify({ accountId: 'acc-1', info: 'info-b64' })
            }
            if (args[2]?.startsWith('spent:')) {
              return 'admitted'
            }
            return 3
          }
          return null
        },
      }),
    })

    expect(await kv.get('k')).toBe('val-1')
    await kv.set('k', 'v', 120)
    expect(await kv.setIfAbsent('nx', '1', 60)).toBe(true)
    expect(await kv.getDelIfFieldEquals('grant:abc', 'accountId', 'acc-1')).toBe(
      JSON.stringify({ accountId: 'acc-1', info: 'info-b64' }),
    )
    expect(await kv.redeemOnce('spent:h1', 'redemp-1', 60, 1000, 15_000)).toBe('admitted')
    expect(await kv.incr('rate:1', 300)).toBe(3)
    await kv.sadd('sessions:acc-1', 'tok-1', 3600)
    expect(await kv.smembers('sessions:acc-1')).toEqual(['tok-1', 'tok-2'])
    await kv.srem('sessions:acc-1', 'tok-1')
    await kv.del('k')
    expect(await kv.keys('k:')).toEqual(['k:1', 'k:2', 'k:3'])

    expect(sent.find((s) => s.command === 'SET' && s.args.includes('NX'))?.args).toEqual([
      'nx',
      '1',
      'EX',
      '60',
      'NX',
    ])
    const grantEval = sent.find((s) => s.command === 'EVAL' && s.args[2] === 'grant:abc')
    expect(grantEval?.args.slice(1)).toEqual(['1', 'grant:abc', 'accountId', 'acc-1'])
  })

  test('proactively recreates client when onclose fires', async () => {
    const log = new Logger()
    const clients: RedisClient[] = []
    const kv = new RedisKv('redis://127.0.0.1:6379', {
      log,
      createClient: () => {
        const client: RedisClient = {
          send: async () => 'ok',
          close: () => {},
        }
        clients.push(client)
        return client
      },
    })

    clients[0]?.onclose?.(new Error('reset'))
    expect(await kv.get('key')).toBe('ok')
    expect(clients).toHaveLength(2)
    expect(log.records.some((r) => r.msg === 'redis_connection_closed')).toBe(true)
    expect(log.records.some((r) => r.msg === 'redis_proactive_reconnect')).toBe(true)
  })

  test('auto-reconnects with 1 immediate attempt + backoff retries and logs each attempt status', async () => {
    const log = new Logger()
    let clientCreations = 0
    let sendCalls = 0
    let closedCount = 0

    const kv = new RedisKv('redis://127.0.0.1:6379', {
      log,
      baseDelayMs: 1,
      maxBackoffRetries: 5,
      createClient: () => {
        clientCreations++
        return {
          send: async () => {
            sendCalls++
            if (sendCalls <= 2) {
              throw new Error('Connection closed by peer')
            }
            return 'recovered-value'
          },
          close: () => {
            closedCount++
          },
        }
      },
    })

    const value = await kv.get('session:1')
    expect(value).toBe('recovered-value')
    expect(clientCreations).toBe(3)
    expect(closedCount).toBe(2)

    expect(
      log.records.map((r) => ({
        msg: r.msg,
        outcome: r.outcome,
        attempt: r.attempt,
        maxAttempts: r.maxAttempts,
      })),
    ).toEqual([
      {
        msg: 'redis_connection_lost',
        outcome: 'failed',
        attempt: undefined,
        maxAttempts: undefined,
      },
      {
        msg: 'redis_reconnect_attempt',
        outcome: 'reconnecting',
        attempt: 1,
        maxAttempts: 6,
      },
      {
        msg: 'redis_reconnect_attempt_failed',
        outcome: 'failed',
        attempt: 1,
        maxAttempts: 6,
      },
      {
        msg: 'redis_reconnect_attempt',
        outcome: 'reconnecting',
        attempt: 2,
        maxAttempts: 6,
      },
      {
        msg: 'redis_reconnected',
        outcome: 'recovered',
        attempt: 2,
        maxAttempts: 6,
      },
    ])
  })

  test('stops after 1 immediate + 5 backoff reconnect attempts (6 total) when permanently down', async () => {
    const log = new Logger()
    let sendCalls = 0

    const kv = new RedisKv('redis://127.0.0.1:6379', {
      log,
      baseDelayMs: 1,
      maxBackoffRetries: 5,
      createClient: () => ({
        send: async () => {
          sendCalls++
          throw new Error('ECONNREFUSED')
        },
      }),
    })

    await expect(kv.get('k')).rejects.toThrow('ECONNREFUSED')
    expect(sendCalls).toBe(7)
    const lastRecord = log.records[log.records.length - 1]
    expect(lastRecord?.msg).toBe('redis_reconnect_exhausted')
    expect(lastRecord?.outcome).toBe('exhausted')
    expect(lastRecord?.attempt).toBe(6)
    expect(lastRecord?.maxAttempts).toBe(6)
  })

  test.skipIf(process.env.SHURIKO_STAGING !== '1')(
    '[STAGING] RedisKv connects to live Redis and round-trips setIfAbsent/redeemOnce',
    async () => {
      const url = process.env.SHURIKO_STAGING_REDIS_URL ?? process.env.REDIS_URL
      if (!url) {
        throw new Error('SHURIKO_STAGING=1 requires SHURIKO_STAGING_REDIS_URL or REDIS_URL')
      }
      const kv = new RedisKv(url, { baseDelayMs: 10, maxBackoffRetries: 2 })
      const key = `staging:test:${crypto.randomUUID()}`
      try {
        expect(await kv.setIfAbsent(key, '1', 10)).toBe(true)
        expect(await kv.setIfAbsent(key, '1', 10)).toBe(false)
      } finally {
        await kv.del(key)
      }
    },
  )
})
