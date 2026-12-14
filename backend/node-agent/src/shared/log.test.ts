import { describe, expect, test } from 'bun:test'

import { Logger } from './log'

describe('node-agent Logger', () => {
  test('allowlists fields, truncates errors to 80 chars, and emits JSON lines to sink', () => {
    const lines: string[] = []
    const log = new Logger((line) => lines.push(line))

    log.info({
      msg: 'request',
      route: '/healthz',
      status: 200,
      durationMs: 12,
      err: 'x'.repeat(120),
      // Extra fields that must never be serialized or retained
      ...({
        ip: '198.51.100.10',
        wgPublicKey: 'secret-wg-key',
        sessionSecret: 'secret-session',
      } as Record<string, unknown>),
    })

    expect(lines).toHaveLength(1)
    const parsed = JSON.parse(lines[0]) as Record<string, unknown>
    expect(parsed).toEqual({
      msg: 'request',
      route: '/healthz',
      status: 200,
      durationMs: 12,
      err: 'x'.repeat(80),
    })
    expect(log.text()).toBe(lines[0])
    expect(log.text()).not.toContain('198.51.100.10')
    expect(log.text()).not.toContain('secret-wg-key')
    expect(log.text()).not.toContain('secret-session')
  })

  test('enforces bounded ring buffer and supports zero-retention sink mode', () => {
    const log = new Logger(() => {}, 2)
    log.info({ msg: 'first' })
    log.info({ msg: 'second' })
    log.info({ msg: 'third' })

    expect(log.records.map((r) => r.msg)).toEqual(['second', 'third'])
    expect(log.text().split('\n')).toHaveLength(2)

    const sinkOnlyLines: string[] = []
    const zeroRetain = new Logger((line) => sinkOnlyLines.push(line), 0)
    zeroRetain.info({ msg: 'ephemeral' })
    expect(zeroRetain.records).toEqual([])
    expect(sinkOnlyLines).toEqual([JSON.stringify({ msg: 'ephemeral' })])
  })
})
