import { describe, expect, test } from 'bun:test'
import * as http2 from 'node:http2'

import {
  decodeQueryStatsResponse,
  encodeAddVlessUserRequest,
  encodeGetInboundUsersCountRequest,
  encodeQueryStatsRequest,
  encodeRemoveUserRequest,
  frameGrpcMessage,
  MemoryXrayDriver,
  unframeGrpcMessage,
  XrayGrpcDriver,
} from './xray'

function encodeStatMsg(name: string, value: number): Uint8Array {
  const nameBytes = new TextEncoder().encode(name)
  const valBytes: number[] = []
  let v = value
  while (v >= 0x80) {
    valBytes.push((v & 0x7f) | 0x80)
    v >>= 7
  }
  valBytes.push(v)
  return new Uint8Array([0x0a, nameBytes.length, ...nameBytes, 0x10, ...valBytes])
}

describe('Xray drivers and gRPC/Protobuf codec', () => {
  test('MemoryXrayDriver tracks users and traffic and fails when unhealthy', async () => {
    const driver = new MemoryXrayDriver()
    expect(await driver.isHealthy()).toBe(true)

    await driver.addVlessUser('u1@shuriko.local', 'uuid-1')
    expect(driver.users.get('u1@shuriko.local')).toEqual({
      uuid: 'uuid-1',
      flow: 'xtls-rprx-vision',
    })

    driver.setTraffic('u1@shuriko.local', 100, 200)
    const stats = await driver.queryUserTraffic()
    expect(stats.get('u1@shuriko.local')).toEqual({ uplink: 100, downlink: 200 })

    // Returned map copy is isolated
    stats.set('u2@shuriko.local', { uplink: 1, downlink: 1 })
    expect(driver.traffic.has('u2@shuriko.local')).toBe(false)

    await driver.removeVlessUser('u1@shuriko.local')
    expect(driver.users.size).toBe(0)
    expect(driver.traffic.size).toBe(0)

    driver.healthy = false
    expect(await driver.isHealthy()).toBe(false)
    await expect(driver.addVlessUser('u2@shuriko.local', 'uuid-2')).rejects.toThrow(
      'xray_unavailable',
    )
    await expect(driver.queryUserTraffic()).rejects.toThrow('xray_unavailable')
  })

  test('gRPC framing and protobuf encoders/decoders handle valid, empty, multi-user, and truncated payloads', () => {
    const payload = encodeAddVlessUserRequest(
      'vless-reality-in',
      's_1@shuriko.local',
      '23333333-4444-5555-6666-777788889999',
      'xtls-rprx-vision',
    )
    const framed = frameGrpcMessage(payload)
    expect(framed[0]).toBe(0)
    expect(unframeGrpcMessage(framed)).toEqual(payload)

    // Empty / short frame
    expect(unframeGrpcMessage(new Uint8Array([0, 0, 0]))).toEqual(new Uint8Array(0))
    // Truncated frame throws
    expect(() => unframeGrpcMessage(new Uint8Array([0, 0, 0, 0, 10, 1, 2]))).toThrow(
      'truncated gRPC response frame',
    )

    const rem = encodeRemoveUserRequest('vless-reality-in', 's_1@shuriko.local')
    expect(new TextDecoder().decode(rem)).toContain('RemoveUserOperation')
    expect(new TextDecoder().decode(encodeGetInboundUsersCountRequest('tag-1'))).toContain('tag-1')
    expect(new TextDecoder().decode(encodeQueryStatsRequest('user>>>', true))).toContain('user>>>')

    // Multi-user QueryStatsResponse with uplink, downlink, and ignored inbound stat
    const s1 = encodeStatMsg('user>>>a@shuriko.local>>>traffic>>>uplink', 512)
    const s2 = encodeStatMsg('user>>>a@shuriko.local>>>traffic>>>downlink', 4096)
    const s3 = encodeStatMsg('inbound>>>api>>>traffic>>>uplink', 99999)
    const response = new Uint8Array([
      0x0a,
      s1.length,
      ...s1,
      0x0a,
      s2.length,
      ...s2,
      0x0a,
      s3.length,
      ...s3,
    ])
    const decoded = decodeQueryStatsResponse(response)
    expect(decoded.size).toBe(1)
    expect(decoded.get('a@shuriko.local')).toEqual({ uplink: 512, downlink: 4096 })
  })

  test('XrayGrpcDriver rejects non-loopback endpoints and round-trips over local HTTP/2 server', async () => {
    expect(() => new XrayGrpcDriver({ endpoint: '198.51.100.10:10085' })).toThrow('loopback')
    expect(() => new XrayGrpcDriver({ endpoint: 'xray.example.com:10085' })).toThrow('loopback')
    expect(() => new XrayGrpcDriver({ endpoint: 'localhost:10085' })).not.toThrow()
    expect(() => new XrayGrpcDriver({ endpoint: '[::1]:10085' })).not.toThrow()

    const receivedPaths: string[] = []
    const receivedPayloads: Uint8Array[] = []
    const server = http2.createServer()
    server.on('stream', (stream: http2.ServerHttp2Stream, headers) => {
      const path = String(headers[':path'] ?? '')
      receivedPaths.push(path)
      const chunks: Uint8Array[] = []
      stream.on('data', (chunk: Buffer) => chunks.push(new Uint8Array(chunk)))
      stream.on('end', () => {
        const merged = Buffer.concat(chunks)
        receivedPayloads.push(unframeGrpcMessage(new Uint8Array(merged)))
        let respProto: Uint8Array = new Uint8Array(0)
        if (path.endsWith('/QueryStats')) {
          const statMsg = encodeStatMsg('user>>>s_abc@shuriko.local>>>traffic>>>downlink', 4096)
          respProto = new Uint8Array([0x0a, statMsg.length, ...statMsg])
        }
        stream.respond({ ':status': 200, 'content-type': 'application/grpc' })
        stream.end(frameGrpcMessage(respProto))
      })
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
    const addr = server.address() as { port: number }
    try {
      const grpc = new XrayGrpcDriver({
        endpoint: `127.0.0.1:${addr.port}`,
        inboundTag: 'vless-reality-in',
      })
      expect(await grpc.isHealthy()).toBe(true)
      await grpc.addVlessUser(
        's_abc@shuriko.local',
        '23333333-4444-5555-6666-777788889999',
        'xtls-rprx-vision',
      )
      const stats = await grpc.queryUserTraffic()
      expect(stats.get('s_abc@shuriko.local')).toEqual({ uplink: 0, downlink: 4096 })
      await grpc.removeVlessUser('s_abc@shuriko.local')

      expect(receivedPaths).toEqual([
        '/xray.app.proxyman.command.HandlerService/GetInboundUsersCount',
        '/xray.app.proxyman.command.HandlerService/AlterInbound',
        '/xray.app.stats.command.StatsService/QueryStats',
        '/xray.app.proxyman.command.HandlerService/AlterInbound',
      ])
      const addText = new TextDecoder().decode(receivedPayloads[1])
      expect(addText).toContain('vless-reality-in')
      expect(addText).toContain('xray.app.proxyman.command.AddUserOperation')
      expect(addText).toContain('xray.proxy.vless.Account')
      expect(addText).toContain('23333333-4444-5555-6666-777788889999')
      expect(addText).toContain('xtls-rprx-vision')

      const remText = new TextDecoder().decode(receivedPayloads[3])
      expect(remText).toContain('xray.app.proxyman.command.RemoveUserOperation')
      expect(remText).toContain('s_abc@shuriko.local')
    } finally {
      server.close()
    }
  })

  test('XrayGrpcDriver handles gRPC trailers, idempotent user-not-found removal, errors, and timeouts', async () => {
    let mode: 'not-found' | 'perm-denied' | 'hang' = 'not-found'
    const server = http2.createServer()
    server.on('stream', (stream: http2.ServerHttp2Stream) => {
      stream.on('data', () => {})
      stream.on('end', () => {
        if (mode === 'hang') {
          return
        }
        stream.respond(
          { ':status': 200, 'content-type': 'application/grpc' },
          { waitForTrailers: true },
        )
        stream.on('wantTrailers', () => {
          if (mode === 'not-found') {
            stream.sendTrailers({
              'grpc-status': '2',
              'grpc-message': encodeURIComponent('User s_missing@shuriko.local not found'),
            })
          } else {
            stream.sendTrailers({
              'grpc-status': '7',
              'grpc-message': encodeURIComponent('permission denied'),
            })
          }
        })
        stream.end()
      })
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
    const addr = server.address() as { port: number }
    try {
      const grpc = new XrayGrpcDriver({
        endpoint: `127.0.0.1:${addr.port}`,
        timeoutMs: 60,
      })

      // Idempotent remove when User not found
      mode = 'not-found'
      await expect(grpc.removeVlessUser('s_missing@shuriko.local')).resolves.toBeUndefined()
      // Non-zero gRPC status makes isHealthy return false
      expect(await grpc.isHealthy()).toBe(false)

      // Other gRPC errors propagate
      mode = 'perm-denied'
      await expect(grpc.removeVlessUser('s_abc@shuriko.local')).rejects.toThrow(
        'xray gRPC error 7: permission denied',
      )

      // Timeout rejects and isHealthy returns false
      mode = 'hang'
      await expect(grpc.queryUserTraffic()).rejects.toThrow('xray gRPC timeout')
      expect(await grpc.isHealthy()).toBe(false)
    } finally {
      server.close()
    }
  })
})
