import { timingSafeEqual } from 'node:crypto'

import { Elysia } from 'elysia'

import type { PeerSession } from '../session/session.service'

export function healthRouter(
  sessions: Map<string, PeerSession>,
  nodeId: string,
  region: string,
  metricsToken?: string,
) {
  const id = label(nodeId)
  const place = label(region)
  return new Elysia()
    .get('/healthz', () => ({ ok: true }))
    .get('/metrics', ({ request, set }) => {
      if (!isAuthorized(request.headers.get('authorization'), metricsToken)) {
        set.status = 401
        return { error: 'unauthorized' }
      }
      const body = `# HELP wireguard_peers Active peers in memory\n# TYPE wireguard_peers gauge\nwireguard_peers{node_id="${id}",region="${place}"} ${sessions.size}\n`
      return new Response(body, {
        headers: { 'content-type': 'text/plain; version=0.0.4' },
      })
    })
}

function isAuthorized(authHeader: string | null, expected?: string): boolean {
  if (!expected || !authHeader?.startsWith('Bearer ')) {
    return false
  }
  const supplied = authHeader.slice('Bearer '.length).trim()
  const a = Buffer.from(supplied)
  const b = Buffer.from(expected)
  if (a.length !== b.length) {
    timingSafeEqual(a, a)
    return false
  }
  return timingSafeEqual(a, b)
}

function label(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')
}
