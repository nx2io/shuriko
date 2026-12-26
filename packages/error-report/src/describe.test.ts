import { describe, expect, test } from 'bun:test'

import { describeError, redactText } from './describe'

const SECRETS = [
  'person@example.com',
  '203.0.113.77',
  '203.0.113.77:51820',
  '10.8.0.7/32',
  '2001:db8:85a3::8a2e:370:7334',
  '::1',
  'fe80::1%eth0',
  'k7Jd92LsPq0XvBn3TzRw',
  'QWERTYuiopASDFGHjklz',
  '3f2b8c1e-9a4d-4c1b-8f0e-2d7a6b5c4e3f',
  'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.c2lnbmF0dXJl',
  'bWFkZS11cC1wcml2YXRlLWtleS1mb3ItdGVzdHM9PT0=',
  'https://api.example.com/v1/x?session=abc',
  'accounts/abc',
  '/home/someone/file.txt',
  'C:\\Users\\someone\\file.txt',
  'visited-site.example.org',
  '1735245296',
]

describe('redactText', () => {
  test.each(SECRETS)('removes %s bare, quoted, and inside a sentence', (secret) => {
    for (const text of [secret, `failed for ${secret} now`, `failed: "${secret}"`, `(${secret})`]) {
      const clean = redactText(text)
      expect(clean).not.toContain(secret)
      for (const part of secret.split(/[^A-Za-z0-9]+/).filter((p) => p.length >= 5)) {
        expect(clean).not.toContain(part)
      }
    }
  })

  test('removes quoted plain words and an unclosed quote', () => {
    expect(redactText('Unexpected token \'h\', "hunter two"... is not valid JSON')).toBe(
      'Unexpected token [value], [value]... is not valid JSON',
    )
    expect(redactText('bad input "hunter two')).toBe('bad input [value]')
  })

  test('keeps ordinary error text readable', () => {
    expect(redactText('Redis connection refused after 3 attempts')).toBe(
      'Redis connection refused after 3 attempts',
    )
  })
})

describe('describeError', () => {
  test('keeps type, code, and short frames, and drops every other property', () => {
    const error = Object.assign(new TypeError('no account k7Jd92LsPq0XvBn3TzRw'), {
      code: 'ECONNREFUSED',
      address: '203.0.113.77',
      cause: new Error('person@example.com'),
      request: { headers: { authorization: 'Bearer abc' } },
    })
    const report = describeError(error)
    expect(report.type).toBe('TypeError')
    expect(report.code).toBe('ECONNREFUSED')
    expect(report.message).toBe('no account [id]')
    expect(report.frames[0]?.file).toBe('error-report/src/describe.test.ts')
    const text = JSON.stringify(report)
    for (const secret of ['k7Jd92', '203.0', 'person@', 'Bearer', 'authorization']) {
      expect(text).not.toContain(secret)
    }
  })

  test('drops origins and query strings from browser frames', () => {
    const report = describeError({
      name: 'Error',
      message: 'x',
      stack:
        'pay@https://shuriko.example/dist/checkout.js?session=SECRETSECRET:10:22\n@https://shuriko.example/dist/client.js:3:4',
    })
    expect(report.frames).toEqual([
      { function: 'pay', file: 'dist/checkout.js', line: 10, column: 22 },
      { function: '<anonymous>', file: 'dist/client.js', line: 3, column: 4 },
    ])
  })

  test('does not read frames out of a hostile message or name', () => {
    const error = new Error('boom\n    at person (/tmp/secret-name/x.ts:1:2)')
    error.name = 'person@example.com'
    const text = JSON.stringify(describeError(error))
    expect(text).not.toContain('secret-name')
    expect(text).not.toContain('person@')
  })

  test('handles values that are not errors', () => {
    expect(describeError('token abcdefghijklmnopqrst').message).toBe('token [id]')
    expect(describeError(undefined).type).toBe('Error')
    expect(describeError({ email: 'person@example.com' }).stack).toBe('Error')
  })
})
