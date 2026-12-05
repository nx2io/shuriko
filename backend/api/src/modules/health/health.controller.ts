import { timingSafeEqual } from 'node:crypto'

import type { ApiDeps } from '../../deps'

function hasValidMetricsToken(request: Request, expectedSecret: string): boolean {
  const auth = request.headers.get('authorization')
  if (!auth || !auth.startsWith('Bearer ')) {
    return false
  }
  const provided = Buffer.from(auth.slice('Bearer '.length))
  const expected = Buffer.from(expectedSecret)
  if (provided.length !== expected.length || expected.length === 0) {
    return false
  }
  return timingSafeEqual(provided, expected)
}

export function healthController(deps: ApiDeps) {
  return {
    live() {
      return { ok: true }
    },
    metrics(request?: Request) {
      if (
        deps.config.appEnv === 'production' &&
        (!request || !hasValidMetricsToken(request, deps.config.nodeSecret))
      ) {
        return new Response(JSON.stringify({ error: 'unauthorized' }), {
          status: 401,
          headers: { 'content-type': 'application/json' },
        })
      }
      return new Response(deps.metrics.text(), {
        headers: { 'content-type': 'text/plain; version=0.0.4' },
      })
    },
  }
}
