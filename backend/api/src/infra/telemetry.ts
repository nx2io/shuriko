import { type Attributes, ROOT_CONTEXT, SpanKind, SpanStatusCode } from '@opentelemetry/api'
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http'
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http'
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http'
import { resourceFromAttributes } from '@opentelemetry/resources'
import { BatchLogRecordProcessor, LoggerProvider } from '@opentelemetry/sdk-logs'
import { MeterProvider, PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics'
import { BatchSpanProcessor, TracerProvider } from '@opentelemetry/sdk-trace'
import { describeError } from '@vpn/error-report'

import type { LogRecord } from '../shared/log'

const ENDPOINT = 'https://otel.instatus.com'
// Long enough that a count does not work as a log of single requests.
const METRICS_INTERVAL_MS = 5 * 60_000
const REPEAT_MS = 10 * 60_000
const MAX_ERRORS_PER_HOUR = 100

/** Routes only our own servers and monitors call. No other route is ever traced. */
const TRACED_ROUTES = new Set(['/healthz', '/v1/internal/nodes/heartbeat'])

/** Routes counted by name. Every other route, and any route added later, counts as `other`. */
const COUNTED_ROUTES = new Set([
  ...TRACED_ROUTES,
  '/v1/billing/plans',
  '/v1/billing/stripe/webhook',
  '/v1/billing/play/rtdn',
  '/v1/billing/app-store/notifications',
  '/v1/billing/revenuecat/webhook',
])

const LOG_MESSAGE = /^(?:redis|firestore)_[a-z_]{1,48}$/

export type Telemetry = {
  request(route: string | undefined, status: number, durationMs: number): void
  capture(error: unknown, options?: { fatal?: boolean }): void
  log(record: LogRecord): void
  flush(timeoutMs: number): Promise<void>
}

/**
 * Sends API health to Instatus. Returns `undefined` unless both the key and the site id are set.
 *
 * It uses the OpenTelemetry SDK directly because `@instatus/otel/node` always adds the host name,
 * machine id, and process details. The providers stay local, not global, so a library such as
 * Firestore cannot add its own spans.
 */
export function createTelemetry(
  env: Record<string, string | undefined>,
  options: { endpoint?: string; now?: () => number } = {},
): Telemetry | undefined {
  const apiKey = env.INSTATUS_API_KEY?.trim()
  const siteId = env.INSTATUS_SITE_ID?.trim()
  if (!apiKey || !siteId) return undefined

  const endpoint = options.endpoint ?? ENDPOINT
  const now = options.now ?? Date.now
  const headers = { Authorization: `Bearer ${apiKey}`, 'X-Instatus-Site-Id': siteId }
  const release = env.INSTATUS_RELEASE?.trim()
  const resource = resourceFromAttributes({
    'service.name': 'shuriko-api',
    ...(release ? { 'service.version': release } : {}),
  })

  const logs = new LoggerProvider({
    resource,
    processors: [
      new BatchLogRecordProcessor({
        exporter: new OTLPLogExporter({ url: `${endpoint}/v1/logs`, headers }),
      }),
    ],
  })
  const traces = new TracerProvider({
    resource,
    spanProcessors: [
      new BatchSpanProcessor({
        exporter: new OTLPTraceExporter({ url: `${endpoint}/v1/traces`, headers }),
      }),
    ],
  })
  const meters = new MeterProvider({
    resource,
    readers: [
      new PeriodicExportingMetricReader({
        exporter: new OTLPMetricExporter({ url: `${endpoint}/v1/metrics`, headers }),
        exportIntervalMillis: METRICS_INTERVAL_MS,
      }),
    ],
  })

  const logger = logs.getLogger('shuriko-api')
  const tracer = traces.getTracer('shuriko-api')
  const meter = meters.getMeter('shuriko-api')
  const requests = meter.createCounter('http.server.requests')
  const durations = meter.createHistogram('http.server.request.duration', { unit: 'ms' })
  meter
    .createObservableGauge('process.memory.usage', { unit: 'By' })
    .addCallback((result) => result.observe(process.memoryUsage().rss))
  meter
    .createObservableGauge('process.uptime', { unit: 's' })
    .addCallback((result) => result.observe(Math.round(process.uptime())))

  const lastSent = new Map<string, number>()
  let sentTimes: number[] = []

  function shouldSend(signature: string): boolean {
    const at = now()
    sentTimes = sentTimes.filter((time) => at - time < 60 * 60_000)
    for (const [key, time] of lastSent) {
      if (at - time >= REPEAT_MS) lastSent.delete(key)
    }
    if (lastSent.has(signature) || sentTimes.length >= MAX_ERRORS_PER_HOUR) return false
    lastSent.set(signature, at)
    sentTimes.push(at)
    return true
  }

  return {
    request(route, status, durationMs) {
      const attributes = {
        'http.route': route !== undefined && COUNTED_ROUTES.has(route) ? route : 'other',
        'http.response.status_class': `${Math.floor(status / 100)}xx`,
      }
      requests.add(1, attributes)
      durations.record(durationMs, attributes)
      if (route === undefined || !TRACED_ROUTES.has(route)) return
      const endTime = now()
      const span = tracer.startSpan(
        route,
        {
          kind: SpanKind.SERVER,
          startTime: endTime - durationMs,
          attributes: { 'http.route': route, 'http.response.status_code': status },
        },
        ROOT_CONTEXT,
      )
      if (status >= 500) {
        span.setStatus({ code: SpanStatusCode.ERROR })
      }
      span.end(endTime)
    },

    capture(error, { fatal = false } = {}) {
      const report = describeError(error)
      if (!shouldSend(report.stack)) return
      logger.emit({
        timestamp: now(),
        severityNumber: fatal ? 21 : 17,
        severityText: fatal ? 'FATAL' : 'ERROR',
        body: report.message ? `${report.type}: ${report.message}` : report.type,
        attributes: {
          'exception.type': report.type,
          'exception.message': report.message,
          'exception.stacktrace': report.stack,
          'exception.handled': !fatal,
          ...(report.code ? { 'error.code': report.code } : {}),
        },
        context: ROOT_CONTEXT,
      })
    },

    log(record) {
      if (!LOG_MESSAGE.test(record.msg)) return
      const failed = record.outcome === 'failed' || record.outcome === 'exhausted'
      const attributes: Attributes = {}
      for (const key of ['provider', 'operation', 'outcome', 'attempt', 'maxAttempts'] as const) {
        if (record[key] !== undefined) attributes[key] = record[key]
      }
      logger.emit({
        timestamp: now(),
        severityNumber: failed ? 13 : 9,
        severityText: failed ? 'WARN' : 'INFO',
        body: record.msg,
        attributes,
        context: ROOT_CONTEXT,
      })
    },

    async flush(timeoutMs) {
      const work = Promise.allSettled([
        logs.forceFlush(),
        traces.forceFlush(),
        meters.forceFlush(),
      ])
      await Promise.race([work, Bun.sleep(timeoutMs)])
    },
  }
}
