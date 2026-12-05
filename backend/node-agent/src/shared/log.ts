export type LogRecord = {
  msg: string
  route?: string
  status?: number
  durationMs?: number
  err?: string
}

export class Logger {
  readonly records: LogRecord[] = []

  constructor(
    private readonly sink: (line: string) => void = () => {},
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
    if (this.maxRecords > 0) {
      if (this.records.length >= this.maxRecords) {
        this.records.shift()
      }
      this.records.push(clean)
    }
    this.sink(JSON.stringify(clean))
  }

  text(): string {
    return this.records.map((record) => JSON.stringify(record)).join('\n')
  }
}
