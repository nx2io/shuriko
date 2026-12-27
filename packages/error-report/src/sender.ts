import { describeError } from './describe'

type Dsn = { endpoint: string; publicKey: string }

const REPEAT_MS = 10 * 60_000
const HOUR_MS = 60 * 60_000
const MAX_PER_HOUR = 30
const TIMEOUT_MS = 5_000
const TAG_VALUE = /^[\w.:/-]{1,64}$/

function parseDsn(dsn: string | undefined): Dsn | null {
  let url: URL
  try {
    url = new URL(dsn?.trim() ?? '')
  } catch {
    return null
  }
  const loopback = url.hostname === '127.0.0.1'
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) return null
  const parts = url.pathname.split('/').filter(Boolean)
  const project = parts.pop()
  if (!project || !/^\d+$/.test(project) || !/^[0-9a-f]{36}$/i.test(url.username)) return null
  const prefix = parts.length > 0 ? `/${parts.join('/')}` : ''
  return {
    endpoint: `${url.origin}${prefix}/api/${project}/envelope/`,
    publicKey: url.username,
  }
}

export function isInstatusDsn(dsn: string | undefined): boolean {
  return parseDsn(dsn) !== null
}

export type ErrorSender = {
  capture(error: unknown, options?: { fatal?: boolean }): void
  /** Waits for reports on their way out, for at most `timeoutMs`. */
  flush(timeoutMs?: number): Promise<void>
}

/**
 * Sends the error type, code, and stack frames to an Instatus DSN. The message stays here unless
 * `sendMessage` is set: on a VPN server it could name a peer in a way no filter can recognise.
 * Returns `null` when no valid DSN is set.
 */
export function createErrorSender(options: {
  dsn: string | undefined
  service: string
  release?: string
  tags?: Record<string, string>
  platform?: 'node' | 'javascript'
  /** Sends the filtered message too. Off by default. */
  sendMessage?: boolean
  fetch?: (url: string, init: RequestInit) => Promise<unknown>
  now?: () => number
}): ErrorSender | null {
  const dsn = parseDsn(options.dsn)
  if (!dsn) return null
  const send = options.fetch ?? ((url: string, init: RequestInit) => fetch(url, init))
  const now = options.now ?? Date.now
  const lastSent = new Map<string, number>()
  const pending = new Set<Promise<unknown>>()
  let sentTimes: number[] = []

  const tags: Record<string, string> = { service: options.service }
  for (const [key, value] of Object.entries(options.tags ?? {})) {
    if (TAG_VALUE.test(value)) tags[key] = value
  }

  function allowed(signature: string): boolean {
    const at = now()
    sentTimes = sentTimes.filter((time) => at - time < HOUR_MS)
    for (const [key, time] of lastSent) {
      if (at - time >= REPEAT_MS) lastSent.delete(key)
    }
    if (lastSent.has(signature) || sentTimes.length >= MAX_PER_HOUR) return false
    lastSent.set(signature, at)
    sentTimes.push(at)
    return true
  }

  return {
    capture(error, { fatal = false } = {}) {
      const report = describeError(error)
      if (!allowed(`${report.type}|${JSON.stringify(report.frames)}`)) return
      const eventId = crypto.randomUUID().replaceAll('-', '')
      const event = {
        event_id: eventId,
        timestamp: Math.floor(now() / 1000),
        platform: options.platform ?? 'node',
        level: fatal ? 'fatal' : 'error',
        ...(options.release ? { release: options.release } : {}),
        tags: { ...tags, ...(report.code ? { code: report.code } : {}) },
        exception: {
          values: [
            {
              type: report.type,
              value: options.sendMessage ? report.message : 'Message not sent',
              mechanism: { type: 'generic', handled: !fatal },
              stacktrace: {
                // Sentry's format lists the oldest call first.
                frames: [...report.frames].reverse().map((frame) => ({
                  function: frame.function,
                  filename: frame.file,
                  lineno: frame.line,
                  colno: frame.column,
                  in_app: !frame.file.includes('node_modules'),
                })),
              },
            },
          ],
        },
      }
      const request = send(dsn.endpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-sentry-envelope',
          'x-sentry-auth': `Sentry sentry_version=7, sentry_client=shuriko/1.0, sentry_key=${dsn.publicKey}`,
        },
        body: `${JSON.stringify({ event_id: eventId })}\n{"type":"event"}\n${JSON.stringify(event)}\n`,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }).catch(() => undefined)
      pending.add(request)
      void request.finally(() => pending.delete(request))
    },
    async flush(timeoutMs = 2_000) {
      await Promise.race([Promise.all([...pending]), new Promise((done) => setTimeout(done, timeoutMs))])
    },
  }
}
