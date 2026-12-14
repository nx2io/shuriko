import { describe, expect, test } from 'bun:test'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

import { REPO_ROOT, readInfraFile } from '../../test-helpers'

function extractCopySources(dockerfile: string): string[] {
  const sources: string[] = []
  for (const rawLine of dockerfile.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line.startsWith('COPY ')) continue
    if (line.includes('--from=')) continue
    const tokens = line.slice('COPY '.length).trim().split(/\s+/)
    if (tokens.length < 2) continue
    // Last token is destination; all preceding tokens are repo-relative sources
    for (const src of tokens.slice(0, -1)) {
      sources.push(src)
    }
  }
  return sources
}

describe('Dockerfiles', () => {
  const dockerfileNames = [
    'api.Dockerfile',
    'landing.Dockerfile',
    'node.Dockerfile',
    'unbound.Dockerfile',
  ]

  test('every non-stage COPY source path in all Dockerfiles exists in the repository', () => {
    for (const name of dockerfileNames) {
      const content = readInfraFile(`docker/dockerfiles/${name}`)
      const sources = extractCopySources(content)
      for (const src of sources) {
        const abs = resolve(REPO_ROOT, src)
        expect(existsSync(abs), `${name}: missing COPY source '${src}'`).toBe(true)
      }
    }
  })

  test('api.Dockerfile uses frozen lockfile, exposes 3000, and runs backend/api entrypoint', () => {
    const content = readInfraFile('docker/dockerfiles/api.Dockerfile')
    expect(content).toContain('FROM oven/bun:')
    expect(content).toContain('RUN bun install --frozen-lockfile')
    expect(content).toContain('WORKDIR /app/backend/api')
    expect(content).toContain('EXPOSE 3000')
    expect(content).toContain('CMD ["bun", "run", "src/index.ts"]')
  })

  test('landing.Dockerfile uses multi-stage production build with frozen lockfile and exposes 4100', () => {
    const content = readInfraFile('docker/dockerfiles/landing.Dockerfile')
    expect(content).toContain('AS builder')
    expect(content).toContain('RUN NODE_ENV=production bun run build')
    expect(content).toContain('RUN bun install --production --frozen-lockfile')
    expect(content).toContain('COPY --from=builder /app/web/landing/public public')
    expect(content).toContain('EXPOSE 4100')
    expect(content).toContain('CMD ["bun", "server.ts"]')
  })

  test('node.Dockerfile installs wireguard-tools/iproute2, cleans apt lists, and sets /entrypoint.sh', () => {
    const content = readInfraFile('docker/dockerfiles/node.Dockerfile')
    expect(content).toContain('wireguard-tools iproute2')
    expect(content).toContain('rm -rf /var/lib/apt/lists/*')
    expect(content).toContain('RUN bun install --frozen-lockfile && chmod +x /entrypoint.sh')
    expect(content).toContain('WORKDIR /app/backend/node-agent')
    expect(content).toContain('EXPOSE 3001')
    expect(content).toContain('ENTRYPOINT ["/entrypoint.sh"]')
  })

  test('unbound.Dockerfile drops root to USER unbound and runs unbound foreground daemon', () => {
    const content = readInfraFile('docker/dockerfiles/unbound.Dockerfile')
    expect(content).toContain('FROM alpine:')
    expect(content).toContain('apk add --no-cache unbound')
    expect(content).toContain('USER unbound')
    expect(content).toContain('EXPOSE 53/udp 53/tcp')
    expect(content).toContain('ENTRYPOINT ["unbound", "-d", "-c", "/etc/unbound/unbound.conf"]')
  })
})
