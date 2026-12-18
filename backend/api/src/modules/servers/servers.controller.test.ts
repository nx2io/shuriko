// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { call, createSignedInAccount, createTestApi } from '../../testing'
import { listNodes, NODE_TTL } from './servers.service'

describe('servers.controller', () => {
  test('heartbeat registers nodes, expires after NODE_TTL, returns all nodes regardless of tier, and isolates node secrets', async () => {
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

    // Node secret cannot read user endpoints
    expect(
      (await call(app, 'GET', '/v1/billing/status', { token: config.nodeSecret })).status,
    ).toBe(401)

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

    const { token } = await createSignedInAccount(app, { email: 'servers@example.com' })

    const freeList = await call(app, 'GET', '/v1/servers', { token })
    expect(freeList.status).toBe(200)
    const freeBody = (await freeList.json()) as { servers: Array<{ id: string; freeTier: boolean }> }
    // Free accounts now see all nodes; freeTier field distinguishes them in the client UI
    expect(freeBody.servers.map((s) => s.id).sort()).toEqual(['de-fra-01', 'us-dal-01'])
    expect(freeBody.servers.find((s) => s.id === 'de-fra-01')?.freeTier).toBe(false)
    expect(freeBody.servers.find((s) => s.id === 'us-dal-01')?.freeTier).toBe(true)

    await call(app, 'POST', '/v1/billing/dev', { token, body: { days: 30 } })
    const paidList = await call(app, 'GET', '/v1/servers', { token })
    const paidBody = (await paidList.json()) as { servers: Array<{ id: string }> }
    expect(paidBody.servers.map((s) => s.id).sort()).toEqual(['de-fra-01', 'us-dal-01'])

    clock.set(clock.now() + (NODE_TTL + 1) * 1000)
    expect(await listNodes(kv)).toHaveLength(0)
  })

  test('heartbeat stores and clears optional display label and display region', async () => {
    const { app, kv, config } = await createTestApi()
    const heartbeat = {
      nodeId: 'us-dal-01',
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

    expect(
      (
        await call(app, 'POST', '/v1/internal/nodes/heartbeat', {
          token: config.nodeSecret,
          body: { ...heartbeat, label: 'No-Log' },
        })
      ).status,
    ).toBe(200)
    expect((await listNodes(kv))[0]?.label).toBe('No-Log')

    const { token } = await createSignedInAccount(app, { email: 'label@example.com' })
    const listed = await call(app, 'GET', '/v1/servers', { token })
    expect(((await listed.json()) as { servers: unknown[] }).servers).toEqual([
      expect.objectContaining({ id: 'us-dal-01', label: 'No-Log', region: 'North America' }),
    ])

    // Subsequent heartbeat without label clears it
    await call(app, 'POST', '/v1/internal/nodes/heartbeat', {
      token: config.nodeSecret,
      body: heartbeat,
    })
    const relisted = (await (await call(app, 'GET', '/v1/servers', { token })).json()) as {
      servers: Array<Record<string, unknown>>
    }
    expect(relisted.servers[0]).not.toHaveProperty('label')

    expect(
      (
        await call(app, 'POST', '/v1/internal/nodes/heartbeat', {
          token: config.nodeSecret,
          body: { ...heartbeat, label: 'No\u0000Log' },
        })
      ).status,
    ).toBe(400)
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

    const { token } = await createSignedInAccount(app, { email: 'multi@example.com' })

    const legacyList = await call(app, 'GET', '/v1/servers', { token })
    expect(legacyList.status).toBe(200)
    const legacyBody = (await legacyList.json()) as {
      servers: Array<{
        id: string
        endpoint: string
        protocols: {
          vless?: { flow: string; healthy: boolean }
          hysteria2?: { certMode?: string; healthy: boolean }
        }
      }>
    }
    expect(legacyBody.servers.map((s) => s.id)).toEqual(['eu-ie-01'])
    expect(legacyBody.servers[0]?.endpoint).toBe('198.51.100.10:51820')
    expect(legacyBody.servers[0]?.protocols.vless?.flow).toBe('xtls-rprx-vision')
    expect(legacyBody.servers[0]?.protocols.hysteria2?.certMode).toBe('acme')

    const multiList = await call(app, 'GET', '/v1/servers?includeMultiProtocol=true', { token })
    expect(multiList.status).toBe(200)
    const multiBody = (await multiList.json()) as {
      servers: Array<{ id: string; protocols: { wireguard?: { healthy: boolean } } }>
    }
    expect(multiBody.servers.map((s) => s.id)).toEqual(['eu-de-01', 'eu-ie-01'])
    expect(multiBody.servers[0]?.protocols.wireguard?.healthy).toBe(false)
  })
})
