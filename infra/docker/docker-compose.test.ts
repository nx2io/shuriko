import { describe, expect, test } from 'bun:test'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

import {
  infraPath,
  parseDotEnv,
  readInfraFile,
  readInfraYaml,
  withTempDir,
} from '../test-helpers'

type ComposeDoc = {
  include?: string[]
  services?: Record<
    string,
    {
      image?: string
      build?: { context?: string; dockerfile?: string }
      command?: string | string[]
      environment?: Record<string, string>
      ports?: string[]
      volumes?: string[]
      network_mode?: string
      cap_add?: string[]
      devices?: string[]
      profiles?: string[]
      restart?: string
      depends_on?: string[]
    }
  >
  volumes?: Record<string, unknown>
}

describe('docker-compose configurations & .env.example', () => {
  test('docker-compose.yml (dev) binds all exposed ports to 127.0.0.1 and configures dev-only memory WG', () => {
    const dev = readInfraYaml<ComposeDoc>('docker/docker-compose.yml')
    expect(dev.include).toContain('docker-compose.api.yml')

    const services = dev.services ?? {}
    expect(Object.keys(services)).toEqual(
      expect.arrayContaining(['node', 'unbound', 'caddy', 'prometheus', 'grafana', 'loki', 'alloy', 'node-wg']),
    )

    expect(services.node?.environment?.WG_DRIVER).toBe('memory')
    expect(services.node?.environment?.NODE_FREE_TIER).toBe('true')
    expect(services['node-wg']?.profiles).toContain('wg')
    expect(services['node-wg']?.cap_add).toContain('NET_ADMIN')
    expect(services['node-wg']?.devices).toContain('/dev/net/tun:/dev/net/tun')

    for (const [name, svc] of Object.entries(services)) {
      for (const port of svc.ports ?? []) {
        expect(port.startsWith('127.0.0.1:'), `${name} port ${port} must bind loopback`).toBe(true)
      }
    }

    const alloyCmd = Array.isArray(services.alloy?.command) ? services.alloy.command : []
    expect(alloyCmd).toContain('--disable-reporting=true')
    expect(services.unbound?.volumes).toContain('./unbound/unbound.compose.conf:/etc/unbound/unbound.conf:ro')
  })

  test('docker-compose.api.yml disables Redis persistence and isolates devkeys volume', () => {
    const api = readInfraYaml<ComposeDoc>('docker/docker-compose.api.yml')
    const services = api.services ?? {}

    expect(services.redis?.command).toEqual(['redis-server', '--save', '', '--appendonly', 'no'])
    expect(services.redis?.ports).toBeUndefined()

    expect(services.api?.environment?.APP_ENV).toBe('development')
    expect(services.api?.ports).toEqual(['127.0.0.1:3000:3000'])
    expect(services.api?.volumes).toContain('devkeys:/app/backend/api/.data')
  })

  test('docker-compose.prod.yml omits Loki/Alloy/Grafana, locks Redis, and restricts API/node to loopback', () => {
    const prod = readInfraYaml<ComposeDoc>('docker/docker-compose.prod.yml')
    const services = prod.services ?? {}

    expect(Object.keys(services).sort()).toEqual(['api', 'caddy', 'node', 'redis'])
    expect(services.loki).toBeUndefined()
    expect(services.alloy).toBeUndefined()
    expect(services.grafana).toBeUndefined()

    const redisCmd = Array.isArray(services.redis?.command) ? services.redis.command : []
    expect(redisCmd).toEqual([
      'redis-server',
      '--save',
      '',
      '--appendonly',
      'no',
      '--requirepass',
      '${REDIS_PASSWORD:?REDIS_PASSWORD must be set}',
    ])
    expect(services.redis?.ports).toBeUndefined()

    expect(services.api?.environment?.APP_ENV).toBe('production')
    expect(services.api?.environment?.APP_CHECK_ENFORCE).toBe('${APP_CHECK_ENFORCE:-true}')
    expect(services.api?.ports).toEqual(['127.0.0.1:3000:3000'])

    expect(services.node?.network_mode).toBe('host')
    expect(services.node?.cap_add).toContain('NET_ADMIN')
    expect(services.node?.devices).toContain('/dev/net/tun:/dev/net/tun')
    expect(services.node?.environment?.NODE_BIND_HOST).toBe('127.0.0.1')
    expect(services.node?.environment?.PORT).toBe('3002')
    expect(services.node?.environment?.WG_DRIVER).toBe('cli')

    expect(services.node?.environment?.INSTATUS_API_KEY).toBeUndefined()
    expect(services.api?.environment?.INSTATUS_API_KEY).toBe('${INSTATUS_API_KEY:-}')

    expect(services.caddy?.network_mode).toBe('host')
    expect(services.caddy?.volumes).toContain('./caddy/Caddyfile.server:/etc/caddy/Caddyfile:ro')
  })

  test('docker-compose.server.yml includes docker-compose.prod.yml cleanly without layering dev stack', () => {
    const server = readInfraYaml<ComposeDoc>('docker/docker-compose.server.yml')
    expect(server.include).toEqual(['docker-compose.prod.yml'])
    expect(server.services).toBeUndefined()
  })

  test('infra/docker/.env.example supplies all required prod Compose variables with placeholder values only', () => {
    const envRaw = readInfraFile('docker/.env.example')
    const parsed = parseDotEnv(envRaw)

    const requiredKeys = [
      'PUBLIC_HOST',
      'PUBLIC_API_BASE_URL',
      'REDIS_PASSWORD',
      'NODE_SECRET',
      'IP_HASH_SALT',
      'TOKEN_SIGNING_KEY_PEM',
      'TOKEN_PUBLIC_KEY_PEM',
      'GOOGLE_SERVICE_ACCOUNT_FILE',
      'FIREBASE_PROJECT_ID',
      'FIREBASE_API_KEY',
      'APP_CHECK_PROJECT_NUMBER',
      'NODE_ID',
      'NODE_REGION',
      'NODE_COUNTRY',
      'NODE_HOSTNAME',
      'NODE_AGENT_URL',
      'API_BASE_URL',
    ]

    for (const key of requiredKeys) {
      expect(parsed[key], `missing ${key} in .env.example`).toBeDefined()
      expect(parsed[key].length).toBeGreaterThan(0)
    }

    expect(parsed.ADS_SSV_BYPASS).toBe('false')
    expect(parsed.TOKEN_SIGNING_KEY_PEM).toContain('REPLACE_ME')
    expect(parsed.TOKEN_PUBLIC_KEY_PEM).toContain('REPLACE_ME')
  })

  test.skipIf(process.env.VPN_COMPOSE_SMOKE !== '1')(
    '[STAGING] docker compose config validates all 4 compose files',
    async () => {
      await withTempDir('shuriko-compose-check-', (dir) => {
        const envFile = join(dir, 'prod.env')
        writeFileSync(envFile, readInfraFile('docker/.env.example'), 'utf8')

        const checks: Array<[string, string[]]> = [
          ['docker/docker-compose.yml', ['compose', '-f', infraPath('docker/docker-compose.yml'), 'config', '-q']],
          ['docker/docker-compose.api.yml', ['compose', '-f', infraPath('docker/docker-compose.api.yml'), 'config', '-q']],
          [
            'docker/docker-compose.prod.yml',
            ['compose', '--env-file', envFile, '-f', infraPath('docker/docker-compose.prod.yml'), 'config', '-q'],
          ],
          [
            'docker/docker-compose.server.yml',
            ['compose', '--env-file', envFile, '-f', infraPath('docker/docker-compose.server.yml'), 'config', '-q'],
          ],
        ]

        for (const [label, args] of checks) {
          const res = Bun.spawnSync(['docker', ...args], {
            stdout: 'pipe',
            stderr: 'pipe',
          })
          expect(res.exitCode, `${label}: ${res.stderr.toString()}`).toBe(0)
        }
      })
    },
    15_000,
  )
})
