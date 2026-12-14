import { describe, expect, test } from 'bun:test'

import { HysteriaHttpDriver, MemoryHysteriaDriver } from './hysteria'

describe('Hysteria drivers', () => {
  test('MemoryHysteriaDriver tracks traffic, kicks users, and reports health', async () => {
    const driver = new MemoryHysteriaDriver()
    expect(await driver.isHealthy()).toBe(true)

    driver.setTraffic('s_1', 500, 1500)
    const stats = await driver.queryTraffic()
    expect(stats.get('s_1')).toEqual({ rx: 500, tx: 1500 })

    // Returned copy is isolated from internal map
    stats.set('s_2', { rx: 1, tx: 1 })
    expect(driver.traffic.has('s_2')).toBe(false)

    await driver.kickUsers(['s_1'])
    expect(driver.kicked).toEqual(['s_1'])
    expect(driver.traffic.size).toBe(0)

    driver.healthy = false
    expect(await driver.isHealthy()).toBe(false)
    await expect(driver.queryTraffic()).rejects.toThrow('hysteria_unavailable')
  })

  test('HysteriaHttpDriver enforces loopback http:// URLs', () => {
    expect(() =>
      new HysteriaHttpDriver({ statsUrl: 'http://198.51.100.10:9999', secret: 'x' }),
    ).toThrow('loopback')
    expect(() =>
      new HysteriaHttpDriver({ statsUrl: 'https://127.0.0.1:9999', secret: 'x' }),
    ).toThrow('loopback http://')
    expect(
      () => new HysteriaHttpDriver({ statsUrl: 'http://localhost:9999', secret: '' }),
    ).not.toThrow()
    expect(() => new HysteriaHttpDriver({ statsUrl: 'http://[::1]:9999', secret: '' })).not.toThrow()
  })

  test('HysteriaHttpDriver round-trips /online, /traffic, and /kick against a local HTTP server', async () => {
    const kickedIds: string[] = []
    let kickCalls = 0
    const statsSrv = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      async fetch(req) {
        if (req.headers.get('authorization') !== 'hy2-secret') {
          return new Response('unauthorized', { status: 401 })
        }
        const path = new URL(req.url).pathname
        if (path === '/online') return Response.json({})
        if (path === '/traffic') {
          return Response.json({
            s_live: { rx: 1024, tx: 2048 },
            s_bad: { rx: -5, tx: 'not-a-number' },
          })
        }
        if (path === '/kick') {
          kickCalls += 1
          const ids = (await req.json()) as string[]
          kickedIds.push(...ids)
          return Response.json({ ok: true })
        }
        return new Response('not found', { status: 404 })
      },
    })

    try {
      const hy2Http = new HysteriaHttpDriver({
        statsUrl: `http://127.0.0.1:${statsSrv.port}`,
        secret: 'hy2-secret',
      })
      expect(await hy2Http.isHealthy()).toBe(true)

      const traffic = await hy2Http.queryTraffic()
      expect(traffic.get('s_live')).toEqual({ rx: 1024, tx: 2048 })
      expect(traffic.get('s_bad')).toEqual({ rx: 0, tx: 0 })

      await hy2Http.kickUsers([])
      expect(kickCalls).toBe(0)

      await hy2Http.kickUsers(['s_live'])
      expect(kickCalls).toBe(1)
      expect(kickedIds).toEqual(['s_live'])

      // Wrong secret fails closed
      const badSecret = new HysteriaHttpDriver({
        statsUrl: `http://127.0.0.1:${statsSrv.port}`,
        secret: 'wrong-secret',
      })
      expect(await badSecret.isHealthy()).toBe(false)
      await expect(badSecret.queryTraffic()).rejects.toThrow('hysteria traffic stats failed (401)')
      await expect(badSecret.kickUsers(['s_live'])).rejects.toThrow('hysteria kick failed (401)')
    } finally {
      statsSrv.stop(true)
    }
  })

  test('HysteriaHttpDriver returns unhealthy on connection errors or timeouts', async () => {
    const slowSrv = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      async fetch() {
        await Bun.sleep(150)
        return Response.json({})
      },
    })
    try {
      const driver = new HysteriaHttpDriver({
        statsUrl: `http://127.0.0.1:${slowSrv.port}`,
        secret: '',
        timeoutMs: 25,
      })
      expect(await driver.isHealthy()).toBe(false)
      await expect(driver.queryTraffic()).rejects.toThrow()
    } finally {
      slowSrv.stop(true)
    }
  })
})
