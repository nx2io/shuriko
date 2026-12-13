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
        publicKey: 'A'.repeat(43) + '=',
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
        publicKey: 'A'.repeat(43) + '=',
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
        publicKey: 'B'.repeat(43) + '=',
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
      publicKey: 'A'.repeat(43) + '=',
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
      publicKey: 'A'.repeat(43) + '=',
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
})
