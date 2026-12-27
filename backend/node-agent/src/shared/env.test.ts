import { describe, expect, test } from 'bun:test'
import { resolve } from 'node:path'

import {
  assertNodeEnv,
  calculateLoadPercent,
  DEFAULT_FREE_PEER_MAX_BYTES,
  DEFAULT_FREE_SESSION_MAX_TTL_MS,
  DEFAULT_MAX_PEERS,
  DEFAULT_PAID_SESSION_MAX_TTL_MS,
  DEFAULT_PEER_IDLE_MS,
  loadNodeEnv,
  readNodeLabel,
} from './env'

const SAMPLE_PEM =
  '-----BEGIN PUBLIC KEY-----\nMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA\n-----END PUBLIC KEY-----'

describe('node-agent env', () => {
  test('refuses data-store and signing-key credentials (case-insensitive) and does not reference them outside env.ts', async () => {
    expect(() => assertNodeEnv({ REDIS_URL: 'redis://localhost' })).toThrow('refuses')
    expect(() => assertNodeEnv({ FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' })).toThrow('refuses')
    expect(() => assertNodeEnv({ firebase_project_id: 'demo' })).toThrow('refuses')
    expect(() => assertNodeEnv({ TOKEN_SIGNING_KEY_PEM: 'secret' })).toThrow('refuses')
    expect(() => assertNodeEnv({ GOOGLE_SERVICE_ACCOUNT: '{}' })).toThrow('refuses')
    expect(() => assertNodeEnv({ INSTATUS_API_KEY: 'secret' })).toThrow('refuses')
    expect(() => assertNodeEnv({ INSTATUS_DSN: 'public' })).not.toThrow()
    expect(() => assertNodeEnv({ GOOGLE_APPLICATION_CREDENTIALS: '/tmp/creds.json' })).toThrow(
      'refuses',
    )

    const srcRoot = resolve(import.meta.dir, '..')
    const glob = new Bun.Glob('**/*')
    for await (const file of glob.scan({ cwd: srcRoot })) {
      if (file.endsWith('env.ts') || file.endsWith('.test.ts') || file.endsWith('.ts') === false) {
        continue
      }
      const text = await Bun.file(resolve(srcRoot, file)).text()
      expect(text.toLowerCase()).not.toContain('firestore')
      expect(text).not.toContain('ioredis')
      expect(text).not.toContain('REDIS_URL')
    }
  })

  test('validates NODE_LABEL length and control characters', () => {
    expect(readNodeLabel(undefined)).toBe('')
    expect(readNodeLabel('   ')).toBe('')
    expect(readNodeLabel('  No-Log  ')).toBe('No-Log')
    expect(readNodeLabel('a'.repeat(48))).toBe('a'.repeat(48))
    expect(() => readNodeLabel('a'.repeat(49))).toThrow('NODE_LABEL')
    expect(() => readNodeLabel('bad\nlabel')).toThrow('NODE_LABEL')
    expect(() => readNodeLabel('bad\tlabel')).toThrow('NODE_LABEL')
    expect(() => readNodeLabel('bad\x7flabel')).toThrow('NODE_LABEL')
  })

  test('computes load percentage safely across edge cases', () => {
    expect(calculateLoadPercent(0, 500)).toBe(0)
    expect(calculateLoadPercent(-5, 500)).toBe(0)
    expect(calculateLoadPercent(Number.NaN, 500)).toBe(0)
    expect(calculateLoadPercent(125, 500)).toBe(25)
    expect(calculateLoadPercent(250, 500)).toBe(50)
    expect(calculateLoadPercent(500, 500)).toBe(100)
    expect(calculateLoadPercent(600, 500)).toBe(100)
    expect(calculateLoadPercent(250, 0)).toBe(50)
    expect(calculateLoadPercent(250, Number.NaN)).toBe(50)
  })

  test('requires TOKEN_PUBLIC_KEY_PEM and applies defaults', () => {
    expect(() => loadNodeEnv({})).toThrow('TOKEN_PUBLIC_KEY_PEM is required')
    expect(() => loadNodeEnv({ TOKEN_PUBLIC_KEY_PEM: 'not-a-pem' })).toThrow(
      'TOKEN_PUBLIC_KEY_PEM is required',
    )

    const env = loadNodeEnv({
      TOKEN_PUBLIC_KEY_PEM: SAMPLE_PEM.replace(/\n/g, '\\n'),
    })
    expect(env.publicKeyPem).toContain('\n')
    expect(env.nodeId).toBe('local-1')
    expect(env.nodeLabel).toBe('')
    expect(env.region).toBe('local')
    expect(env.country).toBe('ZZ')
    expect(env.host).toBe('0.0.0.0')
    expect(env.hostname).toBe('127.0.0.1')
    expect(env.port).toBe(51820)
    expect(env.agentUrl).toBe('http://127.0.0.1:3001')
    expect(env.freeTier).toBe(true)
    expect(env.idleMs).toBe(DEFAULT_PEER_IDLE_MS)
    expect(env.freeSessionMaxTtlMs).toBe(DEFAULT_FREE_SESSION_MAX_TTL_MS)
    expect(env.paidSessionMaxTtlMs).toBe(DEFAULT_PAID_SESSION_MAX_TTL_MS)
    expect(env.legacyV1SunsetAtMs).toBeNull()
    expect(env.wgDriver).toBe('memory')
    expect(env.wgInterface).toBe('wg0')
    expect(env.dns).toBe('10.8.0.1')
    expect(env.freePeerMaxBytes).toBe(DEFAULT_FREE_PEER_MAX_BYTES)
    expect(env.maxPeers).toBe(DEFAULT_MAX_PEERS)
    expect(env.vless.enabled).toBe(false)
    expect(env.vless.port).toBe(443)
    expect(env.vless.grpcEndpoint).toBe('127.0.0.1:10085')
    expect(env.vless.shortIds).toEqual(['a1b2c3d4'])
    expect(env.vless.fingerprint).toBe('chrome')
    expect(env.hysteria2.enabled).toBe(false)
    expect(env.hysteria2.authBindHost).toBe('127.0.0.1')
    expect(env.hysteria2.authPort).toBe(3003)
    expect(env.hysteria2.obfs).toBe('none')
    expect(env.hysteria2.certMode).toBe('acme')
  })

  test('parses bounds, timestamps, metricsToken fallback, and multi-protocol config', () => {
    const env = loadNodeEnv({
      TOKEN_PUBLIC_KEY_PEM: SAMPLE_PEM,
      NODE_LABEL: '  No-Log  ',
      NODE_FREE_TIER: 'false',
      NODE_HOSTNAME: '203.0.113.10',
      NODE_SECRET: '  node-secret-value  ',
      MAX_PEERS: '250',
      FREE_PEER_MAX_BYTES: '1048576',
      PEER_IDLE_MS: '60000.9',
      FREE_SESSION_MAX_TTL_MS: '-10',
      PAID_SESSION_MAX_TTL_MS: '3600000',
      LEGACY_V1_SUNSET_AT: '1792108800',
      WG_DRIVER: 'cli',
      VLESS_ENABLED: '1',
      VLESS_PORT: '8443',
      VLESS_REALITY_PUBLIC_KEY: '  pub-reality  ',
      VLESS_REALITY_SHORT_IDS: 'abcd, invalid-id, 1234567890abcdef, toolong1234567890',
      VLESS_REALITY_SNI: 'example.com',
      VLESS_REALITY_FINGERPRINT: 'Firefox',
      HYSTERIA2_ENABLED: 'true',
      HYSTERIA2_PORT: '4443',
      HYSTERIA2_AUTH_PORT: '3099',
      HYSTERIA2_STATS_URL: 'http://127.0.0.1:9998',
      HYSTERIA2_STATS_SECRET: '  hy2-secret  ',
      HYSTERIA2_OBFS: 'salamander',
      HYSTERIA2_CERT_MODE: 'self-signed',
      HYSTERIA2_CERT_PIN_SHA256: '  AA:BB  ',
    })

    expect(env.nodeLabel).toBe('No-Log')
    expect(env.freeTier).toBe(false)
    expect(env.metricsToken).toBe('node-secret-value')
    expect(env.maxPeers).toBe(250)
    expect(env.freePeerMaxBytes).toBe(1048576)
    expect(env.idleMs).toBe(60_000)
    expect(env.freeSessionMaxTtlMs).toBe(DEFAULT_FREE_SESSION_MAX_TTL_MS)
    expect(env.paidSessionMaxTtlMs).toBe(3_600_000)
    expect(env.legacyV1SunsetAtMs).toBe(1792108800 * 1000)
    expect(env.wgDriver).toBe('cli')
    expect(env.vless).toEqual({
      enabled: true,
      port: 8443,
      grpcEndpoint: '127.0.0.1:10085',
      inboundTag: 'vless-reality-in',
      realityPublicKey: 'pub-reality',
      shortIds: ['abcd', '1234567890abcdef'],
      sni: 'example.com',
      fingerprint: 'firefox',
    })
    expect(env.hysteria2).toEqual({
      enabled: true,
      port: 4443,
      authBindHost: '127.0.0.1',
      authPort: 3099,
      statsUrl: 'http://127.0.0.1:9998',
      statsSecret: 'hy2-secret',
      sni: '203.0.113.10',
      obfs: 'salamander',
      certMode: 'self-signed',
      certPinSha256: 'AA:BB',
    })

    // Boundary & invalid fallbacks
    expect(loadNodeEnv({ TOKEN_PUBLIC_KEY_PEM: SAMPLE_PEM, MAX_PEERS: '0' }).maxPeers).toBe(
      DEFAULT_MAX_PEERS,
    )
    expect(loadNodeEnv({ TOKEN_PUBLIC_KEY_PEM: SAMPLE_PEM, MAX_PEERS: '65001' }).maxPeers).toBe(
      DEFAULT_MAX_PEERS,
    )
    expect(
      loadNodeEnv({
        TOKEN_PUBLIC_KEY_PEM: SAMPLE_PEM,
        METRICS_TOKEN: 'explicit-metrics',
        NODE_SECRET: 'node-secret',
      }).metricsToken,
    ).toBe('explicit-metrics')
    expect(
      loadNodeEnv({
        TOKEN_PUBLIC_KEY_PEM: SAMPLE_PEM,
        LEGACY_V1_SUNSET_AT: '2026-11-01T00:00:00Z',
      }).legacyV1SunsetAtMs,
    ).toBe(Date.parse('2026-11-01T00:00:00Z'))
    expect(
      loadNodeEnv({
        TOKEN_PUBLIC_KEY_PEM: SAMPLE_PEM,
        LEGACY_V1_SUNSET_AT: 'not-a-date',
      }).legacyV1SunsetAtMs,
    ).toBeNull()
  })
})
