// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { call, createSignedInAccount, createTestApi, mintUnlinkableToken } from './testing'

describe('app', () => {
  test('swagger serves interactive UI and complete OpenAPI spec for all routes in development', async () => {
    const { app } = await createTestApi({ appEnv: 'development' })
    const staticSpec = (await Bun.file(new URL('../openapi.json', import.meta.url)).json()) as {
      paths: Record<string, Record<string, unknown>>
    }

    const uiRes = await call(app, 'GET', '/swagger')
    expect(uiRes.status).toBe(200)
    expect(uiRes.headers.get('content-type')).toContain('text/html')

    const specRes = await call(app, 'GET', '/swagger/json')
    expect(specRes.status).toBe(200)
    const liveSpec = (await specRes.json()) as {
      openapi: string
      info: { title: string; version: string }
      paths: Record<
        string,
        Record<
          string,
          {
            tags?: string[]
            parameters?: { name: string; in: string }[]
            requestBody?: unknown
            responses?: Record<string, unknown>
          }
        >
      >
      components?: { securitySchemes?: Record<string, unknown> }
    }

    expect(liveSpec.openapi).toStartWith('3.0.')
    expect(liveSpec.info.title).toBe('VPN control plane')
    expect(Object.keys(liveSpec.components?.securitySchemes ?? {})).toEqual(
      expect.arrayContaining(['bearerAuth', 'appCheck', 'nodeSecret', 'googleOidc']),
    )

    for (const [path, methods] of Object.entries(staticSpec.paths)) {
      expect(liveSpec.paths[path]).toBeDefined()
      for (const method of Object.keys(methods)) {
        const operation = liveSpec.paths[path]?.[method]
        expect(operation).toBeDefined()
        expect(operation?.tags?.length).toBeGreaterThan(0)
        expect(Object.keys(operation?.responses ?? {}).length).toBeGreaterThan(0)
      }
    }
  })

  test('swagger is disabled (404) in production mode', async () => {
    const { app } = await createTestApi({ appEnv: 'production' })
    expect((await call(app, 'GET', '/swagger')).status).toBe(404)
    expect((await call(app, 'GET', '/swagger/json')).status).toBe(404)
  })

  test('openapi paths match the routes the routers implement', async () => {
    const spec = (await Bun.file(new URL('../openapi.json', import.meta.url)).json()) as {
      paths: Record<string, unknown>
    }
    const glob = new Bun.Glob('modules/**/*.router.ts')
    let source = ''
    for await (const file of glob.scan({ cwd: import.meta.dir })) {
      source += await Bun.file(`${import.meta.dir}/${file}`).text()
    }
    const paths = Object.keys(spec.paths)
    expect(paths.length).toBeGreaterThan(10)
    for (const path of paths) {
      expect(source).toContain(path.replace('/v1/ads/nonce/{id}', '/v1/ads/nonce/:id'))
    }
  })

  test('maps PARSE/VALIDATION to 400, NOT_FOUND to 404, and unexpected errors to 500', async () => {
    const { app, accounts } = await createTestApi()

    const malformedJson = await app.handle(
      new Request('http://vpn.local/v1/accounts', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{invalid-json',
      }),
    )
    expect(malformedJson.status).toBe(400)
    expect(await malformedJson.json()).toEqual({ error: 'invalid_request' })

    const notFound = await call(app, 'GET', '/v1/does-not-exist')
    expect(notFound.status).toBe(404)
    expect(await notFound.json()).toEqual({ error: 'not_found' })

    const originalFindByEmail = accounts.findByEmail.bind(accounts)
    accounts.findByEmail = async () => {
      throw new Error('boom')
    }
    try {
      const internalErr = await call(app, 'POST', '/v1/sessions', {
        body: { email: 'user@example.com', password: 'strong-password-123' },
      })
      expect(internalErr.status).toBe(500)
      expect(await internalErr.json()).toEqual({ error: 'internal' })
    } finally {
      accounts.findByEmail = originalFindByEmail
    }
  })

  test('suppresses stdout logs on /v1/tokens/sign and /v1/internal/tokens/redeem while recording metrics', async () => {
    const api = await createTestApi()
    const { token } = await createSignedInAccount(api.app)

    const logCountBeforeSign = api.log.records.length
    const minted = await mintUnlinkableToken(api, token)
    expect(api.log.text()).not.toContain('/v1/tokens/sign')
    expect(api.log.records.length).toBe(logCountBeforeSign + 1) // only /v1/tokens/grant logged

    const logCountBeforeRedeem = api.log.records.length
    const redeemRes = await call(api.app, 'POST', '/v1/internal/tokens/redeem', {
      token: api.config.nodeSecret,
      body: {
        tokenHash: minted.tokenHash,
        exp: Math.floor(api.clock.now() / 1000) + 3600,
        tokenVersion: 2,
      },
    })
    expect(redeemRes.status).toBe(200)
    expect(api.log.records.length).toBe(logCountBeforeRedeem)
    expect(api.log.text()).not.toContain('/v1/internal/tokens/redeem')
    expect(api.metrics.text()).toContain('http_requests_total{route="/v1/tokens/sign",status="2xx"} 1')
    expect(api.metrics.text()).toContain(
      'http_requests_total{route="/v1/internal/tokens/redeem",status="2xx"} 1',
    )
  })
})
