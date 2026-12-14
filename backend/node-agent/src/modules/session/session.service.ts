import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'

import {
  decodeInfo,
  isFreeTier,
  isLegacyV1Allowed,
  type Tier,
  tokenSessionMaxBytes,
  verifyToken,
} from '@vpn/token'

import type { HysteriaDriver } from '../../infra/hysteria'
import type { CentralRedeemer } from '../../infra/redeem-client'
import type { WireGuard } from '../../infra/wireguard'
import type { XrayDriver } from '../../infra/xray'
import {
  DEFAULT_FREE_PEER_MAX_BYTES,
  DEFAULT_FREE_SESSION_MAX_TTL_MS,
  DEFAULT_MAX_PEERS,
  DEFAULT_PAID_SESSION_MAX_TTL_MS,
  type Hysteria2NodeConfig,
  type VlessNodeConfig,
} from '../../shared/env'

export type SessionProtocol = 'wireguard' | 'vless' | 'hysteria2'

export type PeerSession = {
  sessionId: string
  sessionSecret: string
  tokenHash: string
  tier: Tier
  /** Shared byte cap across all protocols for this session (`null` = unlimited paid). */
  maxBytes: number | null
  /** Effective hard expiry = min(token exp, addedAt + maxSessionTtlMs). */
  expiresAt: number
  /** Original token expiry (used for spent-token tombstone retention). */
  tokenExpiresAt: number
  addedAt: number
  lastActivityAt: number
  /** Active WireGuard credential (if WG was activated on this session). */
  publicKey?: string
  address?: string
  /** Active VLESS + REALITY ephemeral credential (if VLESS was activated on this session). */
  vlessUuid?: string
  vlessEmail?: string
  /** Whether Hysteria 2 has authenticated using this session. */
  hysteriaActive: boolean
  /** Per-protocol observed byte counters (summed into totalBytes for shared cap enforcement). */
  wgBytes: number
  vlessBytes: number
  hysteriaBytes: number
}

export type RedeemInput = {
  message: string
  signature: string
  info: string
  protocol?: SessionProtocol
  wgPublicKey?: string
}

export type ResumeInput = {
  sessionSecret: string
  protocol: SessionProtocol
  wgPublicKey?: string
}

export type RedeemDeps = {
  publicKey: CryptoKey
  clock: { now(): number }
  serverPublicKey: string
  endpoint: string
  hostname?: string
  dns?: string
  maxPeers?: number
  freePeerMaxBytes?: number
  freeSessionMaxTtlMs?: number
  paidSessionMaxTtlMs?: number
  legacyV1SunsetAtMs?: number | null
  redeemer?: CentralRedeemer
  xray?: XrayDriver
  vlessConfig?: VlessNodeConfig
  hysteria?: HysteriaDriver
  hysteriaConfig?: Hysteria2NodeConfig
  onRedeemMetric?: (outcome: string, durationMs: number) => void
}

export const FREE_PEER_MAX_BYTES = DEFAULT_FREE_PEER_MAX_BYTES

export type SessionStore = {
  /** Keyed by sessionId. */
  sessions: Map<string, PeerSession>
  /** tokenHash -> sessionId for active sessions. */
  byToken: Map<string, string>
  /** sessionSecret -> sessionId for O(1) lookup (verified with timingSafeEqual). */
  bySecret: Map<string, string>
  /** Allocated WireGuard 10.8.x.y addresses. */
  usedAddresses: Set<string>
  /** Local spent tokenHash -> tokenExpiresAtMs tombstones (pruned automatically at expiry). */
  spentTokens: Map<string, number>
}

export function createSessionStore(): SessionStore {
  return {
    sessions: new Map(),
    byToken: new Map(),
    bySecret: new Map(),
    usedAddresses: new Set(),
    spentTokens: new Map(),
  }
}

function safeSecretEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) {
    timingSafeEqual(bufA, bufA)
    return false
  }
  return timingSafeEqual(bufA, bufB)
}

function sessionTotalBytes(session: PeerSession): number {
  return session.wgBytes + session.vlessBytes + session.hysteriaBytes
}

function hostFromEndpoint(deps: RedeemDeps): string {
  if (deps.hostname) return deps.hostname
  const ep = deps.endpoint
  if (ep.startsWith('[')) {
    const end = ep.indexOf(']')
    if (end > 1) return ep.slice(1, end)
  }
  const idx = ep.lastIndexOf(':')
  return idx > 0 ? ep.slice(0, idx) : ep
}

function vlessEmailFor(sessionId: string): string {
  return `${sessionId}@shuriko.local`
}

function hysteriaAuthString(session: PeerSession): string {
  return `${session.sessionId}:${session.sessionSecret}`
}

function wireGuardAssignment(deps: RedeemDeps, session: PeerSession) {
  return {
    protocol: 'wireguard' as const,
    address: `${session.address}/32`,
    dns: deps.dns ?? '10.8.0.1',
    serverPublicKey: deps.serverPublicKey,
    endpoint: deps.endpoint,
    allowedIps: ['0.0.0.0/0', '::/0'],
    persistentKeepalive: 25,
    expiresAt: Math.floor(session.expiresAt / 1000),
    sessionSecret: session.sessionSecret,
  }
}

function vlessAssignment(deps: RedeemDeps, cfg: VlessNodeConfig, uuid: string, session: PeerSession) {
  const host = hostFromEndpoint(deps)
  return {
    protocol: 'vless' as const,
    uuid,
    flow: 'xtls-rprx-vision' as const,
    endpoint: `${host}:${cfg.port}`,
    sni: cfg.sni,
    realityPublicKey: cfg.realityPublicKey,
    shortId: cfg.shortIds[0] ?? 'a1b2c3d4',
    fingerprint: cfg.fingerprint,
    expiresAt: Math.floor(session.expiresAt / 1000),
    sessionSecret: session.sessionSecret,
  }
}

function hysteriaAssignment(deps: RedeemDeps, cfg: Hysteria2NodeConfig, session: PeerSession) {
  const host = hostFromEndpoint(deps)
  return {
    protocol: 'hysteria2' as const,
    endpoint: `${host}:${cfg.port}`,
    auth: hysteriaAuthString(session),
    sni: cfg.sni,
    obfs: cfg.obfs,
    certMode: cfg.certMode,
    ...(cfg.certPinSha256 ? { certPinSha256: cfg.certPinSha256 } : {}),
    expiresAt: Math.floor(session.expiresAt / 1000),
    sessionSecret: session.sessionSecret,
  }
}

async function activateProtocolOnSession(
  deps: RedeemDeps,
  store: SessionStore,
  driver: WireGuard,
  session: PeerSession,
  protocol: SessionProtocol,
  wgPublicKey?: string,
): Promise<{ status: number; body: Record<string, unknown> }> {
  if (protocol === 'wireguard') {
    if (!wgPublicKey) {
      return { status: 400, body: { error: 'invalid_request' } }
    }
    // If WireGuard is already active on this session with the same key, return existing assignment
    if (session.publicKey) {
      if (session.publicKey !== wgPublicKey) {
        return { status: 409, body: { error: 'token_in_use' } }
      }
      return { status: 200, body: wireGuardAssignment(deps, session) }
    }
    const address = allocate(store.usedAddresses)
    if (!address) {
      return { status: 503, body: { error: 'pool_exhausted' } }
    }
    await driver.addPeer(wgPublicKey, `${address}/32`)
    session.publicKey = wgPublicKey
    session.address = address
    store.usedAddresses.add(address)
    return { status: 200, body: wireGuardAssignment(deps, session) }
  }

  if (protocol === 'vless') {
    const vlessCfg = deps.vlessConfig
    if (!vlessCfg?.enabled || !deps.xray) {
      return { status: 503, body: { error: 'protocol_unavailable' } }
    }
    let uuid = session.vlessUuid
    if (!uuid) {
      uuid = randomUUID()
      const email = vlessEmailFor(session.sessionId)
      try {
        await deps.xray.addVlessUser(email, uuid, 'xtls-rprx-vision')
      } catch {
        return { status: 503, body: { error: 'protocol_unavailable' } }
      }
      session.vlessUuid = uuid
      session.vlessEmail = email
    }
    return { status: 200, body: vlessAssignment(deps, vlessCfg, uuid, session) }
  }

  if (protocol === 'hysteria2') {
    const hy2Cfg = deps.hysteriaConfig
    if (!hy2Cfg?.enabled) {
      return { status: 503, body: { error: 'protocol_unavailable' } }
    }
    return { status: 200, body: hysteriaAssignment(deps, hy2Cfg, session) }
  }

  return { status: 400, body: { error: 'invalid_request' } }
}

/**
 * Verifies a blind-signed token, atomically marks it spent centrally (fail-closed when a central
 * redeemer is configured), and provisions the requested protocol live without restarting daemons.
 */
export async function redeemSession(
  deps: RedeemDeps,
  input: RedeemInput,
  store: SessionStore,
  driver: WireGuard,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const protocol: SessionProtocol = input.protocol ?? 'wireguard'
  if (protocol === 'wireguard' && !input.wgPublicKey) {
    return { status: 400, body: { error: 'invalid_request' } }
  }
  if (protocol === 'vless' && (!deps.vlessConfig?.enabled || !deps.xray)) {
    return { status: 503, body: { error: 'protocol_unavailable' } }
  }
  if (protocol === 'hysteria2' && !deps.hysteriaConfig?.enabled) {
    return { status: 503, body: { error: 'protocol_unavailable' } }
  }

  const prepared = new Uint8Array(Buffer.from(input.message, 'base64'))
  const signature = new Uint8Array(Buffer.from(input.signature, 'base64'))
  const infoBytes = new Uint8Array(Buffer.from(input.info, 'base64'))
  let info: ReturnType<typeof decodeInfo>
  try {
    info = decodeInfo(infoBytes)
  } catch {
    return { status: 400, body: { error: 'invalid_request' } }
  }
  const valid = await verifyToken(deps.publicKey, signature, prepared, infoBytes)
  if (!valid) {
    return { status: 401, body: { error: 'invalid_token' } }
  }
  const now = deps.clock.now()
  if (info.v === 1 && !isLegacyV1Allowed(now, deps.legacyV1SunsetAtMs ?? null)) {
    return { status: 403, body: { error: 'legacy_token_sunset' } }
  }
  if (info.exp * 1000 <= now) {
    return { status: 403, body: { error: 'token_expired' } }
  }

  const tokenHash = new Bun.CryptoHasher('sha256').update(prepared).digest('hex')

  // Same-node active session idempotency (matches existing WireGuard client retry behavior)
  const existingSessionId = store.byToken.get(tokenHash)
  if (existingSessionId) {
    const existing = store.sessions.get(existingSessionId)
    if (existing && existing.expiresAt > now) {
      if (protocol === 'wireguard') {
        if (existing.publicKey && existing.publicKey !== input.wgPublicKey) {
          return { status: 409, body: { error: 'token_in_use' } }
        }
        if (existing.publicKey === input.wgPublicKey) {
          existing.lastActivityAt = now
          return { status: 200, body: wireGuardAssignment(deps, existing) }
        }
      }
      return { status: 409, body: { error: 'token_in_use' } }
    }
  }

  // Local tombstone check (blocks fast replays after eviction before token expiry)
  const spentUntil = store.spentTokens.get(tokenHash)
  if (spentUntil !== undefined) {
    if (spentUntil > now) {
      return { status: 409, body: { error: 'token_in_use' } }
    }
    store.spentTokens.delete(tokenHash)
  }

  const maxPeers = deps.maxPeers ?? DEFAULT_MAX_PEERS
  if (store.sessions.size >= maxPeers) {
    return { status: 503, body: { error: 'node_at_capacity' } }
  }

  // Verify -> Mark Spent (atomic central check, fail-closed) -> Admit
  if (deps.redeemer) {
    const redemptionId = randomBytes(16).toString('hex')
    const central = await deps.redeemer.redeem({
      tokenHash,
      exp: info.exp,
      tokenVersion: info.v,
      redemptionId,
    })
    deps.onRedeemMetric?.(central.outcome, central.durationMs)
    if (central.outcome === 'replayed') {
      store.spentTokens.set(tokenHash, info.exp * 1000)
      return { status: 409, body: { error: 'token_in_use' } }
    }
    if (central.outcome === 'expired') {
      return { status: 403, body: { error: 'token_expired' } }
    }
    if (central.outcome === 'sunset') {
      return { status: 403, body: { error: 'legacy_token_sunset' } }
    }
    if (central.outcome === 'unavailable') {
      // Fail closed: never admit a session if the control plane cannot confirm single-use spend.
      return { status: 503, body: { error: 'redemption_unavailable' } }
    }
  }

  const maxTtlMs = isFreeTier(info.tier)
    ? (deps.freeSessionMaxTtlMs ?? DEFAULT_FREE_SESSION_MAX_TTL_MS)
    : (deps.paidSessionMaxTtlMs ?? DEFAULT_PAID_SESSION_MAX_TTL_MS)
  const tokenExpiresAt = info.exp * 1000
  const effectiveExpiresAt = Math.min(tokenExpiresAt, now + maxTtlMs)
  const maxBytes = tokenSessionMaxBytes(info.tier, deps.freePeerMaxBytes ?? FREE_PEER_MAX_BYTES)

  const sessionId = `s_${randomBytes(12).toString('hex')}`
  const sessionSecret = randomBytes(32).toString('base64url')
  const session: PeerSession = {
    sessionId,
    sessionSecret,
    tokenHash,
    tier: info.tier,
    maxBytes,
    expiresAt: effectiveExpiresAt,
    tokenExpiresAt,
    addedAt: now,
    lastActivityAt: now,
    hysteriaActive: false,
    wgBytes: 0,
    vlessBytes: 0,
    hysteriaBytes: 0,
  }

  // Mark token spent locally BEFORE admitting so a concurrent request on this node cannot race
  store.spentTokens.set(tokenHash, tokenExpiresAt)

  const activated = await activateProtocolOnSession(
    deps,
    store,
    driver,
    session,
    protocol,
    input.wgPublicKey,
  )
  if (activated.status !== 200) {
    return activated
  }

  store.sessions.set(session.sessionId, session)
  store.byToken.set(tokenHash, session.sessionId)
  store.bySecret.set(session.sessionSecret, session.sessionId)
  return activated
}

/**
 * Resumes an active session (or switches protocol on the SAME node, e.g., WG -> VLESS -> Hy2)
 * using the ephemeral `sessionSecret` within the 30-minute idle window and 6h/24h hard TTL,
 * spending ZERO new blind tokens while preserving the shared per-session byte cap.
 */
export async function resumeSession(
  deps: RedeemDeps,
  input: ResumeInput,
  store: SessionStore,
  driver: WireGuard,
  idleMs: number,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const sessionId = store.bySecret.get(input.sessionSecret)
  if (!sessionId) {
    return { status: 401, body: { error: 'session_not_found' } }
  }
  const session = store.sessions.get(sessionId)
  if (!session || !safeSecretEquals(session.sessionSecret, input.sessionSecret)) {
    return { status: 401, body: { error: 'session_not_found' } }
  }
  const now = deps.clock.now()
  const expired = session.expiresAt <= now
  const idle = now - session.lastActivityAt > idleMs
  const capExceeded = session.maxBytes !== null && sessionTotalBytes(session) >= session.maxBytes
  if (expired || idle || capExceeded) {
    await removeSession(session, store, driver, deps.xray, deps.hysteria, now)
    return { status: 401, body: { error: 'session_expired' } }
  }
  session.lastActivityAt = now
  return activateProtocolOnSession(deps, store, driver, session, input.protocol, input.wgPublicKey)
}

/**
 * Authenticates an incoming Hysteria 2 client via the localhost-only HTTP auth callback.
 * Expects `auth = "<sessionId>:<sessionSecret>"`. Never logs or retains the client IP (`addr`).
 */
export async function authenticateHysteria(
  auth: string,
  store: SessionStore,
  deps: Pick<RedeemDeps, 'clock' | 'xray' | 'hysteria'>,
  driver: WireGuard,
  idleMs: number,
): Promise<{ ok: boolean; id: string }> {
  const sep = auth.indexOf(':')
  if (sep <= 0 || sep >= auth.length - 1) {
    return { ok: false, id: '' }
  }
  const suppliedId = auth.slice(0, sep)
  const suppliedSecret = auth.slice(sep + 1)
  const session = store.sessions.get(suppliedId)
  if (!session || !safeSecretEquals(session.sessionSecret, suppliedSecret)) {
    return { ok: false, id: '' }
  }
  const now = deps.clock.now()
  const expired = session.expiresAt <= now
  const idle = now - session.lastActivityAt > idleMs
  const capExceeded = session.maxBytes !== null && sessionTotalBytes(session) >= session.maxBytes
  if (expired || idle || capExceeded) {
    await removeSession(session, store, driver, deps.xray, deps.hysteria, now)
    return { ok: false, id: '' }
  }
  session.hysteriaActive = true
  session.lastActivityAt = now
  return { ok: true, id: session.sessionId }
}

/**
 * Explicit voluntary disconnect teardown authenticated strictly by `sessionSecret`.
 */
export async function closeSessionBySecret(
  sessionSecret: string,
  store: SessionStore,
  driver: WireGuard,
  xray: XrayDriver | undefined,
  hysteria: HysteriaDriver | undefined,
  now: number,
): Promise<boolean> {
  const sessionId = store.bySecret.get(sessionSecret)
  if (!sessionId) {
    return false
  }
  const session = store.sessions.get(sessionId)
  if (!session || !safeSecretEquals(session.sessionSecret, sessionSecret)) {
    return false
  }
  await removeSession(session, store, driver, xray, hysteria, now)
  return true
}

export async function removeSession(
  session: PeerSession,
  store: SessionStore,
  driver: WireGuard,
  xray: XrayDriver | undefined,
  hysteria: HysteriaDriver | undefined,
  now: number,
): Promise<void> {
  if (session.publicKey) {
    await driver.removePeer(session.publicKey)
  }
  if (session.vlessEmail && xray) {
    try {
      await xray.removeVlessUser(session.vlessEmail)
    } catch {
      // Best-effort cleanup if Xray is momentarily restarting
    }
  }
  if (session.hysteriaActive && hysteria) {
    try {
      await hysteria.kickUsers([session.sessionId])
    } catch {
      // Best-effort kick; localhost HTTP auth already rejects reconnects once removed from store
    }
  }
  store.sessions.delete(session.sessionId)
  store.byToken.delete(session.tokenHash)
  store.bySecret.delete(session.sessionSecret)
  if (session.address) {
    store.usedAddresses.delete(session.address)
  }
  if (session.tokenExpiresAt > now) {
    store.spentTokens.set(session.tokenHash, session.tokenExpiresAt)
  } else {
    store.spentTokens.delete(session.tokenHash)
  }
}

export async function sweepSessions(
  store: SessionStore,
  driver: WireGuard,
  idleMs: number,
  now: number,
  xray?: XrayDriver,
  hysteria?: HysteriaDriver,
): Promise<void> {
  const peerList = await driver.peers()
  const wgStats = new Map(peerList.map((peer) => [peer.publicKey, peer]))

  let xrayStats = new Map<string, { uplink: number; downlink: number }>()
  if (xray) {
    try {
      xrayStats = await xray.queryUserTraffic()
    } catch {
      // Keep last known counters if Xray is temporarily unavailable
    }
  }

  let hy2Stats = new Map<string, { rx: number; tx: number }>()
  if (hysteria) {
    try {
      hy2Stats = await hysteria.queryTraffic()
    } catch {
      // Keep last known counters if Hysteria trafficStats is temporarily unavailable
    }
  }

  for (const session of [...store.sessions.values()]) {
    if (session.publicKey) {
      const peer = wgStats.get(session.publicKey)
      if (peer?.latestHandshake && peer.latestHandshake > session.lastActivityAt) {
        session.lastActivityAt = peer.latestHandshake
      }
      const nextWgBytes = (peer?.rxBytes ?? 0) + (peer?.txBytes ?? 0)
      if (nextWgBytes > session.wgBytes) {
        session.wgBytes = nextWgBytes
        session.lastActivityAt = Math.max(session.lastActivityAt, now)
      }
    }

    if (session.vlessEmail) {
      const xStat = xrayStats.get(session.vlessEmail)
      const nextVlessBytes = (xStat?.uplink ?? 0) + (xStat?.downlink ?? 0)
      if (nextVlessBytes > session.vlessBytes) {
        session.vlessBytes = nextVlessBytes
        session.lastActivityAt = Math.max(session.lastActivityAt, now)
      }
    }

    if (session.hysteriaActive) {
      const hStat = hy2Stats.get(session.sessionId)
      const nextHy2Bytes = (hStat?.rx ?? 0) + (hStat?.tx ?? 0)
      if (nextHy2Bytes > session.hysteriaBytes) {
        session.hysteriaBytes = nextHy2Bytes
        session.lastActivityAt = Math.max(session.lastActivityAt, now)
      }
    }

    const expired = session.expiresAt <= now
    const idle = now - session.lastActivityAt > idleMs
    const totalBytes = sessionTotalBytes(session)
    const capExceeded = session.maxBytes !== null && totalBytes >= session.maxBytes

    if (expired || idle || capExceeded) {
      await removeSession(session, store, driver, xray, hysteria, now)
    }
  }

  for (const [tokenHash, expiresAt] of store.spentTokens) {
    if (expiresAt <= now) {
      store.spentTokens.delete(tokenHash)
    }
  }
}

function allocate(used: Set<string>): string | null {
  for (let index = 2; index <= 65_534; index++) {
    const fourth = index % 256
    if (fourth === 0 || fourth === 255) {
      continue
    }
    const address = `10.8.${Math.floor(index / 256)}.${fourth}`
    if (!used.has(address)) {
      return address
    }
  }
  return null
}
