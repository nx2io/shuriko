import { Logger } from '../shared/log'
import type { Kv, RedeemOnceOutcome } from './store'

export type RedisClient = {
  send(command: string, args: string[]): Promise<unknown>
  close?: () => void
  onclose?: ((error?: unknown) => void) | null
  onconnect?: (() => void) | null
}

export type RedisKvOptions = {
  log?: Logger
  createClient?: (url: string) => RedisClient
  /** Base delay in ms for exponential backoff retries after the first immediate reconnect. */
  baseDelayMs?: number
  /** Number of exponential backoff retry attempts after the 1 immediate reconnect (default: 5). */
  maxBackoffRetries?: number
}

const DEFAULT_BASE_DELAY_MS = 100
const DEFAULT_MAX_BACKOFF_RETRIES = 5

function errorSummary(error: unknown): string {
  if (error instanceof Error) {
    return error.message || error.name
  }
  return String(error ?? 'unknown_error')
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve()
  }
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export class RedisKv implements Kv {
  private client: RedisClient
  private closed = false
  private readonly log: Logger
  private readonly createClient: (url: string) => RedisClient
  private readonly baseDelayMs: number
  private readonly maxBackoffRetries: number

  constructor(
    private readonly url: string,
    options: RedisKvOptions = {},
  ) {
    this.log = options.log ?? new Logger((line) => console.log(line))
    this.createClient = options.createClient ?? ((targetUrl) => new Bun.RedisClient(targetUrl))
    this.baseDelayMs = options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS
    this.maxBackoffRetries = options.maxBackoffRetries ?? DEFAULT_MAX_BACKOFF_RETRIES
    this.client = this.attachClient()
  }

  private attachClient(): RedisClient {
    const client = this.createClient(this.url)
    this.closed = false
    try {
      client.onclose = (err?: unknown) => {
        this.closed = true
        this.log.info({
          msg: 'redis_connection_closed',
          provider: 'redis',
          outcome: 'closed',
          err: err ? errorSummary(err) : 'socket_closed',
        })
      }
      client.onconnect = () => {
        this.closed = false
      }
    } catch {
      // Some custom or mock RedisClient implementations may not expose mutable callbacks.
    }
    return client
  }

  private recreateClient(): void {
    try {
      this.client.close?.()
    } catch {
      // Ignore close errors on an already-closed socket.
    }
    this.client = this.attachClient()
  }

  private async sendWithReconnect(
    operation: string,
    command: string,
    args: string[],
  ): Promise<unknown> {
    const totalReconnectAttempts = 1 + this.maxBackoffRetries

    if (this.closed) {
      this.log.info({
        msg: 'redis_proactive_reconnect',
        provider: 'redis',
        operation,
        outcome: 'reconnecting',
        attempt: 1,
        maxAttempts: totalReconnectAttempts,
      })
      this.recreateClient()
    }

    try {
      return await this.client.send(command, args)
    } catch (initialError) {
      let lastError: unknown = initialError
      this.log.info({
        msg: 'redis_connection_lost',
        provider: 'redis',
        operation,
        outcome: 'failed',
        err: errorSummary(initialError),
      })

      // 1 immediate reconnect (attempt 1, 0ms delay) + up to maxBackoffRetries with exponential backoff
      for (let attempt = 1; attempt <= totalReconnectAttempts; attempt++) {
        const delayMs = attempt === 1 ? 0 : this.baseDelayMs * 2 ** (attempt - 2)
        if (delayMs > 0) {
          await sleep(delayMs)
        }

        this.log.info({
          msg: 'redis_reconnect_attempt',
          provider: 'redis',
          operation,
          outcome: 'reconnecting',
          attempt,
          maxAttempts: totalReconnectAttempts,
          err: errorSummary(lastError),
        })

        try {
          this.recreateClient()
          const result = await this.client.send(command, args)
          this.log.info({
            msg: 'redis_reconnected',
            provider: 'redis',
            operation,
            outcome: 'recovered',
            attempt,
            maxAttempts: totalReconnectAttempts,
          })
          return result
        } catch (retryError) {
          lastError = retryError
          this.log.info({
            msg: 'redis_reconnect_attempt_failed',
            provider: 'redis',
            operation,
            outcome: 'failed',
            attempt,
            maxAttempts: totalReconnectAttempts,
            err: errorSummary(retryError),
          })
        }
      }

      this.log.info({
        msg: 'redis_reconnect_exhausted',
        provider: 'redis',
        operation,
        outcome: 'exhausted',
        attempt: totalReconnectAttempts,
        maxAttempts: totalReconnectAttempts,
        err: errorSummary(lastError),
      })
      throw lastError
    }
  }

  async get(key: string): Promise<string | null> {
    const value = await this.sendWithReconnect('get', 'GET', [key])
    return typeof value === 'string' ? value : null
  }

  async getDelIfFieldEquals(key: string, field: string, expected: string): Promise<string | null> {
    const script =
      "local v = redis.call('GET', KEYS[1]); if not v then return nil end; local ok, d = pcall(cjson.decode, v); if not ok or type(d) ~= 'table' or d[ARGV[1]] ~= ARGV[2] then return nil end; redis.call('DEL', KEYS[1]); return v"
    const value = await this.sendWithReconnect('get_del_if_field_equals', 'EVAL', [
      script,
      '1',
      key,
      field,
      expected,
    ])
    return typeof value === 'string' ? value : null
  }

  async set(key: string, value: string, ttlSeconds: number): Promise<void> {
    await this.sendWithReconnect('set', 'SET', [key, value, 'EX', String(ttlSeconds)])
  }

  async setIfAbsent(key: string, value: string, ttlSeconds: number): Promise<boolean> {
    const result = await this.sendWithReconnect('set_nx', 'SET', [
      key,
      value,
      'EX',
      String(ttlSeconds),
      'NX',
    ])
    return result === 'OK'
  }

  async redeemOnce(
    key: string,
    redemptionId: string,
    ttlSeconds: number,
    nowMs: number,
    retryWindowMs: number,
  ): Promise<RedeemOnceOutcome> {
    const script = [
      "local existing = redis.call('GET', KEYS[1])",
      'if not existing then',
      '  local retryUntil = tonumber(ARGV[3]) + tonumber(ARGV[4])',
      "  redis.call('SET', KEYS[1], ARGV[1] .. ':' .. tostring(retryUntil), 'EX', tonumber(ARGV[2]))",
      "  return 'admitted'",
      'end',
      "local sep = string.find(existing, ':', 1, true)",
      'if sep then',
      '  local storedId = string.sub(existing, 1, sep - 1)',
      '  local retryUntil = tonumber(string.sub(existing, sep + 1)) or 0',
      '  if storedId == ARGV[1] and tonumber(ARGV[3]) <= retryUntil then',
      "    return 'idempotent_retry'",
      '  end',
      'end',
      "return 'replayed'",
    ].join('\n')
    const reply = await this.sendWithReconnect('redeem_once', 'EVAL', [
      script,
      '1',
      key,
      redemptionId,
      String(ttlSeconds),
      String(nowMs),
      String(retryWindowMs),
    ])
    if (reply === 'admitted' || reply === 'idempotent_retry') {
      return reply
    }
    return 'replayed'
  }

  async del(key: string): Promise<void> {
    await this.sendWithReconnect('del', 'DEL', [key])
  }

  async incr(key: string, ttlSeconds: number): Promise<number> {
    return this.incrBy(key, 1, ttlSeconds)
  }

  async incrBy(key: string, delta: number, ttlSeconds: number): Promise<number> {
    const script =
      "local v = redis.call('INCRBY', KEYS[1], tonumber(ARGV[1])); if v == tonumber(ARGV[1]) then redis.call('EXPIRE', KEYS[1], tonumber(ARGV[2])) end; return v"
    const next = Number(
      await this.sendWithReconnect('incr_by', 'EVAL', [
        script,
        '1',
        key,
        String(delta),
        String(ttlSeconds),
      ]),
    )
    return next
  }

  async sadd(key: string, member: string, ttlSeconds: number): Promise<void> {
    await this.sendWithReconnect('sadd', 'SADD', [key, member])
    await this.sendWithReconnect('expire', 'EXPIRE', [key, String(ttlSeconds)])
  }

  async smembers(key: string): Promise<string[]> {
    const value = await this.sendWithReconnect('smembers', 'SMEMBERS', [key])
    return Array.isArray(value) ? value.map(String) : []
  }

  async srem(key: string, member: string): Promise<void> {
    await this.sendWithReconnect('srem', 'SREM', [key, member])
  }

  async keys(prefix: string): Promise<string[]> {
    const found = new Set<string>()
    let cursor = '0'
    do {
      const reply = await this.sendWithReconnect('scan', 'SCAN', [
        cursor,
        'MATCH',
        `${prefix}*`,
        'COUNT',
        '200',
      ])
      if (!Array.isArray(reply) || reply.length < 2) {
        break
      }
      cursor = String(reply[0] ?? '0')
      const batch = reply[1]
      if (Array.isArray(batch)) {
        for (const key of batch) {
          found.add(String(key))
        }
      }
    } while (cursor !== '0')
    return [...found]
  }

  async values(): Promise<string[]> {
    const keys = await this.keys('')
    const values: string[] = []
    for (const key of keys) {
      const value = await this.get(key)
      if (value !== null) {
        values.push(value)
      }
    }
    return values
  }
}
