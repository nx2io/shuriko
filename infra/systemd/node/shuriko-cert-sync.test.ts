import { describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import {
  checkShellSyntax,
  infraPath,
  parseIniSections,
  readInfraFile,
  withTempDir,
} from '../../test-helpers'

describe('shuriko-cert-sync script & systemd units', () => {
  const scriptPath = infraPath('systemd/node/shuriko-cert-sync.sh')

  test('passes bash -n syntax validation', () => {
    const res = checkShellSyntax('systemd/node/shuriko-cert-sync.sh', 'bash')
    expect(res.ok, res.stderr).toBe(true)
  })

  test('exits 1 when NODE_HOSTNAME is missing', () => {
    const res = Bun.spawnSync(['bash', scriptPath], {
      env: { ...process.env, NODE_HOSTNAME: '' },
      stdout: 'pipe',
      stderr: 'pipe',
    })
    expect(res.exitCode).toBe(1)
    expect(res.stderr.toString()).toContain('NODE_HOSTNAME is required')
  })

  test('exits 0 cleanly while waiting for missing or 0-byte ACME certs', async () => {
    await withTempDir('shuriko-cert-wait-', (root) => {
      const caddyRoot = join(root, 'caddy-certs')
      const issuerDir = join(caddyRoot, 'acme-staging', '198.51.100.42')
      const hy2Dir = join(root, 'hysteria-certs')
      mkdirSync(issuerDir, { recursive: true })

      // Case 1: no files yet
      const missingRes = Bun.spawnSync(['bash', scriptPath], {
        env: {
          ...process.env,
          NODE_HOSTNAME: '198.51.100.42',
          CADDY_CERT_ROOT: caddyRoot,
          HYSTERIA_CERT_DIR: hy2Dir,
        },
        stdout: 'pipe',
        stderr: 'pipe',
      })
      expect(missingRes.exitCode).toBe(0)
      expect(missingRes.stderr.toString()).toContain('waiting for Caddy ACME certificate')
      expect(existsSync(join(hy2Dir, 'tls.crt'))).toBe(false)

      // Case 2: empty 0-byte cert/key must still wait
      writeFileSync(join(issuerDir, '198.51.100.42.crt'), '')
      writeFileSync(join(issuerDir, '198.51.100.42.key'), 'KEY-ONLY\n')
      const emptyRes = Bun.spawnSync(['bash', scriptPath], {
        env: {
          ...process.env,
          NODE_HOSTNAME: '198.51.100.42',
          CADDY_CERT_ROOT: caddyRoot,
          HYSTERIA_CERT_DIR: hy2Dir,
        },
        stdout: 'pipe',
        stderr: 'pipe',
      })
      expect(emptyRes.exitCode).toBe(0)
      expect(existsSync(join(hy2Dir, 'tls.crt'))).toBe(false)
    })
  })

  test('atomically syncs Caddy ACME cert renewals, sets 0640 permissions, and bumps mtime for Hysteria hot-reload', async () => {
    await withTempDir('shuriko-cert-sync-', async (root) => {
      const caddyRoot = join(root, 'caddy-certs')
      const emptyIssuerDir = join(caddyRoot, 'acme-staging-v02', '198.51.100.42')
      const issuerDir = join(caddyRoot, 'acme-v02.api.letsencrypt.org-directory', '198.51.100.42')
      const hy2Dir = join(root, 'hysteria-certs')
      mkdirSync(emptyIssuerDir, { recursive: true })
      mkdirSync(issuerDir, { recursive: true })
      writeFileSync(join(issuerDir, '198.51.100.42.crt'), 'CERT-V1\n')
      writeFileSync(join(issuerDir, '198.51.100.42.key'), 'KEY-V1\n')

      const runSync = () =>
        Bun.spawnSync(['bash', scriptPath], {
          env: {
            ...process.env,
            NODE_HOSTNAME: '198.51.100.42',
            CADDY_CERT_ROOT: caddyRoot,
            HYSTERIA_CERT_DIR: hy2Dir,
          },
          stdout: 'pipe',
          stderr: 'pipe',
        })

      const first = runSync()
      expect(first.exitCode).toBe(0)
      expect(readFileSync(join(hy2Dir, 'tls.crt'), 'utf8')).toBe('CERT-V1\n')
      expect(readFileSync(join(hy2Dir, 'tls.key'), 'utf8')).toBe('KEY-V1\n')
      expect(statSync(join(hy2Dir, 'tls.crt')).mode & 0o777).toBe(0o640)
      expect(statSync(join(hy2Dir, 'tls.key')).mode & 0o777).toBe(0o640)
      expect(readdirSync(hy2Dir).filter((f) => f.includes('.tmp.'))).toEqual([])
      const mtime1 = statSync(join(hy2Dir, 'tls.crt')).mtimeMs

      // Unchanged cert is a no-op (mtime preserved)
      await Bun.sleep(20)
      expect(runSync().exitCode).toBe(0)
      expect(statSync(join(hy2Dir, 'tls.crt')).mtimeMs).toBe(mtime1)

      // Renewed shortlived IP cert updates atomically with bumped mtime
      await Bun.sleep(20)
      writeFileSync(join(issuerDir, '198.51.100.42.crt'), 'CERT-V2-RENEWED\n')
      writeFileSync(join(issuerDir, '198.51.100.42.key'), 'KEY-V2-RENEWED\n')
      expect(runSync().exitCode).toBe(0)
      expect(readFileSync(join(hy2Dir, 'tls.crt'), 'utf8')).toBe('CERT-V2-RENEWED\n')
      expect(readFileSync(join(hy2Dir, 'tls.key'), 'utf8')).toBe('KEY-V2-RENEWED\n')
      expect(statSync(join(hy2Dir, 'tls.crt')).mtimeMs).toBeGreaterThan(mtime1)
      expect(readdirSync(hy2Dir).filter((f) => f.includes('.tmp.'))).toEqual([])
    })
  })

  test('shuriko-cert-sync.path, .service, and .timer units are wired and hardened', () => {
    const pathUnit = parseIniSections(readInfraFile('systemd/node/shuriko-cert-sync.path'))
    expect(pathUnit.Path).toContainEqual([
      'PathChanged',
      '/var/lib/caddy/.local/share/caddy/certificates',
    ])
    expect(pathUnit.Path).toContainEqual(['Unit', 'shuriko-cert-sync.service'])
    expect(pathUnit.Install).toContainEqual(['WantedBy', 'multi-user.target'])

    const svcUnit = parseIniSections(readInfraFile('systemd/node/shuriko-cert-sync.service'))
    expect(svcUnit.Unit).toContainEqual(['After', 'caddy.service'])
    expect(svcUnit.Service).toContainEqual(['Type', 'oneshot'])
    expect(svcUnit.Service).toContainEqual(['EnvironmentFile', '/etc/shuriko-node/node.env'])
    expect(svcUnit.Service).toContainEqual(['ExecStart', '/usr/local/sbin/shuriko-cert-sync.sh'])
    expect(svcUnit.Service).toContainEqual(['NoNewPrivileges', 'true'])
    expect(svcUnit.Service).toContainEqual(['PrivateTmp', 'true'])
    expect(svcUnit.Service).toContainEqual(['ProtectHome', 'true'])

    const timerUnit = parseIniSections(readInfraFile('systemd/node/shuriko-cert-sync.timer'))
    expect(timerUnit.Timer).toContainEqual(['OnBootSec', '2min'])
    expect(timerUnit.Timer).toContainEqual(['OnUnitActiveSec', '1h'])
    expect(timerUnit.Timer).toContainEqual(['Unit', 'shuriko-cert-sync.service'])
    expect(timerUnit.Install).toContainEqual(['WantedBy', 'timers.target'])
  })
})
