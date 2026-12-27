export type LogRecord = {
  msg: string
  route?: string
  status?: number
  durationMs?: number
  err?: string
  provider?: string
  operation?: string
  outcome?: string
  attempt?: number
  maxAttempts?: number
}

export type LogSink = (line: string, record: LogRecord) => void

/**
 * Request logs keep an allowlist of fields. Bodies, emails, tokens, and IPs never enter. Billing
 * and infrastructure reconnect lines may add a short provider, operation, outcome, and attempt
 * count.
 */
export class Logger {
  readonly records: LogRecord[] = []

  constructor(
    private readonly sink: LogSink = () => {},
    private readonly maxRecords = 250,
  ) {}

  info(record: LogRecord) {
    const clean: LogRecord = { msg: record.msg }
    if (record.route !== undefined) {
      clean.route = record.route
    }
    if (record.status !== undefined) {
      clean.status = record.status
    }
    if (record.durationMs !== undefined) {
      clean.durationMs = record.durationMs
    }
    if (record.err !== undefined) {
      clean.err = record.err.slice(0, 80)
    }
    const provider = shortLabel(record.provider)
    const operation = shortLabel(record.operation)
    const outcome = shortLabel(record.outcome)
    if (provider) {
      clean.provider = provider
    }
    if (operation) {
      clean.operation = operation
    }
    if (outcome) {
      clean.outcome = outcome
    }
    if (
      typeof record.attempt === 'number' &&
      Number.isInteger(record.attempt) &&
      record.attempt > 0
    ) {
      clean.attempt = record.attempt
    }
    if (
      typeof record.maxAttempts === 'number' &&
      Number.isInteger(record.maxAttempts) &&
      record.maxAttempts > 0
    ) {
      clean.maxAttempts = record.maxAttempts
    }
    if (this.maxRecords > 0) {
      if (this.records.length >= this.maxRecords) {
        this.records.shift()
      }
      this.records.push(clean)
    }
    this.sink(JSON.stringify(clean), clean)
  }

  text(): string {
    return this.records.map((record) => JSON.stringify(record)).join('\n')
  }
}

function shortLabel(value: string | undefined): string | undefined {
  if (!value || !/^[a-z0-9_]{1,32}$/.test(value)) {
    return undefined
  }
  return value
}

export function routeTemplate(pathname: string): string {
  return pathname
    .replace(/\/[0-9a-f]{16,}(?=\/|$)/gi, '/:id')
    .replace(/\/[A-Za-z0-9_-]{20,}(?=\/|$)/g, '/:id')
}
