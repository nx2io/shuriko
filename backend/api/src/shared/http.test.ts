// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { bearer, clientBucket, clientIp, fail, safeEqual, type Status } from './http'

describe('shared/http', () => {
  test('fail sets HTTP status and returns { error }', () => {
    const set: Status = {}
    expect(fail(set, 403, 'quota_exceeded')).toEqual({ error: 'quota_exceeded' })
    expect(set.status).toBe(403)
  })

  test('bearer extracts non-empty Bearer token and rejects malformed headers', () => {
    expect(bearer(null)).toBeNull()
    expect(bearer('')).toBeNull()
    expect(bearer('Basic abc')).toBeNull()
    expect(bearer('Bearer ')).toBeNull()
    expect(bearer('Bearer    ')).toBeNull()
    expect(bearer('Bearer my-token-123')).toBe('my-token-123')
    expect(bearer('Bearer  padded-token  ')).toBe('padded-token')
  })

  test('safeEqual compares strings in constant time', () => {
    expect(safeEqual('secret-abc', 'secret-abc')).toBe(true)
    expect(safeEqual('secret-abc', 'secret-abd')).toBe(false)
    expect(safeEqual('secret-abc', 'secret-ab')).toBe(false)
    expect(safeEqual('', '')).toBe(true)
  })

  test('clientIp and clientBucket use the rightmost trusted X-Forwarded-For hop', () => {
    const reqA = new Request('http://api.local/v1/sessions', {
      headers: { 'x-forwarded-for': '198.51.100.1, 203.0.113.42' },
    })
    const reqB = new Request('http://api.local/v1/sessions', {
      headers: { 'x-forwarded-for': '198.51.100.99, 203.0.113.42' },
    })
    expect(clientIp(reqA)).toBe('203.0.113.42')
    expect(clientIp(reqB)).toBe('203.0.113.42')
    expect(clientBucket(reqA, 'salt')).toBe(clientBucket(reqB, 'salt'))
    expect(clientBucket(reqA, 'salt')).toMatch(/^[a-f0-9]{32}$/)
    expect(clientBucket(reqA, 'salt-1')).not.toBe(clientBucket(reqA, 'salt-2'))

    const realIpReq = new Request('http://api.local/v1/sessions', {
      headers: { 'x-real-ip': ' 192.0.2.5 ' },
    })
    expect(clientIp(realIpReq)).toBe('192.0.2.5')

    const localReq = new Request('http://api.local/v1/sessions')
    expect(clientIp(localReq)).toBe('local')
  })
})
