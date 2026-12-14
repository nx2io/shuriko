// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { call, createTestApi } from '../../testing'
import { agentOrigin, listNodes, NODE_TTL } from './servers.service'

describe('servers module', () => {
  test('agentOrigin enforces HTTPS in production, allows HTTP in dev, and rejects credentials or bad URLs', () => {
    expect(agentOrigin('https://us-dal-01.example.com:3001/v1/session', 'production')).toBe(
      'https://us-dal-01.example.com:3001',
    )
    expect(agentOrigin('http://127.0.0.1:3001/extra', 'development')).toBe('http://127.0.0.1:3001')
    expect(agentOrigin('http://127.0.0.1:3001', 'production')).toBeNull()
    expect(agentOrigin('https://user:pass@node.example.com', 'production')).toBeNull()
    expect(agentOrigin('ftp://node.example.com', 'development')).toBeNull()
    expect(agentOrigin('not-a-url', 'development')).toBeNull()
  })

  test('heartbeat registers nodes, expires after NODE_TTL, and filters paid-only nodes for free accounts', async () => {
    const { app, kv, clock, config } = await createTestApi()

    const badSecret = await call(app, 'POST', '/v1/internal/nodes/heartbeat', {
      token: 'wrong',
      body: {
        nodeId: 'us-dal-01',
        region: 'us-central',
        country: 'US',
        hostname: '203.0.113.10',
        port: 51820,
        publicKey: `${'A'.repeat(43)}=`,
        agentUrl: 'https://203.0.113.10:3001',
        load: 10,
        activePeers: 2,
        freeTier: true,
      },
    })
    expect(badSecret.status).toBe(401)

    const freeHb = await call(app, 'POST', '/v1/internal/nodes/heartbeat', {
      token: config.nodeSecret,
      body: {
        nodeId: 'us-dal-01',
        region: 'us-central',
        country: 'US',
        hostname: '203.0.113.10',
        port: 51820,
        publicKey: `${'A'.repeat(43)}=`,
        agentUrl: 'https://203.0.113.10:3001',
        load: 15,
        activePeers: 3,
        freeTier: true,
      },
    })
    expect(freeHb.status).toBe(200)

    const paidHb = await call(app, 'POST', '/v1/internal/nodes/heartbeat', {
      token: config.nodeSecret,
      body: {
        nodeId: 'de-fra-01',
        region: 'eu-central',
        country: 'DE',
        hostname: '203.0.113.20',
        port: 51820,
        publicKey: `${'B'.repeat(43)}=`,
        agentUrl: 'https://203.0.113.20:3001',
        load: 5,
        activePeers: 1,
        freeTier: false,
      },
    })
    expect(paidHb.status).toBe(200)
    expect(await listNodes(kv)).toHaveLength(2)

    const signup = await call(app, 'POST', '/v1/accounts', {
      body: { email: 'servers@example.com', password: 'strong-password-123' },
    })
    const { token } = (await signup.json()) as { token: string }

    // Free account sees only freeTier nodes
    const freeList = await call(app, 'GET', '/v1/servers', { token })
    expect(freeList.status).toBe(200)
    const freeBody = (await freeList.json()) as { servers: Array<{ id: string }> }
    expect(freeBody.servers.map((s) => s.id)).toEqual(['us-dal-01'])

    // Upgrade via dev billing -> sees both nodes
    await call(app, 'POST', '/v1/billing/dev', { token, body: { days: 30 } })
    const paidList = await call(app, 'GET', '/v1/servers', { token })
    const paidBody = (await paidList.json()) as { servers: Array<{ id: string }> }
    expect(paidBody.servers.map((s) => s.id).sort()).toEqual(['de-fra-01', 'us-dal-01'])

    // After NODE_TTL expires, listNodes returns empty
    clock.set(clock.now() + (NODE_TTL + 1) * 1000)
    expect(await listNodes(kv)).toHaveLength(0)
  })

  test('heartbeat stores an optional display label and rejects a control character', async () => {
    const { app, kv, config } = await createTestApi()
    const heartbeat = {
      nodeId: 'us-dal-01',
      region: 'us-central',
      country: 'US',
      hostname: '203.0.113.10',
      port: 51820,
      publicKey: `${'A'.repeat(43)}=`,
      agentUrl: 'https://203.0.113.10:3001',
      load: 15,
      activePeers: 3,
      freeTier: true,
    }

    const named = await call(app, 'POST', '/v1/internal/nodes/heartbeat', {
      token: config.nodeSecret,
      body: { ...heartbeat, label: 'No-Log' },
    })
    expect(named.status).toBe(200)
    const stored = await listNodes(kv)
    expect(stored).toHaveLength(1)
    expect(stored[0]?.label).toBe('No-Log')

    const signup = await call(app, 'POST', '/v1/accounts', {
      body: { email: 'label@example.com', password: 'strong-password-123' },
    })
    const { token } = (await signup.json()) as { token: string }
    const listed = await call(app, 'GET', '/v1/servers', { token })
    const listedBody = (await listed.json()) as { servers: Array<{ id: string; label?: string }> }
    expect(listedBody.servers).toEqual([expect.objectContaining({ id: 'us-dal-01', label: 'No-Log' })])

    const unlabeled = await call(app, 'POST', '/v1/internal/nodes/heartbeat', {
      token: config.nodeSecret,
      body: heartbeat,
    })
    expect(unlabeled.status).toBe(200)
    const cleared = await listNodes(kv)
    expect(cleared[0]?.label).toBeUndefined()
    const relisted = await call(app, 'GET', '/v1/servers', { token })
    const relistedBody = (await relisted.json()) as { servers: Array<Record<string, unknown>> }
    expect(relistedBody.servers[0]).not.toHaveProperty('label')

    const rejected = await call(app, 'POST', '/v1/internal/nodes/heartbeat', {
      token: config.nodeSecret,
      body: { ...heartbeat, label: 'No\u0000Log' },
    })
    expect(rejected.status).toBe(400)
  })

  test('heartbeat accepts a display region and lists that node', async () => {
    const { app, config } = await createTestApi()
    const heartbeat = {
      nodeId: 'us-dal-01',
      label: 'No-Log',
      region: 'North America',
      country: 'US',
      hostname: '203.0.113.10',
      port: 51820,
      publicKey: `${'A'.repeat(43)}=`,
      agentUrl: 'https://203.0.113.10:3001',
      load: 15,
      activePeers: 3,
      freeTier: true,
    }

    const accepted = await call(app, 'POST', '/v1/internal/nodes/heartbeat', {
      token: config.nodeSecret,
      body: heartbeat,
    })
    expect(accepted.status).toBe(200)

    const signup = await call(app, 'POST', '/v1/accounts', {
      body: { email: 'region@example.com', password: 'strong-password-123' },
    })
    const { token } = (await signup.json()) as { token: string }
    const listed = await call(app, 'GET', '/v1/servers', { token })
    const listedBody = (await listed.json()) as { servers: Array<{ id: string; region: string }> }
    expect(listedBody.servers).toEqual([
      expect.objectContaining({ id: 'us-dal-01', region: 'North America' }),
    ])

    const rejected = await call(app, 'POST', '/v1/internal/nodes/heartbeat', {
      token: config.nodeSecret,
      body: { ...heartbeat, region: 'North America!' },
    })
    expect(rejected.status).toBe(400)
  })

  test('multi-protocol heartbeats report per-protocol health and keep legacy WG callers safe', async () => {
    const { app, config } = await createTestApi()

    // Node 1: all three protocols enabled and healthy
    const fullNode = await call(app, 'POST', '/v1/internal/nodes/heartbeat', {
      token: config.nodeSecret,
      body: {
        nodeId: 'eu-ie-01',
        label: 'Dublin',
        region: 'Europe',
        country: 'IE',
        hostname: '198.51.100.10',
        port: 51820,
        publicKey: `${'A'.repeat(43)}=`,
        agentUrl: 'https://198.51.100.10:3001',
        load: 12,
        activePeers: 5,
        freeTier: true,
        protocols: {
          wireguard: { enabled: true, healthy: true, port: 51820 },
          vless: {
            enabled: true,
            healthy: true,
            port: 443,
            flow: 'xtls-rprx-vision',
            realityPublicKey: 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG',
            shortIds: ['a1b2c3d4', 'deadbeef'],
            sni: 'www.cloudflare.com',
            fingerprint: 'chrome',
          },
          hysteria2: {
            enabled: true,
            healthy: true,
            port: 443,
            sni: '198.51.100.10',
            obfs: 'none',
            certMode: 'acme',
          },
        },
      },
    })
    expect(fullNode.status).toBe(200)

    // Node 2: WireGuard unhealthy, VLESS + Hysteria 2 healthy
    const wgDownNode = await call(app, 'POST', '/v1/internal/nodes/heartbeat', {
      token: config.nodeSecret,
      body: {
        nodeId: 'eu-de-01',
        region: 'Europe',
        country: 'DE',
        hostname: '198.51.100.20',
        port: 51820,
        publicKey: `${'B'.repeat(43)}=`,
        agentUrl: 'https://198.51.100.20:3001',
        load: 8,
        activePeers: 3,
        freeTier: true,
        protocols: {
          wireguard: { enabled: true, healthy: false, port: 51820 },
          vless: {
            enabled: true,
            healthy: true,
            port: 443,
            flow: 'xtls-rprx-vision',
            realityPublicKey: 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG',
            shortIds: ['1234abcd'],
            sni: 'www.microsoft.com',
          },
          hysteria2: {
            enabled: true,
            healthy: true,
            port: 443,
            sni: '198.51.100.20',
            certMode: 'acme',
          },
        },
      },
    })
    expect(wgDownNode.status).toBe(200)

    // Node 3: all protocols unhealthy -> excluded from every list
    const allDownNode = await call(app, 'POST', '/v1/internal/nodes/heartbeat', {
      token: config.nodeSecret,
      body: {
        nodeId: 'eu-nl-01',
        region: 'Europe',
        country: 'NL',
        hostname: '198.51.100.30',
        port: 51820,
        publicKey: `${'C'.repeat(43)}=`,
        agentUrl: 'https://198.51.100.30:3001',
        load: 1,
        activePeers: 0,
        freeTier: true,
        protocols: {
          wireguard: { enabled: true, healthy: false, port: 51820 },
          vless: {
            enabled: true,
            healthy: false,
            port: 443,
            flow: 'xtls-rprx-vision',
            realityPublicKey: 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG',
            shortIds: ['1234'],
            sni: 'www.cloudflare.com',
          },
        },
      },
    })
    expect(allDownNode.status).toBe(200)

    // Invalid VLESS flow rejected
    const badFlow = await call(app, 'POST', '/v1/internal/nodes/heartbeat', {
      token: config.nodeSecret,
      body: {
        nodeId: 'eu-bad-01',
        region: 'Europe',
        country: 'IE',
        hostname: '198.51.100.40',
        port: 51820,
        publicKey: `${'D'.repeat(43)}=`,
        agentUrl: 'https://198.51.100.40:3001',
        load: 1,
        activePeers: 0,
        freeTier: true,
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
      },
    })
    expect(badFlow.status).toBe(400)

    const signup = await call(app, 'POST', '/v1/accounts', {
      body: { email: 'multi@example.com', password: 'strong-password-123' },
    })
    const { token } = (await signup.json()) as { token: string }

    // Default /v1/servers (legacy WG clients) only includes nodes where WG is healthy,
    // while still carrying the full protocols block for upgraded clients.
    const legacyList = await call(app, 'GET', '/v1/servers', { token })
    expect(legacyList.status).toBe(200)
    const legacyBody = (await legacyList.json()) as {
      servers: Array<{
        id: string
        endpoint: string
        protocols: {
          wireguard?: { healthy: boolean }
          vless?: { flow: string; healthy: boolean }
          hysteria2?: { certMode?: string; healthy: boolean }
        }
      }>
    }
    expect(legacyBody.servers.map((s) => s.id)).toEqual(['eu-ie-01'])
    expect(legacyBody.servers[0]?.endpoint).toBe('198.51.100.10:51820')
    expect(legacyBody.servers[0]?.protocols.vless?.flow).toBe('xtls-rprx-vision')
    expect(legacyBody.servers[0]?.protocols.hysteria2?.certMode).toBe('acme')

    // Multi-protocol clients pass ?includeMultiProtocol=true and see eu-de-01 too (sorted by load)
    const multiList = await call(app, 'GET', '/v1/servers?includeMultiProtocol=true', { token })
    expect(multiList.status).toBe(200)
    const multiBody = (await multiList.json()) as {
      servers: Array<{ id: string; protocols: { wireguard?: { healthy: boolean } } }>
    }
    expect(multiBody.servers.map((s) => s.id)).toEqual(['eu-de-01', 'eu-ie-01'])
    expect(multiBody.servers[0]?.protocols.wireguard?.healthy).toBe(false)
  })
})
