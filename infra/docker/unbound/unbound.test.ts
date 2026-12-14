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

describe('docker Unbound configuration (unbound.compose.conf)', () => {
  test('enforces zero-log privacy directives and VPN subnet access control', () => {
    const conf = parseUnboundDirectives(readInfraFile('docker/unbound/unbound.compose.conf'))

    expect(conf.get('interface')).toEqual(['0.0.0.0'])
    expect(conf.get('access-control')).toEqual(
      expect.arrayContaining(['10.8.0.0/16 allow', '127.0.0.0/8 allow', '172.16.0.0/12 allow']),
    )
    expect(conf.get('verbosity')).toEqual(['0'])
    expect(conf.get('log-queries')).toEqual(['no'])
    expect(conf.get('hide-identity')).toEqual(['yes'])
    expect(conf.get('hide-version')).toEqual(['yes'])
    expect(conf.get('qname-minimisation')).toEqual(['yes'])
    expect(conf.get('do-ip4')).toEqual(['yes'])
    expect(conf.get('do-ip6')).toEqual(['yes'])
  })
})
