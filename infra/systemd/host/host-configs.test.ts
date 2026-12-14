import { describe, expect, test } from 'bun:test'

import { parseIniSections, readInfraFile } from '../../test-helpers'

describe('host systemd configurations (journald.conf, nftables.conf)', () => {
  test('journald.conf forces volatile RAM-only log storage', () => {
    const sections = parseIniSections(readInfraFile('systemd/host/journald.conf'))
    expect(sections.Journal).toContainEqual(['Storage', 'volatile'])
  })

  test('nftables.conf enforces default-drop input, tunnel DNS allowlist, SMTP block, and wg0 IPv6 leak drop', () => {
    const nft = readInfraFile('systemd/host/nftables.conf')
    expect(nft.startsWith('#!/usr/sbin/nft -f')).toBe(true)
    expect(nft).toContain('table inet vpn')

    const inputMatch = nft.match(/chain input\s*\{([\s\S]*?)\n\t\}/)
    expect(inputMatch).not.toBeNull()
    const inputChain = inputMatch?.[1] ?? ''
    expect(inputChain).toContain('type filter hook input priority filter')
    expect(inputChain).toContain('policy drop')
    expect(inputChain).toContain('iif "lo" accept')
    expect(inputChain).toContain('ct state established,related accept')
    expect(inputChain).toContain('tcp dport { 22, 80, 443, 3001 } accept')
    expect(inputChain).toContain('udp dport 51820 accept')
    expect(inputChain).toContain('iifname "wg0" ip saddr 10.8.0.0/16 udp dport 53 accept')
    expect(inputChain).toContain('iifname "wg0" ip saddr 10.8.0.0/16 tcp dport 53 accept')

    const postMatch = nft.match(/chain postrouting\s*\{([\s\S]*?)\n\t\}/)
    expect(postMatch).not.toBeNull()
    expect(postMatch?.[1]).toContain('ip saddr 10.8.0.0/16 masquerade')

    const fwdMatch = nft.match(/chain forward\s*\{([\s\S]*?)\n\t\}/)
    expect(fwdMatch).not.toBeNull()
    const fwdChain = fwdMatch?.[1] ?? ''
    expect(fwdChain).toContain('ip saddr 10.8.0.0/16 tcp dport 25 drop')
    expect(fwdChain).toContain('iifname "wg0" meta nfproto ipv6 drop')
  })
})
