import {
  encodeInfo,
  finalizeToken,
  prepareAndBlind,
  signBlinded,
  type Tier,
  type TokenVersion,
} from '@vpn/token'
import { loadTestSigningKey } from '@vpn/token/test-key'

import { createNode, type NodeDeps } from './app'
import type { HysteriaDriver, HysteriaUserTraffic } from './infra/hysteria'
import type { CentralRedeemer, CentralRedeemInput, CentralRedeemResult } from './infra/redeem-client'
import { MemoryDriver } from './infra/wireguard'
import type { XrayDriver, XrayUserTraffic } from './infra/xray'
import {
  DEFAULT_PEER_IDLE_MS,
  type Hysteria2NodeConfig,
  type VlessNodeConfig,
} from './shared/env'
import { Logger } from './shared/log'

export function clockAt(start: number) {
  let now = start
  return {
    now: () => now,
    set: (value: number) => {
      now = value
    },
    advance: (ms: number) => {
      now += ms
      return now
    },
  }
}

export async function issuedToken(exp: number, tier: Tier = 'paid', v?: TokenVersion) {
  const { privateKey, publicKey } = await loadTestSigningKey()
  const info = encodeInfo({ exp, kid: '1', tier, v })
  const blinded = await prepareAndBlind(publicKey, crypto.getRandomValues(new Uint8Array(32)), info)
  const blindSig = await signBlinded(privateKey, blinded.blindedMsg, info)
  const signature = await finalizeToken(publicKey, blindSig, blinded.inv)
  return { publicKey, info, prepared: blinded.prepared, signature }
}

export function tokenBody(
  token: { prepared: Uint8Array; signature: Uint8Array; info: Uint8Array },
  extra: Record<string, unknown> = {},
) {
  return {
    message: Buffer.from(token.prepared).toString('base64'),
    signature: Buffer.from(token.signature).toString('base64'),
    info: Buffer.from(token.info).toString('base64'),
    ...extra,
  }
}

export function jsonRequest(path: string, body: unknown, method = 'POST', headers?: HeadersInit) {
  return new Request(`http://node.local${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...headers,
    },
    body: JSON.stringify(body),
  })
}

export class FakeXrayDriver implements XrayDriver {
  readonly users = new Map<string, { uuid: string; flow: string }>()
  readonly traffic = new Map<string, XrayUserTraffic>()
  readonly addCalls: Array<{ email: string; uuid: string; flow: string }> = []
  readonly removeCalls: string[] = []
  queryCalls = 0
  healthCalls = 0
  healthy = true
  failOnAdd = false
  failOnRemove = false
  failOnQuery = false

  async addVlessUser(
    email: string,
    uuid: string,
    flow: 'xtls-rprx-vision' = 'xtls-rprx-vision',
  ): Promise<void> {
    this.addCalls.push({ email, uuid, flow })
    if (!this.healthy || this.failOnAdd) {
      throw new Error('xray_unavailable')
    }
    this.users.set(email, { uuid, flow })
  }

  async removeVlessUser(email: string): Promise<void> {
    this.removeCalls.push(email)
    if (this.failOnRemove) {
      throw new Error('xray_remove_failed')
    }
    this.users.delete(email)
    this.traffic.delete(email)
  }

  async queryUserTraffic(): Promise<Map<string, XrayUserTraffic>> {
    this.queryCalls += 1
    if (!this.healthy || this.failOnQuery) {
      throw new Error('xray_unavailable')
    }
    const copy = new Map<string, XrayUserTraffic>()
    for (const [email, stat] of this.traffic) {
      copy.set(email, { ...stat })
    }
    return copy
  }

  async isHealthy(): Promise<boolean> {
    this.healthCalls += 1
    return this.healthy
  }

  setTraffic(email: string, uplink: number, downlink: number) {
    this.traffic.set(email, { uplink, downlink })
  }
}

export class FakeHysteriaDriver implements HysteriaDriver {
  readonly traffic = new Map<string, HysteriaUserTraffic>()
  readonly kicked: string[] = []
  readonly kickCalls: string[][] = []
  queryCalls = 0
  healthCalls = 0
  healthy = true
  failOnQuery = false
  failOnKick = false

  async queryTraffic(): Promise<Map<string, HysteriaUserTraffic>> {
    this.queryCalls += 1
    if (!this.healthy || this.failOnQuery) {
      throw new Error('hysteria_unavailable')
    }
    const copy = new Map<string, HysteriaUserTraffic>()
    for (const [id, stat] of this.traffic) {
      copy.set(id, { ...stat })
    }
    return copy
  }

  async kickUsers(ids: string[]): Promise<void> {
    this.kickCalls.push([...ids])
    if (this.failOnKick) {
      throw new Error('hysteria_kick_failed')
    }
    for (const id of ids) {
      this.kicked.push(id)
      this.traffic.delete(id)
    }
  }

  async isHealthy(): Promise<boolean> {
    this.healthCalls += 1
    return this.healthy
  }

  setTraffic(id: string, rx: number, tx: number) {
    this.traffic.set(id, { rx, tx })
  }
}

export class FakeCentralRedeemer implements CentralRedeemer {
  readonly spent = new Map<string, { redemptionId: string; retryUntilMs: number; expMs: number }>()
  readonly calls: CentralRedeemInput[] = []
  unavailable = false
  sunsetV1AtMs: number | null = null
  forcedOutcome: CentralRedeemResult['outcome'] | null = null

  constructor(private readonly clock: { now(): number } = { now: () => Date.now() }) {}

  async redeem(input: CentralRedeemInput): Promise<CentralRedeemResult> {
    const t0 = performance.now()
    this.calls.push({ ...input })
    const now = this.clock.now()
    if (this.forcedOutcome) {
      if (this.forcedOutcome === 'admitted') {
        return { outcome: 'admitted', idempotentRetry: false, durationMs: performance.now() - t0 }
      }
      return { outcome: this.forcedOutcome, durationMs: performance.now() - t0 }
    }
    if (this.unavailable) {
      return { outcome: 'unavailable', durationMs: performance.now() - t0 }
    }
    if (input.tokenVersion === 1 && this.sunsetV1AtMs !== null && now >= this.sunsetV1AtMs) {
      return { outcome: 'sunset', durationMs: performance.now() - t0 }
    }
    if (input.exp * 1000 <= now) {
      return { outcome: 'expired', durationMs: performance.now() - t0 }
    }
    const existing = this.spent.get(input.tokenHash)
    if (existing && existing.expMs > now) {
      if (existing.redemptionId === input.redemptionId && now <= existing.retryUntilMs) {
        return { outcome: 'admitted', idempotentRetry: true, durationMs: performance.now() - t0 }
      }
      return { outcome: 'replayed', durationMs: performance.now() - t0 }
    }
    this.spent.set(input.tokenHash, {
      redemptionId: input.redemptionId,
      retryUntilMs: now + 15_000,
      expMs: input.exp * 1000,
    })
    return { outcome: 'admitted', idempotentRetry: false, durationMs: performance.now() - t0 }
  }
}

export function testVlessConfig(overrides: Partial<VlessNodeConfig> = {}): VlessNodeConfig {
  return {
    enabled: true,
    port: 443,
    grpcEndpoint: '127.0.0.1:10085',
    inboundTag: 'vless-reality-in',
    realityPublicKey: 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG',
    shortIds: ['a1b2c3d4'],
    sni: 'www.cloudflare.com',
    fingerprint: 'chrome',
    ...overrides,
  }
}

export function testHysteriaConfig(
  overrides: Partial<Hysteria2NodeConfig> = {},
): Hysteria2NodeConfig {
  return {
    enabled: true,
    port: 443,
    authBindHost: '127.0.0.1',
    authPort: 3003,
    statsUrl: 'http://127.0.0.1:9999',
    statsSecret: 'secret',
    sni: '203.0.113.5',
    obfs: 'none',
    certMode: 'acme',
    ...overrides,
  }
}

export async function createTestNode(
  overrides: Partial<NodeDeps> & { startMs?: number } = {},
) {
  const { startMs = Date.parse('2026-10-16T00:00:00Z'), ...depOverrides } = overrides
  const { publicKey } = await loadTestSigningKey()
  const clock = (depOverrides.clock as ReturnType<typeof clockAt> | undefined) ?? clockAt(startMs)
  const driver = (depOverrides.driver as MemoryDriver | undefined) ?? new MemoryDriver()
  const log = depOverrides.log ?? new Logger()

  const deps: NodeDeps = {
    publicKey,
    driver,
    clock,
    serverPublicKey: 'server-public',
    endpoint: '203.0.113.5:51820',
    idleMs: DEFAULT_PEER_IDLE_MS,
    log,
    ...depOverrides,
  }

  return {
    node: createNode(deps),
    deps,
    clock,
    driver,
    log,
    publicKey: deps.publicKey,
  }
}
