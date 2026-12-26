import { describe, expect, test } from 'bun:test'

import { readInfraFile } from '../../test-helpers'

describe('Caddyfile configurations', () => {
  test('dev Caddyfile disables admin API and auto_https and proxies :80 to api:3000', () => {
    const dev = readInfraFile('docker/caddy/Caddyfile')
    expect(dev).toContain('admin off')
    expect(dev).toContain('auto_https off')
    expect(dev).toContain('exclude http.log.error http.handlers.reverse_proxy')
    expect(dev).toMatch(/:80\s*\{[\s\S]*reverse_proxy\s+api:3000[\s\S]*\}/)
    expect(dev).not.toMatch(/output\s+file/i)
  })

  test('Caddyfile.server enforces admin off, default_sni, security headers, loopback upstreams, and no plaintext API listener', () => {
    const prod = readInfraFile('docker/caddy/Caddyfile.server')

    expect(prod).toContain('admin off')
    expect(prod).toContain('default_sni {$PUBLIC_HOST}')
    expect(prod).toContain('exclude http.log.error http.handlers.reverse_proxy')
    expect(prod).not.toMatch(/^\s*(http:\/\/|:80\b)/m)
    expect(prod).not.toMatch(/output\s+file/i)

    const apiBlockMatch = prod.match(/https:\/\/\{\$PUBLIC_HOST\}\s*\{([\s\S]*?)^\}/m)
    expect(apiBlockMatch).not.toBeNull()
    const apiBlock = apiBlockMatch?.[1] ?? ''
    expect(apiBlock).toContain('encode zstd gzip')
    expect(apiBlock).toContain('Strict-Transport-Security "max-age=31536000"')
    expect(apiBlock).toContain('X-Content-Type-Options "nosniff"')
    expect(apiBlock).toContain('Referrer-Policy "no-referrer"')
    expect(apiBlock).toContain('reverse_proxy 127.0.0.1:3000')

    const nodeBlockMatch = prod.match(/https:\/\/\{\$PUBLIC_HOST\}:3001\s*\{([\s\S]*?)^\}/m)
    expect(nodeBlockMatch).not.toBeNull()
    const nodeBlock = nodeBlockMatch?.[1] ?? ''
    expect(nodeBlock).toContain('encode zstd gzip')
    expect(nodeBlock).toContain('Strict-Transport-Security "max-age=31536000"')
    expect(nodeBlock).toContain('X-Content-Type-Options "nosniff"')
    expect(nodeBlock).toContain('Referrer-Policy "no-referrer"')
    expect(nodeBlock).toContain('reverse_proxy 127.0.0.1:3002')
  })
})
