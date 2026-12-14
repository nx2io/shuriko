import { describe, expect, test } from 'bun:test'

import { clockAt } from '../testing'
import { HttpCentralRedeemer, MemoryCentralRedeemer } from './redeem-client'

describe('CentralRedeemer clients', () => {
  test('MemoryCentralRedeemer enforces single-use, 15s idempotent retry, expiry, v1 sunset, and outages', async () => {
    const now = Date.parse('2026-10-16T00:00:00Z')
    const clock = clockAt(now)
    const redeemer = new MemoryCentralRedeemer(clock)
    const exp = Math.floor(now / 1000) + 3600

    const first = await redeemer.redeem({
      tokenHash: 'a'.repeat(64),
      exp,
      tokenVersion: 2,
      redemptionId: 'r1',
    })
    expect(first.outcome).toBe('admitted')
    if (first.outcome === 'admitted') expect(first.idempotentRetry).toBe(false)

    // Same redemptionId within 15s -> idempotent retry
    clock.advance(10_000)
    const retry = await redeemer.redeem({
      tokenHash: 'a'.repeat(64),
      exp,
      tokenVersion: 2,
      redemptionId: 'r1',
    })
    expect(retry.outcome).toBe('admitted')
    if (retry.outcome === 'admitted') expect(retry.idempotentRetry).toBe(true)

    // Different redemptionId -> replayed
    const diffId = await redeemer.redeem({
      tokenHash: 'a'.repeat(64),
      exp,
      tokenVersion: 2,
      redemptionId: 'r2',
    })
    expect(diffId.outcome).toBe('replayed')

    // Same redemptionId after 15s window -> replayed
    clock.advance(10_000)
    const lateRetry = await redeemer.redeem({
      tokenHash: 'a'.repeat(64),
      exp,
      tokenVersion: 2,
      redemptionId: 'r1',
    })
    expect(lateRetry.outcome).toBe('replayed')

    // Expired token
    const expired = await redeemer.redeem({
      tokenHash: 'b'.repeat(64),
      exp: Math.floor(clock.now() / 1000) - 1,
      tokenVersion: 2,
      redemptionId: 'r3',
    })
    expect(expired.outcome).toBe('expired')

    // v1 sunset
    redeemer.sunsetV1AtMs = clock.now()
    const sunset = await redeemer.redeem({
      tokenHash: 'c'.repeat(64),
      exp,
      tokenVersion: 1,
      redemptionId: 'r4',
    })
    expect(sunset.outcome).toBe('sunset')

    // Outage fail-closed
    redeemer.unavailable = true
    const out = await redeemer.redeem({
      tokenHash: 'd'.repeat(64),
      exp,
      tokenVersion: 2,
      redemptionId: 'r5',
    })
    expect(out.outcome).toBe('unavailable')
  })

  test('HttpCentralRedeemer retries dropped 200 and 5xx once with the SAME redemptionId and zero PII', async () => {
    let serverCalls = 0
    const seenPayloads: Array<Record<string, unknown>> = []
    const seenHeaders: Array<Headers> = []
    let seenUrl = ''

    const httpRedeemer = new HttpCentralRedeemer({
      apiBase: 'http://control.local/',
      nodeSecret: 'node-secret-abc',
      retryDelayMs: 5,
      fetchImpl: (async (url, init) => {
        serverCalls += 1
        seenUrl = String(url)
        seenHeaders.push(new Headers(init?.headers))
        seenPayloads.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>)
        if (serverCalls === 1) {
          throw new Error('simulated_dropped_200_after_commit')
        }
        return Response.json({ redeemed: true, idempotentRetry: true, expiresAt: 1_800_000_000 })
      }) as typeof fetch,
    })

    const retryResult = await httpRedeemer.redeem({
      tokenHash: 'a'.repeat(64),
      exp: 1_800_000,
      tokenVersion: 2,
      redemptionId: 'node_attempt_1234567890abcdef',
    })

    expect(seenUrl).toBe('http://control.local/v1/internal/tokens/redeem')
    expect(seenHeaders[0].get('authorization')).toBe('Bearer node-secret-abc')
    expect(Object.keys(seenPayloads[0]).sort()).toEqual([
      'exp',
      'redemptionId',
      'tokenHash',
      'tokenVersion',
    ])
    expect(retryResult.outcome).toBe('admitted')
    if (retryResult.outcome === 'admitted') {
      expect(retryResult.idempotentRetry).toBe(true)
    }
    expect(serverCalls).toBe(2)
    expect(seenPayloads.map((p) => p.redemptionId)).toEqual([
      'node_attempt_1234567890abcdef',
      'node_attempt_1234567890abcdef',
    ])
  })

  test('HttpCentralRedeemer maps 409, 403 sunset/expired, 5xx retry exhaustion, and 4xx fail-closed', async () => {
    const input = {
      tokenHash: 'b'.repeat(64),
      exp: 1_800_000,
      tokenVersion: 1 as const,
      redemptionId: 'red_1',
    }

    // 409 -> replayed (no retry)
    let calls = 0
    const replayClient = new HttpCentralRedeemer({
      apiBase: 'http://control.local',
      nodeSecret: 's',
      retryDelayMs: 1,
      fetchImpl: (async () => {
        calls += 1
        return new Response(JSON.stringify({ error: 'token_spent' }), { status: 409 })
      }) as unknown as typeof fetch,
    })
    expect((await replayClient.redeem(input)).outcome).toBe('replayed')
    expect(calls).toBe(1)

    // 403 legacy_token_sunset -> sunset
    const sunsetClient = new HttpCentralRedeemer({
      apiBase: 'http://control.local',
      nodeSecret: 's',
      retryDelayMs: 1,
      fetchImpl: (async () =>
        new Response(JSON.stringify({ error: 'legacy_token_sunset' }), {
          status: 403,
        })) as unknown as typeof fetch,
    })
    expect((await sunsetClient.redeem(input)).outcome).toBe('sunset')

    // 403 other -> expired
    const expiredClient = new HttpCentralRedeemer({
      apiBase: 'http://control.local',
      nodeSecret: 's',
      retryDelayMs: 1,
      fetchImpl: (async () =>
        new Response(JSON.stringify({ error: 'token_expired' }), {
          status: 403,
        })) as unknown as typeof fetch,
    })
    expect((await expiredClient.redeem(input)).outcome).toBe('expired')

    // 503 then 200 -> retries once and admits
    let retry5xxCalls = 0
    const retry5xxClient = new HttpCentralRedeemer({
      apiBase: 'http://control.local',
      nodeSecret: 's',
      retryDelayMs: 1,
      fetchImpl: (async () => {
        retry5xxCalls += 1
        if (retry5xxCalls === 1) {
          return new Response('unavailable', { status: 503 })
        }
        return Response.json({ idempotentRetry: false })
      }) as unknown as typeof fetch,
    })
    const res5xx = await retry5xxClient.redeem(input)
    expect(res5xx.outcome).toBe('admitted')
    expect(retry5xxCalls).toBe(2)

    // Persistent 500 -> retries once then unavailable
    let persist500Calls = 0
    const persist500Client = new HttpCentralRedeemer({
      apiBase: 'http://control.local',
      nodeSecret: 's',
      retryDelayMs: 1,
      fetchImpl: (async () => {
        persist500Calls += 1
        return new Response('err', { status: 500 })
      }) as unknown as typeof fetch,
    })
    expect((await persist500Client.redeem(input)).outcome).toBe('unavailable')
    expect(persist500Calls).toBe(2)

    // 401 -> no retry, unavailable
    let unauthCalls = 0
    const unauthClient = new HttpCentralRedeemer({
      apiBase: 'http://control.local',
      nodeSecret: 's',
      retryDelayMs: 1,
      fetchImpl: (async () => {
        unauthCalls += 1
        return new Response('unauthorized', { status: 401 })
      }) as unknown as typeof fetch,
    })
    expect((await unauthClient.redeem(input)).outcome).toBe('unavailable')
    expect(unauthCalls).toBe(1)
  })
})
