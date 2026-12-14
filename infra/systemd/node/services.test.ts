import { describe, expect, test } from 'bun:test'

import { parseDotEnv, parseIniSections, readInfraFile } from '../../test-helpers'

describe('node systemd unit files & .env.example', () => {
  test('shuriko-hysteria.service enforces unprivileged user, zero stdout, and systemd sandboxing', () => {
    const unit = parseIniSections(readInfraFile('systemd/node/shuriko-hysteria.service'))

    expect(unit.Unit).toContainEqual(['Requires', 'shuriko-node.service'])
    expect(unit.Service).toContainEqual(['User', 'shuriko-hysteria'])
    expect(unit.Service).toContainEqual(['Group', 'shuriko-hysteria'])
    expect(unit.Service).toContainEqual(['Environment', 'HYSTERIA_LOG_LEVEL=error'])
    expect(unit.Service).toContainEqual(['Environment', 'HYSTERIA_LOG_FORMAT=json'])
    expect(unit.Service).toContainEqual([
      'ExecStart',
      '/usr/local/bin/hysteria server -c /etc/shuriko-hysteria/config.yaml',
    ])
    expect(unit.Service).toContainEqual(['StandardOutput', 'null'])
    expect(unit.Service).toContainEqual(['StandardError', 'journal'])
    expect(unit.Service).toContainEqual(['AmbientCapabilities', 'CAP_NET_BIND_SERVICE'])
    expect(unit.Service).toContainEqual(['CapabilityBoundingSet', 'CAP_NET_BIND_SERVICE'])
    expect(unit.Service).toContainEqual(['NoNewPrivileges', 'true'])
    expect(unit.Service).toContainEqual(['PrivateTmp', 'true'])
    expect(unit.Service).toContainEqual(['ProtectHome', 'true'])
    expect(unit.Service).toContainEqual(['ProtectSystem', 'strict'])
    expect(unit.Service).toContainEqual(['ReadOnlyPaths', '/etc/shuriko-hysteria'])
  })

  test('shuriko-xray.service enforces unprivileged user, zero stdout, and systemd sandboxing', () => {
    const unit = parseIniSections(readInfraFile('systemd/node/shuriko-xray.service'))

    expect(unit.Service).toContainEqual(['User', 'shuriko-xray'])
    expect(unit.Service).toContainEqual(['Group', 'shuriko-xray'])
    expect(unit.Service).toContainEqual([
      'ExecStart',
      '/usr/local/bin/xray run -config /etc/shuriko-xray/config.json',
    ])
    expect(unit.Service).toContainEqual(['StandardOutput', 'null'])
    expect(unit.Service).toContainEqual(['StandardError', 'journal'])
    expect(unit.Service).toContainEqual(['AmbientCapabilities', 'CAP_NET_BIND_SERVICE'])
    expect(unit.Service).toContainEqual(['CapabilityBoundingSet', 'CAP_NET_BIND_SERVICE'])
    expect(unit.Service).toContainEqual(['NoNewPrivileges', 'true'])
    expect(unit.Service).toContainEqual(['PrivateTmp', 'true'])
    expect(unit.Service).toContainEqual(['ProtectHome', 'true'])
    expect(unit.Service).toContainEqual(['ProtectSystem', 'strict'])
    expect(unit.Service).toContainEqual(['ReadOnlyPaths', '/etc/shuriko-xray'])
  })

  test('systemd/node/.env.example defines required node template fields without real secrets', () => {
    const parsed = parseDotEnv(readInfraFile('systemd/node/.env.example'))

    expect(parsed.NODE_ID).toBe('us-dal-01')
    expect(parsed.NODE_COUNTRY).toBe('US')
    expect(parsed.NODE_HOSTNAME).toBe('203.0.113.10')
    expect(parsed.API_BASE_URL).toBe('https://api.vpn.example.com')
    expect(parsed.NODE_SECRET).toContain('replace-with')
    expect(parsed.TOKEN_PUBLIC_KEY_FILE).toBe('/etc/shuriko-node/signing-public.pem')
  })
})
