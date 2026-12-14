import { describe, expect, test } from 'bun:test'
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import {
  checkShellSyntax,
  createHostSandbox,
  infraPath,
  parseDotEnv,
  parseIniSections,
  withTempDir,
  writeExecutable,
} from '../../test-helpers'

const VALID_PUB_PEM =
  '-----BEGIN PUBLIC KEY-----\\nMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAv3zTestKey\\n-----END PUBLIC KEY-----'
const VALID_SECRET = '0123456789abcdef0123456789abcdef'

function validNodeEnv(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    NODE_ID: 'us-dal-01',
    NODE_LABEL: 'No-Log',
    NODE_REGION: 'North America',
    NODE_COUNTRY: 'us',
    NODE_HOSTNAME: '203.0.113.10',
    API_BASE_URL: 'https://api.example.com',
    NODE_SECRET: VALID_SECRET,
    TOKEN_PUBLIC_KEY_PEM: VALID_PUB_PEM,
    ...overrides,
  }
}

function writeEnvFile(path: string, vars: Record<string, string>) {
  const lines = Object.entries(vars).map(([k, v]) => `${k}="${v}"`)
  writeFileSync(path, `${lines.join('\n')}\n`, 'utf8')
}

describe('infra/systemd/node/node.sh', () => {
  test('passes bash -n syntax validation', () => {
    const res = checkShellSyntax('systemd/node/node.sh', 'bash')
    expect(res.ok, res.stderr).toBe(true)
  })

  test('refuses to run as non-root against host', () => {
    if (process.getuid?.() === 0) return
    const res = Bun.spawnSync(['bash', infraPath('systemd/node/node.sh')], {
      stdout: 'pipe',
      stderr: 'pipe',
    })
    expect(res.exitCode).toBe(1)
    expect(res.stderr.toString()).toContain('must be run as root')
  })

  test('rejects prohibited control-plane secrets, missing vars, placeholder secrets, and invalid metadata in sandbox', async () => {
    await withTempDir('shuriko-node-validate-', (root) => {
      const sb = createHostSandbox(root)
      const script = sb.rewriteAndInstallScript('systemd/node/node.sh')
      const envFile = join(root, 'node.env')

      const runWithEnv = (
        vars: Record<string, string>,
        extraProcEnv: Record<string, string> = {},
      ) => {
        writeEnvFile(envFile, vars)
        return Bun.spawnSync(['bash', script], {
          env: { ...sb.env, ENV_FILE: envFile, ...extraProcEnv },
          stdout: 'pipe',
          stderr: 'pipe',
        })
      }

      // 1. Prohibited control-plane variables
      for (const badVar of [
        'FIRESTORE_EMULATOR_HOST',
        'FIREBASE_PROJECT_ID',
        'REDIS_URL',
        'TOKEN_SIGNING_KEY_PEM',
        'GOOGLE_SERVICE_ACCOUNT',
      ]) {
        const res = runWithEnv(validNodeEnv(), { [badVar]: 'forbidden' })
        expect(res.exitCode, badVar).toBe(1)
        expect(res.stderr.toString()).toContain('Security violation')
      }

      // 2. Missing required variable
      const missing = validNodeEnv()
      delete missing.NODE_HOSTNAME
      const missingRes = runWithEnv(missing)
      expect(missingRes.exitCode).toBe(1)
      expect(missingRes.stderr.toString()).toContain('Missing required environment variables: NODE_HOSTNAME')

      // 3. Short or placeholder NODE_SECRET
      for (const badSecret of [
        'too-short',
        'dev-node-secret-0123456789abcdef012345',
        'replace-with-production-node-secret',
      ]) {
        const res = runWithEnv(validNodeEnv({ NODE_SECRET: badSecret }))
        expect(res.exitCode, badSecret).toBe(1)
        expect(res.stderr.toString()).toContain('NODE_SECRET must be at least 32 characters')
      }

      // 4. Invalid NODE_COUNTRY, NODE_LABEL, MAX_PEERS, TOKEN_PUBLIC_KEY_PEM
      expect(runWithEnv(validNodeEnv({ NODE_COUNTRY: 'USA' })).exitCode).toBe(1)
      expect(runWithEnv(validNodeEnv({ NODE_LABEL: "bad'quote" })).exitCode).toBe(1)
      expect(runWithEnv(validNodeEnv({ NODE_LABEL: 'a'.repeat(49) })).exitCode).toBe(1)
      expect(runWithEnv(validNodeEnv({ MAX_PEERS: '0' })).exitCode).toBe(1)
      expect(runWithEnv(validNodeEnv({ MAX_PEERS: '65001' })).exitCode).toBe(1)
      expect(runWithEnv(validNodeEnv({ TOKEN_PUBLIC_KEY_PEM: 'not-a-pem' })).exitCode).toBe(1)

      // 5. Missing xray / hysteria binaries when enabled
      expect(runWithEnv(validNodeEnv({ VLESS_ENABLED: 'true' })).stderr.toString()).toMatch(
        /requires .*\/usr\/local\/bin\/xray/,
      )
      expect(runWithEnv(validNodeEnv({ HYSTERIA2_ENABLED: 'true' })).stderr.toString()).toMatch(
        /requires .*\/usr\/local\/bin\/hysteria/,
      )
    })
  })

  test('provisions volatile journald, WireGuard, nftables, Unbound, shuriko-node.service, and IP-literal Caddyfile in sandbox', async () => {
    await withTempDir('shuriko-node-ip-', (root) => {
      const sb = createHostSandbox(root)
      const script = sb.rewriteAndInstallScript('systemd/node/node.sh')
      const envFile = join(root, 'node.env')
      writeEnvFile(envFile, validNodeEnv())

      const res = Bun.spawnSync(['bash', script], {
        env: { ...sb.env, ENV_FILE: envFile },
        stdout: 'pipe',
        stderr: 'pipe',
      })

      expect(res.exitCode, res.stderr.toString()).toBe(0)

      // Volatile journald + persistent dir removed
      expect(existsSync(join(root, 'var', 'log', 'journal'))).toBe(false)
      const journald = parseIniSections(
        readFileSync(join(root, 'etc', 'systemd', 'journald.conf.d', 'shuriko-volatile.conf'), 'utf8'),
      )
      expect(journald.Journal).toContainEqual(['Storage', 'volatile'])
      expect(journald.Journal).toContainEqual(['ForwardToSyslog', 'no'])

      // Kernel forwarding + WireGuard config
      expect(readFileSync(join(root, 'etc', 'sysctl.d', '99-shuriko-vpn.conf'), 'utf8')).toContain(
        'net.ipv4.ip_forward = 1',
      )
      const wgConfPath = join(root, 'etc', 'wireguard', 'wg0.conf')
      expect(statSync(wgConfPath).mode & 0o777).toBe(0o600)
      expect(readFileSync(wgConfPath, 'utf8')).toContain('SaveConfig = false')

      // nftables rules
      const nft = readFileSync(join(root, 'etc', 'nftables.conf'), 'utf8')
      expect(nft).toContain('policy drop;')
      expect(nft).toContain('ip saddr 10.8.0.0/16 tcp dport 25 drop')
      expect(nft).toContain('iifname "wg0" meta nfproto ipv6 drop')
      expect(nft).toContain('ip saddr 10.8.0.0/16 masquerade')

      // Unbound zero-log DNS
      const unbound = readFileSync(
        join(root, 'etc', 'unbound', 'unbound.conf.d', 'shuriko-vpn.conf'),
        'utf8',
      )
      expect(unbound).toContain('interface: 10.8.0.1')
      expect(unbound).toContain('log-queries: no')
      expect(unbound).toContain('log-replies: no')
      expect(unbound).toContain('use-syslog: no')

      // Node env & expanded PEM
      const pemOut = readFileSync(join(root, 'etc', 'shuriko-node', 'token-public-key.pem'), 'utf8')
      expect(pemOut).toContain('-----BEGIN PUBLIC KEY-----\nMIIBIj')
      const renderedEnv = parseDotEnv(
        readFileSync(join(root, 'etc', 'shuriko-node', 'node.env'), 'utf8'),
      )
      expect(renderedEnv.NODE_COUNTRY).toBe('US')
      expect(renderedEnv.WG_DRIVER).toBe('cli')
      expect(renderedEnv.NODE_BIND_HOST).toBe('127.0.0.1')

      // Hardened shuriko-node.service
      const nodeSvc = parseIniSections(
        readFileSync(join(root, 'etc', 'systemd', 'system', 'shuriko-node.service'), 'utf8'),
      )
      expect(nodeSvc.Service).toContainEqual(['StandardOutput', 'null'])
      expect(nodeSvc.Service).toContainEqual(['NoNewPrivileges', 'true'])
      expect(nodeSvc.Service).toContainEqual(['ProtectSystem', 'strict'])
      expect(nodeSvc.Service).toContainEqual(['AmbientCapabilities', 'CAP_NET_ADMIN'])

      // IP-literal Caddyfile uses shortlived profile & default_sni
      const caddy = readFileSync(join(root, 'etc', 'caddy', 'Caddyfile'), 'utf8')
      expect(caddy).toContain('admin off')
      expect(caddy).toContain('default_sni 203.0.113.10')
      expect(caddy).toContain('profile shortlived')
      expect(caddy).toContain('disable_tlsalpn_challenge')
      expect(caddy).toContain('reverse_proxy 127.0.0.1:3002')
    })
  })

  test('provisions DNS domain Caddyfile, Xray VLESS+REALITY, and Hysteria 2 + cert-sync when enabled', async () => {
    await withTempDir('shuriko-node-multi-', (root) => {
      const sb = createHostSandbox(root)
      const script = sb.rewriteAndInstallScript('systemd/node/node.sh')

      writeExecutable(
        join(root, 'usr', 'local', 'bin'),
        'xray',
        `#!/usr/bin/env bash
echo "xray $*" >> "\${SANDBOX_CALLS_LOG}"
if [[ "\${1:-}" == "x25519" ]]; then
  echo "Private key: xray-priv-stub"
  echo "Public key: xray-pub-stub"
fi
exit 0
`,
      )
      writeExecutable(
        join(root, 'usr', 'local', 'bin'),
        'hysteria',
        `#!/usr/bin/env bash
echo "hysteria $*" >> "\${SANDBOX_CALLS_LOG}"
exit 0
`,
      )

      const envFile = join(root, 'node.env')
      writeEnvFile(
        envFile,
        validNodeEnv({
          NODE_HOSTNAME: 'us-dal-01.vpn.example.com',
          VLESS_ENABLED: 'true',
          HYSTERIA2_ENABLED: 'true',
        }),
      )

      const res = Bun.spawnSync(['bash', script], {
        env: { ...sb.env, ENV_FILE: envFile },
        stdout: 'pipe',
        stderr: 'pipe',
      })

      expect(res.exitCode, res.stderr.toString()).toBe(0)

      // Domain Caddyfile does NOT use shortlived IP profile
      const caddy = readFileSync(join(root, 'etc', 'caddy', 'Caddyfile'), 'utf8')
      expect(caddy).toContain('https://us-dal-01.vpn.example.com:3001')
      expect(caddy).not.toContain('profile shortlived')
      expect(caddy).not.toContain('default_sni')

      // Xray zero-log config + port 25 block
      const xrayCfg = JSON.parse(
        readFileSync(join(root, 'etc', 'shuriko-xray', 'config.json'), 'utf8'),
      ) as {
        log: { loglevel: string; access: string; error: string }
        api: { listen: string }
        inbounds: Array<{ protocol: string; streamSettings: { security: string; realitySettings: { privateKey: string } } }>
        routing: { rules: Array<{ port?: string; outboundTag: string }> }
      }
      expect(xrayCfg.log).toEqual({ loglevel: 'none', access: 'none', error: 'none' })
      expect(xrayCfg.api.listen).toBe('127.0.0.1:10085')
      expect(xrayCfg.inbounds[0]?.protocol).toBe('vless')
      expect(xrayCfg.inbounds[0]?.streamSettings.security).toBe('reality')
      expect(xrayCfg.inbounds[0]?.streamSettings.realitySettings.privateKey).toBe('xray-priv-stub')
      expect(xrayCfg.routing.rules.some((r) => r.port === '25' && r.outboundTag === 'block')).toBe(true)

      // Hysteria 2 config + cert-sync installation
      const hy2Cfg = readFileSync(join(root, 'etc', 'shuriko-hysteria', 'config.yaml'), 'utf8')
      expect(hy2Cfg).toContain('url: http://127.0.0.1:3003/internal/hysteria/auth')
      expect(hy2Cfg).toContain('- reject(*:25)')
      expect(existsSync(join(root, 'usr', 'local', 'sbin', 'shuriko-cert-sync.sh'))).toBe(true)
      expect(existsSync(join(root, 'etc', 'systemd', 'system', 'shuriko-cert-sync.path'))).toBe(true)
      expect(existsSync(join(root, 'etc', 'systemd', 'system', 'shuriko-cert-sync.timer'))).toBe(true)
      expect(existsSync(join(root, 'etc', 'systemd', 'system', 'shuriko-hysteria.service'))).toBe(true)
    })
  })
})
