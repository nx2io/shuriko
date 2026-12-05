import { Elysia, t } from 'elysia'

import type { ApiDeps } from '../../deps'
import { healthController } from './health.controller'

export const healthResponseSchema = t.NoValidate(
  t.Object(
    {
      ok: t.Boolean({ description: 'True when the control plane process is healthy' }),
    },
    { description: 'Process is up' },
  ),
)

export const metricsResponseSchema = t.NoValidate(
  t.String({
    description: 'Prometheus text exposition format (text/plain; version=0.0.4)',
  }),
)

export function healthRouter(deps: ApiDeps) {
  const health = healthController(deps)
  return new Elysia({ normalize: false })
    .get('/healthz', () => health.live(), {
      detail: {
        tags: ['Health'],
        operationId: 'health',
        summary: 'Health check',
        description: 'Liveness probe returning { ok: true } when the API process is up.',
      },
      response: {
        200: healthResponseSchema,
      },
    })
    .get('/metrics', ({ request }) => health.metrics(request), {
      detail: {
        tags: ['Health'],
        operationId: 'metrics',
        summary: 'Prometheus metrics',
        description:
          'Returns request and billing event counters in Prometheus text format (Bearer auth required in production).',
      },
      response: {
        200: metricsResponseSchema,
      },
    })
}
