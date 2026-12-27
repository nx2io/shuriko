import { describe, expect, test } from 'bun:test'

import { createErrorSender, isInstatusDsn } from './sender'

const DSN = `https://${'ab'.repeat(18)}@api.example.com/sentry/1`

function harness(options: { release?: string; tags?: Record<string, string> } = {}) {
  const sent: { url: string; init: RequestInit }[] = []
  let at = 1_800_000_000_000
  const sender = createErrorSender({
    dsn: DSN,
    service: 'svc',
    ...options,
    now: () => at,
    fetch: async (url, init) => {
      sent.push({ url, init })
    },
  })
  if (!sender) throw new Error('sender expected')
  return { sender, sent, advance: (ms: number) => (at += ms) }
}

describe('createErrorSender', () => {
  test('is off without a valid DSN', () => {
    for (const dsn of [undefined, '', '  ', 'nope', 'https://short@api.example.com/sentry/1']) {
      expect(createErrorSender({ dsn, service: 'svc' })).toBeNull()
    }
    expect(isInstatusDsn(DSN.replace('https', 'http'))).toBe(false)
    expect(isInstatusDsn(DSN)).toBe(true)
  })

  test('posts only the expected fields', () => {
    const { sender, sent } = harness({ release: 'abc123', tags: { node: 'de-fra-01', bad: 'a b' } })
    sender.capture(Object.assign(new Error('peer 203.0.113.77 failed'), { peer: 'secret' }), {
      fatal: true,
    })
    expect(sent[0]?.url).toBe('https://api.example.com/sentry/api/1/envelope/')
    const body = String(sent[0]?.init.body)
    expect(body).not.toContain('203.0.113.77')
    expect(body).not.toContain('failed')
    expect(body).not.toContain('secret')
    const event = JSON.parse(body.split('\n')[2] ?? '')
    expect(Object.keys(event).sort()).toEqual([
      'event_id',
      'exception',
      'level',
      'platform',
      'release',
      'tags',
      'timestamp',
    ])
    expect(event.tags).toEqual({ service: 'svc', node: 'de-fra-01' })
    expect(event.level).toBe('fatal')
    expect(event.exception.values[0].value).toBe('Message not sent')
  })

  test('sends a repeated error once per 10 minutes and caps each hour', () => {
    const { sender, sent, advance } = harness()
    const same = new Error('same')
    sender.capture(same)
    sender.capture(same)
    expect(sent).toHaveLength(1)
    advance(10 * 60_000)
    sender.capture(same)
    expect(sent).toHaveLength(2)
    for (let i = 0; i < 50; i++) sender.capture({ name: `E${i}`, message: 'x' })
    expect(sent).toHaveLength(30)
  })

  test('never throws when the network fails', async () => {
    const sender = createErrorSender({
      dsn: DSN,
      service: 'svc',
      fetch: () => Promise.reject(new Error('offline')),
    })
    sender?.capture(new Error('x'))
    await sender?.flush(100)
  })
})
