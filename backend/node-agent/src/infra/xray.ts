import * as http2 from 'node:http2'

export type XrayUserTraffic = {
  uplink: number
  downlink: number
}

export interface XrayDriver {
  addVlessUser(email: string, uuid: string, flow?: 'xtls-rprx-vision'): Promise<void>
  removeVlessUser(email: string): Promise<void>
  queryUserTraffic(): Promise<Map<string, XrayUserTraffic>>
  isHealthy(): Promise<boolean>
}

/**
 * In-memory Xray driver for unit/integration tests and WireGuard-only dev nodes.
 */
export class MemoryXrayDriver implements XrayDriver {
  readonly users = new Map<string, { uuid: string; flow: string }>()
  readonly traffic = new Map<string, XrayUserTraffic>()
  healthy = true

  async addVlessUser(
    email: string,
    uuid: string,
    flow: 'xtls-rprx-vision' = 'xtls-rprx-vision',
  ): Promise<void> {
    if (!this.healthy) {
      throw new Error('xray_unavailable')
    }
    this.users.set(email, { uuid, flow })
  }

  async removeVlessUser(email: string): Promise<void> {
    this.users.delete(email)
    this.traffic.delete(email)
  }

  async queryUserTraffic(): Promise<Map<string, XrayUserTraffic>> {
    if (!this.healthy) {
      throw new Error('xray_unavailable')
    }
    const copy = new Map<string, XrayUserTraffic>()
    for (const [email, stat] of this.traffic) {
      copy.set(email, { ...stat })
    }
    return copy
  }

  async isHealthy(): Promise<boolean> {
    return this.healthy
  }

  setTraffic(email: string, uplink: number, downlink: number) {
    this.traffic.set(email, { uplink, downlink })
  }
}

// ---------------------------------------------------------------------------
// Minimal Protobuf3 + gRPC-over-HTTP/2 codec for Xray-core HandlerService &
// StatsService (verified against XTLS/Xray-core proto definitions).
// ---------------------------------------------------------------------------

function encodeVarint(value: number | bigint): Uint8Array {
  let v = typeof value === 'bigint' ? value : BigInt(value)
  if (v < 0n) {
    v = BigInt.asUintN(64, v)
  }
  const out: number[] = []
  while (v >= 0x80n) {
    out.push(Number((v & 0x7fn) | 0x80n))
    v >>= 7n
  }
  out.push(Number(v))
  return new Uint8Array(out)
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  let total = 0
  for (const part of parts) {
    total += part.length
  }
  const out = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

function encodeTag(fieldNumber: number, wireType: number): Uint8Array {
  return encodeVarint((fieldNumber << 3) | wireType)
}

function encodeBytesField(fieldNumber: number, data: Uint8Array): Uint8Array {
  if (data.length === 0) {
    return new Uint8Array(0)
  }
  return concatBytes([encodeTag(fieldNumber, 2), encodeVarint(data.length), data])
}

function encodeStringField(fieldNumber: number, value: string): Uint8Array {
  if (!value) {
    return new Uint8Array(0)
  }
  return encodeBytesField(fieldNumber, new TextEncoder().encode(value))
}

function encodeVarintField(fieldNumber: number, value: number): Uint8Array {
  if (!value) {
    return new Uint8Array(0)
  }
  return concatBytes([encodeTag(fieldNumber, 0), encodeVarint(value)])
}

function encodeTypedMessage(typeName: string, payload: Uint8Array): Uint8Array {
  return concatBytes([encodeStringField(1, typeName), encodeBytesField(2, payload)])
}

/**
 * Encodes `xray.app.proxyman.command.AlterInboundRequest` with `AddUserOperation` for a VLESS
 * account (`xray.proxy.vless.Account` with `flow: "xtls-rprx-vision"`, `encryption: "none"`).
 */
export function encodeAddVlessUserRequest(
  inboundTag: string,
  email: string,
  uuid: string,
  flow: 'xtls-rprx-vision' = 'xtls-rprx-vision',
  level = 0,
): Uint8Array {
  const vlessAccount = concatBytes([
    encodeStringField(1, uuid),
    encodeStringField(2, flow),
    encodeStringField(3, 'none'),
  ])
  const typedAccount = encodeTypedMessage('xray.proxy.vless.Account', vlessAccount)
  const user = concatBytes([
    encodeVarintField(1, level),
    encodeStringField(2, email),
    encodeBytesField(3, typedAccount),
  ])
  const addUserOp = encodeBytesField(1, user)
  const typedOp = encodeTypedMessage('xray.app.proxyman.command.AddUserOperation', addUserOp)
  return concatBytes([encodeStringField(1, inboundTag), encodeBytesField(2, typedOp)])
}

/**
 * Encodes `xray.app.proxyman.command.AlterInboundRequest` with `RemoveUserOperation`.
 */
export function encodeRemoveUserRequest(inboundTag: string, email: string): Uint8Array {
  const removeOp = encodeStringField(1, email)
  const typedOp = encodeTypedMessage('xray.app.proxyman.command.RemoveUserOperation', removeOp)
  return concatBytes([encodeStringField(1, inboundTag), encodeBytesField(2, typedOp)])
}

/**
 * Encodes `xray.app.proxyman.command.GetInboundUserRequest` (used by `GetInboundUsersCount`).
 */
export function encodeGetInboundUsersCountRequest(inboundTag: string): Uint8Array {
  return encodeStringField(1, inboundTag)
}

/**
 * Encodes `xray.app.stats.command.QueryStatsRequest`.
 */
export function encodeQueryStatsRequest(pattern: string, reset = false): Uint8Array {
  return concatBytes([encodeStringField(1, pattern), encodeVarintField(2, reset ? 1 : 0)])
}

function readVarint(buf: Uint8Array, offset: number): { value: bigint; next: number } {
  let result = 0n
  let shift = 0n
  let pos = offset
  while (pos < buf.length) {
    const byte = buf[pos]
    pos += 1
    result |= BigInt(byte & 0x7f) << shift
    if ((byte & 0x80) === 0) {
      return { value: result, next: pos }
    }
    shift += 7n
    if (shift > 70n) {
      throw new Error('protobuf varint overflow')
    }
  }
  throw new Error('truncated protobuf varint')
}

function decodeStatMessage(buf: Uint8Array): { name: string; value: number } {
  let name = ''
  let value = 0
  let pos = 0
  while (pos < buf.length) {
    const tag = readVarint(buf, pos)
    pos = tag.next
    const fieldNumber = Number(tag.value >> 3n)
    const wireType = Number(tag.value & 7n)
    if (wireType === 2) {
      const len = readVarint(buf, pos)
      pos = len.next
      const slice = buf.subarray(pos, pos + Number(len.value))
      pos += Number(len.value)
      if (fieldNumber === 1) {
        name = new TextDecoder().decode(slice)
      }
    } else if (wireType === 0) {
      const val = readVarint(buf, pos)
      pos = val.next
      if (fieldNumber === 2) {
        value = Number(val.value)
      }
    } else if (wireType === 5) {
      pos += 4
    } else if (wireType === 1) {
      pos += 8
    } else {
      throw new Error(`unsupported protobuf wire type ${wireType}`)
    }
  }
  return { name, value }
}

/**
 * Decodes `xray.app.stats.command.QueryStatsResponse` into per-user uplink/downlink byte counters.
 */
export function decodeQueryStatsResponse(buf: Uint8Array): Map<string, XrayUserTraffic> {
  const result = new Map<string, XrayUserTraffic>()
  let pos = 0
  while (pos < buf.length) {
    const tag = readVarint(buf, pos)
    pos = tag.next
    const fieldNumber = Number(tag.value >> 3n)
    const wireType = Number(tag.value & 7n)
    if (wireType === 2) {
      const len = readVarint(buf, pos)
      pos = len.next
      const slice = buf.subarray(pos, pos + Number(len.value))
      pos += Number(len.value)
      if (fieldNumber === 1) {
        const stat = decodeStatMessage(slice)
        // Expected format: user>>><email>>>>traffic>>>uplink|downlink
        const parts = stat.name.split('>>>')
        if (parts.length === 4 && parts[0] === 'user' && parts[2] === 'traffic') {
          const email = parts[1]
          const dir = parts[3]
          const entry = result.get(email) ?? { uplink: 0, downlink: 0 }
          if (dir === 'uplink') {
            entry.uplink = stat.value
          } else if (dir === 'downlink') {
            entry.downlink = stat.value
          }
          result.set(email, entry)
        }
      }
    } else if (wireType === 0) {
      pos = readVarint(buf, pos).next
    } else if (wireType === 5) {
      pos += 4
    } else if (wireType === 1) {
      pos += 8
    } else {
      break
    }
  }
  return result
}

export function frameGrpcMessage(payload: Uint8Array): Uint8Array {
  const frame = new Uint8Array(5 + payload.length)
  frame[0] = 0 // uncompressed
  const view = new DataView(frame.buffer)
  view.setUint32(1, payload.length, false)
  frame.set(payload, 5)
  return frame
}

export function unframeGrpcMessage(frame: Uint8Array): Uint8Array {
  if (frame.length < 5) {
    return new Uint8Array(0)
  }
  const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength)
  const length = view.getUint32(1, false)
  if (5 + length > frame.length) {
    throw new Error('truncated gRPC response frame')
  }
  return frame.subarray(5, 5 + length)
}

function assertLoopbackEndpoint(address: string): string {
  const normalized = address.trim()
  const url = normalized.startsWith('http://') ? normalized : `http://${normalized}`
  const parsed = new URL(url)
  const host = parsed.hostname.replace(/^\[|\]$/g, '')
  if (host !== '127.0.0.1' && host !== '::1' && host !== 'localhost') {
    throw new Error('Xray gRPC API endpoint must be loopback-only')
  }
  return parsed.origin
}

/**
 * Pure HTTP/2 gRPC driver for a local Xray-core instance (`127.0.0.1:10085`).
 * Adds and removes temporary VLESS + REALITY (`xtls-rprx-vision`) users live in RAM
 * without restarting Xray or writing any credentials to disk.
 */
export class XrayGrpcDriver implements XrayDriver {
  private readonly origin: string
  private readonly inboundTag: string
  private readonly timeoutMs: number

  constructor(options: { endpoint: string; inboundTag?: string; timeoutMs?: number }) {
    this.origin = assertLoopbackEndpoint(options.endpoint)
    this.inboundTag = options.inboundTag ?? 'vless-reality-in'
    this.timeoutMs = options.timeoutMs ?? 5_000
  }

  async addVlessUser(
    email: string,
    uuid: string,
    flow: 'xtls-rprx-vision' = 'xtls-rprx-vision',
  ): Promise<void> {
    const payload = encodeAddVlessUserRequest(this.inboundTag, email, uuid, flow)
    await this.unaryCall('/xray.app.proxyman.command.HandlerService/AlterInbound', payload)
  }

  async removeVlessUser(email: string): Promise<void> {
    const payload = encodeRemoveUserRequest(this.inboundTag, email)
    try {
      await this.unaryCall('/xray.app.proxyman.command.HandlerService/AlterInbound', payload)
    } catch (err) {
      const msg = err instanceof Error ? err.message : ''
      // Removing an already-removed user is idempotent
      if (msg.includes('not found') || msg.includes('User')) {
        return
      }
      throw err
    }
  }

  async queryUserTraffic(): Promise<Map<string, XrayUserTraffic>> {
    const payload = encodeQueryStatsRequest('user>>>', false)
    const response = await this.unaryCall('/xray.app.stats.command.StatsService/QueryStats', payload)
    return decodeQueryStatsResponse(response)
  }

  async isHealthy(): Promise<boolean> {
    try {
      const payload = encodeGetInboundUsersCountRequest(this.inboundTag)
      await this.unaryCall(
        '/xray.app.proxyman.command.HandlerService/GetInboundUsersCount',
        payload,
      )
      return true
    } catch {
      return false
    }
  }

  private unaryCall(path: string, payload: Uint8Array): Promise<Uint8Array> {
    return new Promise((resolve, reject) => {
      const client = http2.connect(this.origin)
      let settled = false
      const finish = (fn: () => void) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        try {
          client.close()
        } catch {
          // ignore close errors
        }
        fn()
      }
      const timer = setTimeout(() => {
        finish(() => reject(new Error(`xray gRPC timeout on ${path}`)))
      }, this.timeoutMs)

      client.on('error', (err) => {
        finish(() => reject(err))
      })

      const req = client.request({
        ':method': 'POST',
        ':path': path,
        'content-type': 'application/grpc',
        te: 'trailers',
      })

      const chunks: Uint8Array[] = []
      let grpcStatus: string | undefined
      let grpcMessage: string | undefined

      req.on('response', (headers) => {
        if (headers['grpc-status'] !== undefined) {
          grpcStatus = String(headers['grpc-status'])
        }
        if (headers['grpc-message'] !== undefined) {
          grpcMessage = decodeURIComponent(String(headers['grpc-message']))
        }
      })

      req.on('trailers', (trailers) => {
        if (trailers['grpc-status'] !== undefined) {
          grpcStatus = String(trailers['grpc-status'])
        }
        if (trailers['grpc-message'] !== undefined) {
          grpcMessage = decodeURIComponent(String(trailers['grpc-message']))
        }
      })

      req.on('data', (chunk: Buffer) => {
        chunks.push(new Uint8Array(chunk))
      })

      req.on('error', (err) => {
        finish(() => reject(err))
      })

      req.on('end', () => {
        finish(() => {
          if (grpcStatus !== undefined && grpcStatus !== '0') {
            reject(new Error(`xray gRPC error ${grpcStatus}: ${grpcMessage ?? 'unknown'}`))
            return
          }
          try {
            const raw = concatBytes(chunks)
            resolve(unframeGrpcMessage(raw))
          } catch (err) {
            reject(err)
          }
        })
      })

      req.end(frameGrpcMessage(payload))
    })
  }
}
