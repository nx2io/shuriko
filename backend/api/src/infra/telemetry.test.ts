import { describe, expect, test } from 'bun:test'
import { gunzipSync } from 'node:zlib'

import { Logger } from '../shared/log'
import { createSignedInAccount, createTestApi } from '../testing'
import { createTelemetry } from './telemetry'

const ENV = { INSTATUS_API_KEY: 'test-key', INSTATUS_SITE_ID: 'site' }

async function withCollector(
  run: (telemetry: NonNullable<ReturnType<typeof createTelemetry>>) => Promise<void> | void,
) {
  const received: { path: string; headers: Headers; text: string }[] = []
  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    async fetch(request) {
      const raw = Buffer.from(await request.arrayBuffer())
      const body = request.headers.get('content-encoding') === 'gzip' ? gunzipSync(raw) : raw
      received.push({
        path: new URL(request.url).pathname,
        headers: request.headers,
        text: body.toString('utf8'),
      })
      return Response.json({})
    },
  })
  try {
    const telemetry = createTelemetry(ENV, { endpoint: `http://127.0.0.1:${server.port}` })
    if (!telemetry) throw new Error('telemetry expected')
    await run(telemetry)
    await telemetry.flush(3_000)
  } finally {
    await server.stop(true)
  }
  const text = (path: string) =>
    received
      .filter((item) => item.path === path)
      .map((item) => item.text)
      .join('\n')
  return { received, all: received.map((item) => item.text).join('\n'), text }
}

describe('createTelemetry', () => {
  test('is off unless both the key and the site id are set', () => {
    expect(createTelemetry({})).toBeUndefined()
    expect(createTelemetry({ INSTATUS_API_KEY: 'k' })).toBeUndefined()
    expect(createTelemetry({ INSTATUS_SITE_ID: 's', INSTATUS_API_KEY: ' ' })).toBeUndefined()
  })

  test('sends no host, process, or user details', async () => {
    const { received, all, text } = await withCollector((telemetry) => {
      telemetry.request('/healthz', 200, 3)
      telemetry.capture(
        Object.assign(new Error('no account for person@example.com at 203.0.113.77'), {
          code: 'ECONNRESET',
          request: { headers: { authorization: 'Bearer secret-value' } },
        }),
      )
      telemetry.log({ msg: 'redis_reconnected', provider: 'redis', outcome: 'recovered' })
    })
    expect(received.map((item) => item.path).sort()).toEqual([
      '/v1/logs',
      '/v1/metrics',
      '/v1/traces',
    ])
    for (const item of received) {
      expect(item.headers.get('authorization')).toBe('Bearer test-key')
      expect(item.headers.get('x-instatus-site-id')).toBe('site')
    }
    for (const secret of ['person@', '203.0.113.77', 'secret-value', 'host.', 'process.pid']) {
      expect(all).not.toContain(secret)
    }
    expect(all).not.toContain('process.command')
    expect(text('/v1/logs')).toContain('no account for [email] at [ip]')
    expect(text('/v1/logs')).toContain('ECONNRESET')
    expect(text('/v1/logs')).toContain('redis_reconnected')
  })

  test('never forwards request, error, or billing log lines', async () => {
    const { text } = await withCollector((telemetry) => {
      const log = new Logger((_line, record) => telemetry.log(record))
      log.info({ msg: 'request', route: '/v1/quota', status: 200 })
      log.info({ msg: 'error', route: '/v1/tokens/sign', status: 500, err: 'x' })
      log.info({ msg: 'billing', provider: 'stripe', operation: 'verify', outcome: 'ok' })
    })
    expect(text('/v1/logs')).toBe('')
  })

  test('traces only server-to-server routes and hides every other route name', async () => {
    const { all, text } = await withCollector(async (telemetry) => {
      const { app } = await createTestApi({ telemetry })
      const { token } = await createSignedInAccount(app, { email: 'person@example.com' })
      const get = (path: string) =>
        app.handle(
          new Request(`http://localhost${path}`, {
            headers: { authorization: `Bearer ${token}`, 'x-forwarded-for': '203.0.113.77' },
          }),
        )
      for (const path of [
        '/healthz?email=person@example.com',
        '/v1/billing/plans',
        '/v1/quota',
        '/v1/servers',
        '/v1/ads/nonce/abcdefghijklmnop',
        '/person@example.com',
      ]) {
        await get(path)
      }
      for (const path of ['/v1/tokens/grant', '/v1/tokens/sign', '/v1/quota/report']) {
        await app.handle(new Request(`http://localhost${path}`, { method: 'POST', body: '{}' }))
      }
    })
    const spans = JSON.parse(text('/v1/traces')).resourceSpans[0].scopeSpans[0].spans
    expect(spans.map((span: { name: string }) => span.name)).toEqual(['/healthz'])
    expect(text('/v1/metrics')).toContain('other')
    for (const secret of ['person@', '203.0.113', 'quota', 'tokens', 'servers', 'nonce', 'accounts']) {
      expect(all).not.toContain(secret)
    }
  })

  test('sends a repeated error once', async () => {
    const { text } = await withCollector((telemetry) => {
      const error = new Error('same')
      telemetry.capture(error)
      telemetry.capture(error)
    })
    expect(text('/v1/logs').split('exception.type')).toHaveLength(2)
  })
})
