import { decodeInfo, verifyToken } from '@vpn/token'

import type { WireGuard } from '../../infra/wireguard'
import { DEFAULT_MAX_PEERS } from '../../shared/env'

export type PeerSession = {
  tokenHash: string
  publicKey: string
  address: string
  tier: 'free' | 'paid'
  expiresAt: number
  addedAt: number
}

export type RedeemInput = {
  message: string
  signature: string
  info: string
  wgPublicKey: string
}

export type RedeemDeps = {
  publicKey: CryptoKey
  clock: { now(): number }
  serverPublicKey: string
  endpoint: string
  dns?: string
  maxPeers?: number
}

export async function redeemPeer(
  deps: RedeemDeps,
  input: RedeemInput,
  sessions: Map<string, PeerSession>,
  byToken: Map<string, string>,
  used: Set<string>,
  driver: WireGuard,
  spentTokens: Map<string, number> = new Map(),
): Promise<{ status: number; body: Record<string, unknown> }> {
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
  if (info.exp * 1000 <= now) {
    return { status: 403, body: { error: 'token_expired' } }
  }
  const tokenHash = new Bun.CryptoHasher('sha256').update(prepared).digest('hex')
  const existingKey = byToken.get(tokenHash)
  if (existingKey && existingKey !== input.wgPublicKey) {
    return { status: 409, body: { error: 'token_in_use' } }
  }
  if (existingKey) {
    const existing = sessions.get(existingKey)
    if (existing) {
      return { status: 200, body: assignment(deps, existing) }
    }
  }
  const spentUntil = spentTokens.get(tokenHash)
  if (spentUntil !== undefined) {
    if (spentUntil > now) {
      return { status: 409, body: { error: 'token_in_use' } }
    }
    spentTokens.delete(tokenHash)
  }
  const maxPeers = deps.maxPeers ?? DEFAULT_MAX_PEERS
  if (sessions.size >= maxPeers) {
    return { status: 503, body: { error: 'node_at_capacity' } }
  }
  const address = allocate(used)
  if (!address) {
    return { status: 503, body: { error: 'pool_exhausted' } }
  }
  await driver.addPeer(input.wgPublicKey, `${address}/32`)
  const session: PeerSession = {
    tokenHash,
    publicKey: input.wgPublicKey,
    address,
    tier: info.tier,
    expiresAt: info.exp * 1000,
    addedAt: now,
  }
  sessions.set(session.publicKey, session)
  byToken.set(tokenHash, session.publicKey)
  spentTokens.set(tokenHash, session.expiresAt)
  used.add(address)
  return { status: 200, body: assignment(deps, session) }
}

export const FREE_PEER_MAX_BYTES = 2 * 1024 * 1024 * 1024

export async function removePeer(
  session: PeerSession,
  sessions: Map<string, PeerSession>,
  byToken: Map<string, string>,
  used: Set<string>,
  driver: WireGuard,
  spentTokens: Map<string, number>,
  now: number,
): Promise<void> {
  await driver.removePeer(session.publicKey)
  sessions.delete(session.publicKey)
  byToken.delete(session.tokenHash)
  used.delete(session.address)
  if (session.expiresAt > now) {
    spentTokens.set(session.tokenHash, session.expiresAt)
  } else {
    spentTokens.delete(session.tokenHash)
  }
}

export async function sweepPeers(
  sessions: Map<string, PeerSession>,
  byToken: Map<string, string>,
  used: Set<string>,
  driver: WireGuard,
  idleMs: number,
  now: number,
  freePeerMaxBytes: number = FREE_PEER_MAX_BYTES,
  spentTokens: Map<string, number> = new Map(),
) {
  const peerList = await driver.peers()
  const stats = new Map(peerList.map((peer) => [peer.publicKey, peer]))
  for (const session of [...sessions.values()]) {
    const peer = stats.get(session.publicKey)
    const handshake = peer?.latestHandshake ?? null
    const idle = now - (handshake ?? session.addedAt) > idleMs
    const totalBytes = (peer?.rxBytes ?? 0) + (peer?.txBytes ?? 0)
    const freeCapExceeded = session.tier === 'free' && totalBytes >= freePeerMaxBytes
    if (session.expiresAt <= now || idle || freeCapExceeded) {
      await removePeer(session, sessions, byToken, used, driver, spentTokens, now)
    }
  }
  for (const [tokenHash, expiresAt] of spentTokens) {
    if (expiresAt <= now) {
      spentTokens.delete(tokenHash)
    }
  }
}

function assignment(deps: RedeemDeps, session: PeerSession) {
  return {
    address: `${session.address}/32`,
    dns: deps.dns ?? '10.8.0.1',
    serverPublicKey: deps.serverPublicKey,
    endpoint: deps.endpoint,
    allowedIps: ['0.0.0.0/0', '::/0'],
    persistentKeepalive: 25,
    expiresAt: Math.floor(session.expiresAt / 1000),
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
