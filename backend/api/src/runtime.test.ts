// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  exportPrivateKeyPem,
  publicModulusFingerprint,
  TEST_SIGNING_KEY_MODULUS_SHA256,
} from '@vpn/token'
import { loadTestSigningKey } from '@vpn/token/test-key'

import { assertProductionSigningKey, buildApi } from './runtime'
import { call } from './testing'

describe('runtime', () => {
  test('production runtime refuses to boot with the committed test signing key modulus', async () => {
    const testPair = await loadTestSigningKey()

    expect(await publicModulusFingerprint(testPair.privateKey)).toBe(
      TEST_SIGNING_KEY_MODULUS_SHA256,
    )
    expect(await publicModulusFingerprint(testPair.publicKey)).toBe(TEST_SIGNING_KEY_MODULUS_SHA256)

    await expect(assertProductionSigningKey('production', testPair.privateKey)).rejects.toThrow(
      'committed test signing key',
    )

    // Development mode is still permitted to use the test key.
    await expect(
      assertProductionSigningKey('development', testPair.privateKey),
    ).resolves.toBeUndefined()

    // A distinct RSA key modulus is accepted in production.
    const freshPair = await crypto.subtle.generateKey(
      {
        name: 'RSA-PSS',
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: 'SHA-384',
      },
      true,
      ['sign', 'verify'],
    )
    await expect(
      assertProductionSigningKey('production', freshPair.privateKey),
    ).resolves.toBeUndefined()
  })

  test('buildApi wires development dependencies and rejects incomplete Firebase config', async () => {
    const { privateKey } = await loadTestSigningKey()
    const signingPem = await exportPrivateKeyPem(privateKey)

    await expect(
      buildApi({
        APP_ENV: 'development',
        TOKEN_SIGNING_KEY_PEM: signingPem,
        FIREBASE_API_KEY: 'only-web-api-key',
      }),
    ).rejects.toThrow('FIREBASE_API_KEY requires GOOGLE_SERVICE_ACCOUNT and FIREBASE_PROJECT_ID')

    const prevCwd = process.cwd()
    const workDir = mkdtempSync(join(tmpdir(), 'shuriko-runtime-'))
    process.chdir(workDir)
    try {
      const built = await buildApi({
        APP_ENV: 'development',
        TOKEN_SIGNING_KEY_PEM: signingPem,
        ARGON2_MEMORY_KIB: '8',
        ARGON2_TIME: '1',
      })
      expect(built.config.appEnv).toBe('development')
      expect(built.publicKeyPem).toContain('BEGIN PUBLIC KEY')
      expect(await Bun.file(join(workDir, '.data/dev-public-key.pem')).exists()).toBe(true)

      const health = await call(built.app, 'GET', '/healthz')
      expect(health.status).toBe(200)
      expect(await health.json()).toEqual({ ok: true })
    } finally {
      process.chdir(prevCwd)
      rmSync(workDir, { recursive: true, force: true })
    }
  })

  test('root package.json and api.Dockerfile define start entrypoints for Railpack and Docker', async () => {
    const rootPkg = (await Bun.file(new URL('../../../package.json', import.meta.url)).json()) as {
      scripts?: Record<string, string>
    }
    expect(rootPkg.scripts?.start).toBe('bun run backend/api/src/index.ts')

    const apiPkg = (await Bun.file(new URL('../package.json', import.meta.url)).json()) as {
      main?: string
      scripts?: Record<string, string>
    }
    expect(apiPkg.main).toBe('src/index.ts')
    expect(apiPkg.scripts?.start).toBe('bun run src/index.ts')

    const dockerfile = await Bun.file(
      new URL('../../../infra/docker/dockerfiles/api.Dockerfile', import.meta.url),
    ).text()
    expect(dockerfile).toContain('COPY backend/node-agent/package.json')
    expect(dockerfile).toContain('COPY web/landing/package.json')
    expect(dockerfile).not.toContain('web/strategy')
    expect(dockerfile).toContain('CMD ["bun", "run", "src/index.ts"]')
  })
})
