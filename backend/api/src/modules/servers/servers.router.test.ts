// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { call, createTestApi } from '../../testing'

describe('servers.router', () => {
  test('wires /v1/servers and /v1/internal/nodes/heartbeat auth and validation', async () => {
    const prod = await createTestApi({ appEnv: 'production' })

    expect((await call(prod.app, 'GET', '/v1/servers')).status).toBe(401)
    expect((await call(prod.app, 'POST', '/v1/internal/nodes/heartbeat', { body: {} })).status).toBe(
      401,
    )
    expect(
      (
        await call(prod.app, 'POST', '/v1/internal/nodes/heartbeat', {
          token: prod.config.nodeSecret,
          body: {
            nodeId: 'us-dal-01',
            region: 'us-central',
            country: 'US',
            hostname: '203.0.113.10',
            port: 51820,
            publicKey: `${'A'.repeat(43)}=`,
            agentUrl: 'http://203.0.113.10:3001',
            load: 10,
            activePeers: 0,
            freeTier: true,
          },
        })
      ).status,
    ).toBe(400)
  })
})
