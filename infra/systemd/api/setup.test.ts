import { describe, expect, test } from 'bun:test'
import { readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import {
  checkShellSyntax,
  createHostSandbox,
  infraPath,
  parseDotEnv,
  parseIniSections,
  readInfraFile,
  withTempDir,
} from '../../test-helpers'

describe('infra/systemd/api/setup.sh & .env.example', () => {
  test('passes bash -n syntax validation', () => {
    const res = checkShellSyntax('systemd/api/setup.sh', 'bash')
    expect(res.ok, res.stderr).toBe(true)
  })

  test('systemd/api/.env.example defines production template defaults without real secrets', () => {
    const parsed = parseDotEnv(readInfraFile('systemd/api/.env.example'))
    expect(parsed.APP_ENV).toBe('production')
    expect(parsed.PORT).toBe('3000')
    expect(parsed.ADS_ENABLED).toBe('false')
    expect(parsed.FREE_MONTHLY_QUOTA_BYTES).toBe('5368709120')
    expect(parsed.NODE_SECRET).toContain('REPLACE_WITH')
    expect(parsed.REDIS_URL).toContain('REPLACE_WITH')
  })

  test('refuses to run as non-root against host', () => {
    if (process.getuid?.() === 0) return
    const res = Bun.spawnSync(['bash', infraPath('systemd/api/setup.sh')], {
      stdout: 'pipe',
      stderr: 'pipe',
    })
    expect(res.exitCode).toBe(1)
    expect(res.stderr.toString()).toContain('Run this script as root')
  })

  test('validates required env/files and provisions /etc/shuriko, shuriko-api.service, and zero-log Caddyfile in sandbox', async () => {
    await withTempDir('shuriko-api-setup-', (root) => {
      const sb = createHostSandbox(root)
      const script = sb.rewriteAndInstallScript('systemd/api/setup.sh')
      const envFile = join(root, 'api.env')
      const signingKeySrc = join(root, 'src-signing.pem')
      const svcAccountSrc = join(root, 'src-sa.json')
      writeFileSync(signingKeySrc, '-----BEGIN PRIVATE KEY-----\nTEST\n-----END PRIVATE KEY-----\n')
      writeFileSync(svcAccountSrc, '{"type":"service_account"}\n')

      // Missing API_ENV_FILE
      const missingFileRes = Bun.spawnSync(['bash', script], {
        env: { ...sb.env, API_ENV_FILE: join(root, 'missing.env') },
        stdout: 'pipe',
        stderr: 'pipe',
      })
      expect(missingFileRes.exitCode).toBe(1)
      expect(missingFileRes.stderr.toString()).toContain('Missing environment file')

      // Missing required REDIS_URL
      writeFileSync(
        envFile,
        'PUBLIC_HOST=api.example.com\nNODE_SECRET=abc\nIP_HASH_SALT=def\nFIREBASE_PROJECT_ID=p\nFIREBASE_API_KEY=k\n',
      )
      const missingVarRes = Bun.spawnSync(['bash', script], {
        env: { ...sb.env, API_ENV_FILE: envFile },
        stdout: 'pipe',
        stderr: 'pipe',
      })
      expect(missingVarRes.exitCode).toBe(1)
      expect(missingVarRes.stderr.toString()).toContain('REDIS_URL must be set')

      // Full valid run
      writeFileSync(
        envFile,
        [
          'PUBLIC_HOST=api.example.com',
          'PORT=3000',
          'REDIS_URL=redis://:secret@127.0.0.1:6379',
          'NODE_SECRET=0123456789abcdef0123456789abcdef',
          'IP_HASH_SALT=0123456789abcdef0123456789abcdef',
          'FIREBASE_PROJECT_ID=shuriko-dev',
          'FIREBASE_API_KEY=web-api-key',
          `TOKEN_SIGNING_KEY_FILE=${signingKeySrc}`,
          `GOOGLE_SERVICE_ACCOUNT_FILE=${svcAccountSrc}`,
        ].join('\n'),
      )

      const okRes = Bun.spawnSync(['bash', script], {
        env: { ...sb.env, API_ENV_FILE: envFile },
        stdout: 'pipe',
        stderr: 'pipe',
      })
      expect(okRes.exitCode, okRes.stderr.toString()).toBe(0)

      // Secrets copied with 0640 and GOOGLE_SERVICE_ACCOUNT appended
      const apiEnvOut = join(root, 'etc', 'shuriko', 'api.env')
      expect(statSync(apiEnvOut).mode & 0o777).toBe(0o640)
      expect(readFileSync(apiEnvOut, 'utf8')).toContain(
        `GOOGLE_SERVICE_ACCOUNT=${join(root, 'etc', 'shuriko', 'firebase-service-account.json')}`,
      )
      expect(statSync(join(root, 'etc', 'shuriko', 'signing-key.pem')).mode & 0o777).toBe(0o640)

      // Launcher & hardened systemd service
      const launcher = join(root, 'opt', 'shuriko-api', 'start-api.sh')
      expect(statSync(launcher).mode & 0o777).toBe(0o750)
      expect(readFileSync(launcher, 'utf8')).toContain('TOKEN_SIGNING_KEY_PEM=')

      const unit = parseIniSections(
        readFileSync(join(root, 'etc', 'systemd', 'system', 'shuriko-api.service'), 'utf8'),
      )
      expect(unit.Service).toContainEqual(['User', 'shuriko-api'])
      expect(unit.Service).toContainEqual(['NoNewPrivileges', 'true'])
      expect(unit.Service).toContainEqual(['PrivateTmp', 'true'])
      expect(unit.Service).toContainEqual(['ProtectHome', 'true'])
      expect(unit.Service).toContainEqual(['ProtectSystem', 'strict'])

      // Caddyfile has admin off, discarded logs, and loopback reverse_proxy
      const caddy = readFileSync(join(root, 'etc', 'caddy', 'Caddyfile'), 'utf8')
      expect(caddy).toContain('admin off')
      expect(caddy).toContain('output discard')
      expect(caddy).toContain('exclude http.log.error http.handlers.reverse_proxy')
      expect(caddy).toContain('reverse_proxy 127.0.0.1:3000')
    })
  })
})
