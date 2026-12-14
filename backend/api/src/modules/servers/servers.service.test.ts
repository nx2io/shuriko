// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { MemoryKv } from '../../infra/store'
import { makeTestNodeRecord, manualClock } from '../../testing'
import { agentOrigin, listNodes, NODE_TTL } from './servers.service'

describe('servers.service', () => {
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

  test('listNodes reads active node:* records and respects NODE_TTL', async () => {
    const clock = manualClock(Date.parse('2026-10-16T00:00:00Z'))
    const kv = new MemoryKv(clock)
    const node = makeTestNodeRecord({ id: 'us-dal-01' })
    await kv.set(`node:${node.id}`, JSON.stringify(node), NODE_TTL)

    expect(await listNodes(kv)).toEqual([node])
    clock.set(clock.now() + (NODE_TTL + 1) * 1000)
    expect(await listNodes(kv)).toEqual([])
  })
})
