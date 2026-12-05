import { describe, expect, test } from 'bun:test'

import { call, createTestApi } from '../backend/api/src/testing'
import { createNode } from '../backend/node-agent/src/app'
import { generateWireGuardKeyPair, MemoryDriver } from '../backend/node-agent/src/infra/wireguard'
import { Logger } from '../backend/node-agent/src/shared/log'
import { finalizeToken, prepareAndBlind } from '../packages/token/src/index'

describe('login to connect', () => {
  test('keeps account data and the connection token apart', async () => {
    const api = await createTestApi()
    const driver = new MemoryDriver()
    const nodeLog = new Logger()
    const wireguard = await generateWireGuardKeyPair()
    const node = createNode({
      publicKey: api.publicKey,
      driver,
      clock: api.clock,
      serverPublicKey: wireguard.publicKey,
      endpoint: '198.51.100.10:51820',
      idleMs: 180_000,
      log: nodeLog,
    })

    const created = await call(api.app, 'POST', '/v1/accounts', {
      body: { email: 'flow@example.com', password: 'correct-horse' },
      headers: { 'x-forwarded-for': '203.0.113.44' },
    })
    const { token } = (await created.json()) as { token: string }
    await call(api.app, 'POST', '/v1/billing/dev', {
      token,
      body: { days: 30 },
    })
    const grantResponse = await call(api.app, 'POST', '/v1/tokens/grant', {
      token,
      body: {},
    })
    expect(grantResponse.status).toBe(200)
    const grant = (await grantResponse.json()) as {
      grantId: string
      info: string
    }
    const info = new Uint8Array(Buffer.from(grant.info, 'base64'))
    const blinded = await prepareAndBlind(
      api.publicKey,
      crypto.getRandomValues(new Uint8Array(32)),
      info,
    )
    const signed = await call(api.app, 'POST', '/v1/tokens/sign', {
      token,
      body: {
        grantId: grant.grantId,
        blindedMsg: Buffer.from(blinded.blindedMsg).toString('base64'),
      },
    })
    expect(signed.status).toBe(200)
    const { blindSig } = (await signed.json()) as { blindSig: string }
    const signature = await finalizeToken(
      api.publicKey,
      new Uint8Array(Buffer.from(blindSig, 'base64')),
      blinded.inv,
    )
    const message = Buffer.from(blinded.prepared).toString('base64')
    const opened = await node.app.handle(
      new Request('http://node.local/v1/session', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          message,
          signature: Buffer.from(signature).toString('base64'),
          info: grant.info,
          wgPublicKey: wireguard.publicKey,
        }),
      }),
    )
    expect(opened.status).toBe(200)
    expect(driver.installed.has(wireguard.publicKey)).toBe(true)

    const logs = `${api.log.text()}\n${nodeLog.text()}`
    expect(logs).not.toContain('@')
    expect(logs).not.toContain('203.0.113.44')
    expect(logs).not.toContain(message)
    expect(logs).not.toContain(blindSig)
    expect(logs).not.toContain(wireguard.publicKey)
    expect(api.log.text()).not.toContain('/v1/tokens/sign')
    expect(nodeLog.text()).not.toContain('/v1/session')

    const stored = [...(await api.kv.values()), ...(await api.accounts.values())].join('\n')
    expect(stored).not.toContain(message)
    expect(stored).not.toContain(blindSig)
    expect(stored).toContain('flow@example.com')

    const exp = JSON.parse(new TextDecoder().decode(info)).exp as number
    api.clock.set(exp * 1000 + 1000)
    await node.sweep()
    expect(driver.installed.size).toBe(0)
  }, 20_000)
})
