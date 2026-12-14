// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { Logger, routeTemplate } from './log'

describe('shared/log', () => {
  test('Logger allowlists fields, drops PII/unknown fields, and truncates err to 80 chars', () => {
    const lines: string[] = []
    const log = new Logger((line) => lines.push(line))

    log.info({
      msg: 'request',
      route: '/v1/sessions',
      status: 200,
      durationMs: 12,
      err: 'E'.repeat(120),
      provider: 'stripe',
      operation: 'checkout',
      outcome: 'paid',
      attempt: 2,
      maxAttempts: 6,
      // @ts-expect-error testing runtime stripping of non-allowlisted fields
      email: 'alice@example.com',
      ip: '198.51.100.1',
    })

    expect(log.records).toHaveLength(1)
    const rec = log.records[0]!
    expect(rec.err).toBe('E'.repeat(80))
    expect(rec.provider).toBe('stripe')
    expect(rec.operation).toBe('checkout')
    expect(rec.outcome).toBe('paid')
    expect(rec.attempt).toBe(2)
    expect(rec.maxAttempts).toBe(6)
    expect(lines[0]).not.toContain('alice@example.com')
    expect(lines[0]).not.toContain('198.51.100.1')
    expect(log.text()).toBe(lines[0])
  })

  test('Logger validates shortLabel and positive integer attempt fields and caps ring buffer', () => {
    const log = new Logger(() => {}, 2)

    log.info({
      msg: 'first',
      provider: 'INVALID-UPPER!',
      operation: 'op_1',
      outcome: 'ok',
      attempt: 0,
      maxAttempts: -1,
    })
    log.info({ msg: 'second' })
    log.info({ msg: 'third' })

    expect(log.records.map((r) => r.msg)).toEqual(['second', 'third'])

    const checkLog = new Logger()
    checkLog.info({
      msg: 'test',
      provider: 'BAD!',
      operation: 'good_op',
      attempt: 0,
      maxAttempts: 1.5,
    })
    expect(checkLog.records[0]?.provider).toBeUndefined()
    expect(checkLog.records[0]?.operation).toBe('good_op')
    expect(checkLog.records[0]?.attempt).toBeUndefined()
    expect(checkLog.records[0]?.maxAttempts).toBeUndefined()
  })

  test('routeTemplate redacts hex and base64url path IDs', () => {
    expect(routeTemplate('/v1/ads/nonce/0123456789abcdef0123456789abcdef')).toBe(
      '/v1/ads/nonce/:id',
    )
    expect(routeTemplate('/v1/billing/web/session/ABCDEFGHIJKLMNOPQRSTUVWXYZ1234/complete')).toBe(
      '/v1/billing/web/session/:id/complete',
    )
    expect(routeTemplate('/v1/tokens/sign')).toBe('/v1/tokens/sign')
  })
})
