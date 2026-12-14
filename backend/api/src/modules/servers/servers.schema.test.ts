// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { heartbeatSchema } from './servers.schema'

const validBase = {
  nodeId: 'eu-ie-01',
  region: 'Europe',
  country: 'IE',
  hostname: '198.51.100.10',
  port: 51820,
  publicKey: `${'A'.repeat(43)}=`,
  load: 12,
  activePeers: 5,
  freeTier: true,
  agentUrl: 'https://198.51.100.10:3001',
}

describe('servers.schema', () => {
  test('heartbeatSchema rejects control characters in label and invalid region/country/key/flow', () => {
    expect(heartbeatSchema.safeParse({ ...validBase, label: 'No-Log' }).success).toBe(true)
    expect(heartbeatSchema.safeParse({ ...validBase, label: 'No\u0000Log' }).success).toBe(false)
    expect(heartbeatSchema.safeParse({ ...validBase, label: 'Line\nBreak' }).success).toBe(false)
    expect(heartbeatSchema.safeParse({ ...validBase, region: 'North America' }).success).toBe(true)
    expect(heartbeatSchema.safeParse({ ...validBase, region: 'North America!' }).success).toBe(false)
    expect(heartbeatSchema.safeParse({ ...validBase, country: 'de' }).success).toBe(false)
    expect(heartbeatSchema.safeParse({ ...validBase, publicKey: 'bad' }).success).toBe(false)

    expect(
      heartbeatSchema.safeParse({
        ...validBase,
        protocols: {
          vless: {
            enabled: true,
            healthy: true,
            port: 443,
            flow: 'invalid-flow',
            realityPublicKey: 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG',
            shortIds: ['1234'],
            sni: 'www.cloudflare.com',
          },
        },
      }).success,
    ).toBe(false)

    expect(
      heartbeatSchema.safeParse({
        ...validBase,
        protocols: {
          hysteria2: {
            enabled: true,
            healthy: true,
            port: 443,
            sni: '198.51.100.10',
            obfs: 'salamander',
            certMode: 'self-signed',
            certPinSha256: 'a'.repeat(64),
          },
        },
      }).success,
    ).toBe(true)
  })
})
