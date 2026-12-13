import { normalizePem } from '@vpn/token'

const DENIED = [
  'FIRESTORE',
  'FIREBASE',
  'REDIS_URL',
  'TOKEN_SIGNING_KEY_PEM',
  'GOOGLE_SERVICE_ACCOUNT',
  'GOOGLE_APPLICATION_CREDENTIALS',
]

export function assertNodeEnv(env: Record<string, string | undefined>) {
  for (const key of Object.keys(env)) {
    const upper = key.toUpperCase()
    if (DENIED.some((denied) => upper.includes(denied))) {
      throw new Error(`node agent refuses ${key}`)
    }
  }
}

export type NodeEnv = {
  nodeId: string
  nodeLabel: string
  region: string
  country: string
  host: string
  hostname: string
  port: number
  agentUrl: string
  freeTier: boolean
  publicKeyPem: string
  idleMs: number
  apiBase?: string
  nodeSecret?: string
  metricsToken?: string
  wgDriver: 'memory' | 'cli'
  wgInterface: string
  wgPublicKey?: string
  dns: string
  freePeerMaxBytes: number
  maxPeers: number
}

export const DEFAULT_FREE_PEER_MAX_BYTES = 2 * 1024 * 1024 * 1024
export const DEFAULT_MAX_PEERS = 500
export const MAX_ALLOWED_PEERS = 65_000

const NODE_LABEL_MAX = 48

export function readNodeLabel(raw: string | undefined): string {
  const label = raw?.trim() ?? ''
  if (!label) {
    return ''
  }
  if (label.length > NODE_LABEL_MAX || /[\u0000-\u001F\u007F]/.test(label)) {
    throw new Error('NODE_LABEL must be 1-48 characters with no control characters')
  }
  return label
}

export function calculateLoadPercent(activePeers: number, maxPeers: number): number {
  if (!Number.isFinite(activePeers) || activePeers <= 0) {
    return 0
  }
  const capacity = Number.isFinite(maxPeers) && maxPeers > 0 ? maxPeers : DEFAULT_MAX_PEERS
  return Math.min(100, Math.round((activePeers / capacity) * 100))
}

export function loadNodeEnv(env: Record<string, string | undefined>): NodeEnv {
  assertNodeEnv(env)
  const rawPublicKeyPem = env.TOKEN_PUBLIC_KEY_PEM
  const publicKeyPem = rawPublicKeyPem ? normalizePem(rawPublicKeyPem) : undefined
  if (!publicKeyPem?.includes('PUBLIC KEY')) {
    throw new Error('TOKEN_PUBLIC_KEY_PEM is required')
  }
  const parsedMaxBytes = Number(env.FREE_PEER_MAX_BYTES ?? DEFAULT_FREE_PEER_MAX_BYTES)
  const parsedMaxPeers = Number(env.MAX_PEERS ?? DEFAULT_MAX_PEERS)
  const maxPeers =
    Number.isInteger(parsedMaxPeers) && parsedMaxPeers >= 1 && parsedMaxPeers <= MAX_ALLOWED_PEERS
      ? parsedMaxPeers
      : DEFAULT_MAX_PEERS
  return {
    nodeId: env.NODE_ID ?? 'local-1',
    nodeLabel: readNodeLabel(env.NODE_LABEL),
    region: env.NODE_REGION ?? 'local',
    country: env.NODE_COUNTRY ?? 'ZZ',
    // Bind address for the agent HTTP server. Keep 0.0.0.0 for local
    // development; the deployed node binds 127.0.0.1 behind Caddy.
    host: env.NODE_BIND_HOST ?? '0.0.0.0',
    hostname: env.NODE_HOSTNAME ?? '127.0.0.1',
    port: Number(env.NODE_PORT ?? 51820),
    agentUrl: env.NODE_AGENT_URL ?? 'http://127.0.0.1:3001',
    freeTier: env.NODE_FREE_TIER !== 'false',
    publicKeyPem,
    idleMs: Number(env.PEER_IDLE_MS ?? 180_000),
    apiBase: env.API_BASE_URL,
    nodeSecret: env.NODE_SECRET,
    metricsToken: env.METRICS_TOKEN?.trim() || env.NODE_SECRET?.trim() || undefined,
    wgDriver: env.WG_DRIVER === 'cli' ? 'cli' : 'memory',
    wgInterface: env.WG_INTERFACE ?? 'wg0',
    wgPublicKey: env.WG_PUBLIC_KEY?.trim() || undefined,
    dns: env.NODE_DNS ?? '10.8.0.1',
    freePeerMaxBytes:
      Number.isFinite(parsedMaxBytes) && parsedMaxBytes > 0
        ? parsedMaxBytes
        : DEFAULT_FREE_PEER_MAX_BYTES,
    maxPeers,
  }
}
