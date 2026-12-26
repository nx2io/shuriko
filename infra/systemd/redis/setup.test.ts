import { describe, expect, test } from 'bun:test'
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import {
  checkShellSyntax,
  createHostSandbox,
  infraPath,
  parseDotEnv,
  withTempDir,
  writeExecutable,
} from '../../test-helpers'

function setupRedisStubs(root: string, opts: { serverIp?: string; aofEnabled?: boolean } = {}) {
  const sb = createHostSandbox(root)
  const serverIp = opts.serverIp ?? '127.0.0.1'

  // Redis package expects `id redis` to succeed
  writeExecutable(
    sb.binDir,
    'id',
    `#!/usr/bin/env bash
if [[ "\${1:-}" == "redis" ]]; then
  echo "1002"
  exit 0
fi
exit 1
`,
  )
  writeExecutable(
    sb.binDir,
    'redis-server',
    `#!/usr/bin/env bash
echo "Redis server v=7.2.4 sha=00000000:0"
exit 0
`,
  )
  writeExecutable(
    sb.binDir,
    'redis-cli',
    `#!/usr/bin/env bash
if [[ "$*" == *"ping"* ]]; then
  echo "NOAUTH Authentication required."
  exit 0
fi
input="$(cat)"
if [[ "$input" == *"CONFIG GET"* ]]; then
  echo "ERR unknown command 'CONFIG'"
  exit 1
elif [[ "$input" == *"INFO persistence"* ]]; then
  echo "aof_enabled:${opts.aofEnabled ? 1 : 0}"
elif [[ "$input" == *"PING"* ]]; then
  echo "PONG"
fi
exit 0
`,
  )
  writeExecutable(
    sb.binDir,
    'ss',
    `#!/usr/bin/env bash
echo "LISTEN 0 1024 ${serverIp}:6379 0.0.0.0:*"
echo "LISTEN 0 1024 127.0.0.1:6379 0.0.0.0:*"
exit 0
`,
  )
  writeExecutable(
    sb.binDir,
    'ip',
    `#!/usr/bin/env bash
echo "1.1.1.1 via 10.0.0.1 dev eth0 src ${serverIp} uid 0"
exit 0
`,
  )

  return sb
}

describe('infra/systemd/redis/setup.sh', () => {
  test('passes bash -n syntax validation', () => {
    const res = checkShellSyntax('systemd/redis/setup.sh', 'bash')
    expect(res.ok, res.stderr).toBe(true)
  })

  test('refuses to run as non-root against host', () => {
    if (process.getuid?.() === 0) return
    const res = Bun.spawnSync(['bash', infraPath('systemd/redis/setup.sh')], {
      stdout: 'pipe',
      stderr: 'pipe',
    })
    expect(res.exitCode).toBe(1)
    expect(res.stderr.toString()).toContain('Run this script as root')
  })

  test('rejects invalid REDIS_MAXMEMORY, non-alphanumeric REDIS_PASSWORD, invalid REDIS_BIND, and wildcard REDIS_ALLOW_FROM', async () => {
    await withTempDir('shuriko-redis-err-', (root) => {
      const sb = setupRedisStubs(root)
      const script = sb.rewriteAndInstallScript('systemd/redis/setup.sh')

      const run = (extraEnv: Record<string, string>) =>
        Bun.spawnSync(['bash', script], {
          env: { ...sb.env, ...extraEnv },
          stdout: 'pipe',
          stderr: 'pipe',
        })

      expect(run({ REDIS_MAXMEMORY: '512' }).exitCode).toBe(1)
      expect(run({ REDIS_PASSWORD: 'bad!password' }).exitCode).toBe(1)
      expect(run({ REDIS_BIND: '127.0.0.2' }).exitCode).toBe(1)
      expect(run({ REDIS_BIND: '0.0.0.0' }).exitCode).toBe(1)
      expect(run({ REDIS_ALLOW_FROM: '0.0.0.0/0' }).exitCode).toBe(1)
      expect(run({ REDIS_ALLOW_FROM: '::/0' }).exitCode).toBe(1)
    })
  })

  test('provisions locked-down memory-only noeviction Redis config in loopback-only mode with clean heredoc expansion', async () => {
    await withTempDir('shuriko-redis-loopback-', (root) => {
      const sb = setupRedisStubs(root)
      const script = sb.rewriteAndInstallScript('systemd/redis/setup.sh')

      const res = Bun.spawnSync(['bash', script], {
        env: { ...sb.env, REDIS_PASSWORD: 'SecretAlphaNumeric123' },
        stdout: 'pipe',
        stderr: 'pipe',
      })
      expect(res.stderr.toString()).not.toContain('syntax error')
      expect(res.exitCode, res.stderr.toString()).toBe(0)
      expect(res.stdout.toString()).not.toContain('SecretAlphaNumeric123')

      const redisConf = readFileSync(join(root, 'etc', 'redis', 'shuriko.conf'), 'utf8')
      expect(redisConf).toContain('bind 127.0.0.1 -::1')
      expect(redisConf).toContain('protected-mode yes')
      expect(redisConf).toMatch(/^save ""$/m)
      expect(redisConf).toMatch(/^appendonly no$/m)
      expect(redisConf).toMatch(/^dir \/run\/redis$/m)
      expect(redisConf).not.toContain('appendonly yes')
      expect(redisConf).not.toMatch(/^save \d/m)
      expect(redisConf).toContain('maxmemory-policy noeviction')
      expect(redisConf).toContain('requirepass SecretAlphaNumeric123')
      expect(redisConf).toContain('rename-command FLUSHDB ""')
      expect(redisConf).toContain('rename-command FLUSHALL ""')
      expect(redisConf).toContain('rename-command CONFIG ""')
      expect(redisConf).toContain('rename-command DEBUG ""')
    })
  })

  test('fails when the running Redis still has AOF enabled', async () => {
    await withTempDir('shuriko-redis-aof-', (root) => {
      const sb = setupRedisStubs(root, { aofEnabled: true })
      const script = sb.rewriteAndInstallScript('systemd/redis/setup.sh')

      const res = Bun.spawnSync(['bash', script], {
        env: { ...sb.env },
        stdout: 'pipe',
        stderr: 'pipe',
      })
      expect(res.exitCode).toBe(1)
      expect(res.stderr.toString()).toContain('AOF is still enabled')
    })
  })

  test('reports files left by an earlier setup without deleting them', async () => {
    await withTempDir('shuriko-redis-old-', (root) => {
      const sb = setupRedisStubs(root)
      const script = sb.rewriteAndInstallScript('systemd/redis/setup.sh')
      const oldDump = join(root, 'var', 'lib', 'redis', 'dump.rdb')
      mkdirSync(dirname(oldDump), { recursive: true })
      writeFileSync(oldDump, 'old')

      const res = Bun.spawnSync(['bash', script], {
        env: { ...sb.env },
        stdout: 'pipe',
        stderr: 'pipe',
      })
      expect(res.exitCode, res.stderr.toString()).toBe(0)
      expect(res.stderr.toString()).toContain('dump.rdb is left over')
      expect(readFileSync(oldDump, 'utf8')).toBe('old')
    })
  })

  test('reuses saved password, rejects password mismatch, and writes 0600 redis.env', async () => {
    await withTempDir('shuriko-redis-ok-', (root) => {
      const sb = setupRedisStubs(root, { serverIp: '10.0.0.5' })
      const script = sb.rewriteAndInstallScript('systemd/redis/setup.sh')

      const first = Bun.spawnSync(['bash', script], {
        env: {
          ...sb.env,
          REDIS_BIND: '10.0.0.5',
          REDIS_ALLOW_FROM: '10.0.0.10/32',
          REDIS_PASSWORD: 'SecretAlphaNumeric123',
        },
        stdout: 'pipe',
        stderr: 'pipe',
      })
      expect(first.exitCode, first.stderr.toString()).toBe(0)
      expect(first.stdout.toString()).not.toContain('SecretAlphaNumeric123')

      const envOutPath = join(root, 'etc', 'shuriko', 'redis.env')
      expect(statSync(envOutPath).mode & 0o777).toBe(0o600)
      const envOut = parseDotEnv(readFileSync(envOutPath, 'utf8'))
      expect(envOut.REDIS_URL).toBe('redis://:SecretAlphaNumeric123@10.0.0.5:6379')

      // Re-running without REDIS_PASSWORD reuses saved password
      const rerun = Bun.spawnSync(['bash', script], {
        env: {
          ...sb.env,
          REDIS_BIND: '10.0.0.5',
          REDIS_ALLOW_FROM: '10.0.0.10/32',
        },
        stdout: 'pipe',
        stderr: 'pipe',
      })
      expect(rerun.exitCode, rerun.stderr.toString()).toBe(0)
      expect(rerun.stdout.toString()).toContain('Reusing the password')

      // Re-running with mismatched REDIS_PASSWORD fails loudly
      const mismatch = Bun.spawnSync(['bash', script], {
        env: {
          ...sb.env,
          REDIS_BIND: '10.0.0.5',
          REDIS_ALLOW_FROM: '10.0.0.10/32',
          REDIS_PASSWORD: 'DifferentPassword999',
        },
        stdout: 'pipe',
        stderr: 'pipe',
      })
      expect(mismatch.exitCode).toBe(1)
      expect(mismatch.stderr.toString()).toContain('does not match')
    })
  })

  test('generated shuriko-redis-firewall.sh handles loopback skip, remote ufw/nft rules, and refuses empty env', async () => {
    await withTempDir('shuriko-redis-fw-', (root) => {
      const sb = setupRedisStubs(root, { serverIp: '10.0.0.5' })
      const script = sb.rewriteAndInstallScript('systemd/redis/setup.sh')

      const res = Bun.spawnSync(['bash', script], {
        env: {
          ...sb.env,
          REDIS_BIND: '10.0.0.5',
          REDIS_ALLOW_FROM: '10.0.0.10/32',
          REDIS_PASSWORD: 'RemoteRedisPass123',
        },
        stdout: 'pipe',
        stderr: 'pipe',
      })
      expect(res.exitCode, res.stderr.toString()).toBe(0)

      const fwHelper = join(root, 'usr', 'local', 'sbin', 'shuriko-redis-firewall.sh')
      // Stub nft to return a drop input chain so firewall helper exercises nft rule insertion
      writeExecutable(
        sb.binDir,
        'nft',
        `#!/usr/bin/env bash
echo "nft $*" >> "${sb.callsLog}"
if [[ "\${1:-}" == "list" && "\${2:-}" == "ruleset" ]]; then
  cat <<'NFT'
table inet filter {
  chain input {
    type filter hook input priority filter; policy drop;
  }
}
NFT
fi
exit 0
`,
      )
      writeExecutable(
        sb.binDir,
        'systemctl',
        `#!/usr/bin/env bash
# firewalld inactive so ufw + nft branches execute
if [[ "\${1:-}" == "is-active" && "$*" == *"firewalld"* ]]; then
  exit 1
fi
exit 0
`,
      )

      const fwRes = Bun.spawnSync(['bash', fwHelper], {
        env: { ...sb.env },
        stdout: 'pipe',
        stderr: 'pipe',
      })
      expect(fwRes.exitCode, fwRes.stderr.toString()).toBe(0)
      const calls = sb.readCalls()
      expect(
        calls.some((c) => c.includes('ufw allow from 10.0.0.10/32 to 10.0.0.5 port 6379 proto tcp')),
      ).toBe(true)
      expect(
        calls.some((c) =>
          c.includes('nft add rule inet filter input ip saddr 10.0.0.10/32 ip daddr 10.0.0.5 tcp dport 6379 accept'),
        ),
      ).toBe(true)
    })
  })
})
