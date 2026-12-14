import { describe, expect, test } from 'bun:test'

import { readInfraFile } from '../../test-helpers'

function parseUnboundDirectives(content: string): Map<string, string[]> {
  const directives = new Map<string, string[]>()
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#') || line === 'server:') continue
    const colonIdx = line.indexOf(':')
    if (colonIdx <= 0) continue
    const key = line.slice(0, colonIdx).trim()
    const val = line.slice(colonIdx + 1).trim()
    const existing = directives.get(key) ?? []
    existing.push(val)
    directives.set(key, existing)
  }
  return directives
}

describe('host systemd Unbound configuration (infra/systemd/host/unbound.conf)', () => {
  test('binds strictly to tunnel interface 10.8.0.1 and disables all query/reply/servfail/syslog logging', () => {
    const conf = parseUnboundDirectives(readInfraFile('systemd/host/unbound.conf'))

    expect(conf.get('interface')).toEqual(['10.8.0.1'])
    expect(conf.get('access-control')).toEqual(['10.8.0.0/16 allow', '127.0.0.0/8 allow'])
    expect(conf.get('verbosity')).toEqual(['0'])
    expect(conf.get('logfile')).toEqual(['""'])
    expect(conf.get('use-syslog')).toEqual(['no'])
    expect(conf.get('log-queries')).toEqual(['no'])
    expect(conf.get('log-replies')).toEqual(['no'])
    expect(conf.get('log-servfail')).toEqual(['no'])
    expect(conf.get('hide-identity')).toEqual(['yes'])
    expect(conf.get('hide-version')).toEqual(['yes'])
    expect(conf.get('qname-minimisation')).toEqual(['yes'])
    expect(conf.get('do-ip4')).toEqual(['yes'])
    expect(conf.get('do-ip6')).toEqual(['yes'])
  })
})
