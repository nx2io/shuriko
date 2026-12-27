import {
  DEFAULT_FREE_SESSION_MAX_TTL_SECONDS,
  DEFAULT_PAID_SESSION_MAX_TTL_SECONDS,
  DEFAULT_SESSION_RESUME_IDLE_SECONDS,
  normalizePem,
} from '@vpn/token'

const DENIED = [
  'FIRESTORE',
  'FIREBASE',
  'REDIS_URL',
  'TOKEN_SIGNING_KEY_PEM',
  'GOOGLE_SERVICE_ACCOUNT',
  'GOOGLE_APPLICATION_CREDENTIALS',
  'INSTATUS_API_KEY',
]

export function assertNodeEnv(env: Record<string, string | undefined>) {
  for (const key of Object.keys(env)) {
    const upper = key.toUpperCase()
    if (DENIED.some((denied) => upper.includes(denied))) {
      throw new Error(`node agent refuses ${key}`)
    }
  }
}

export type VlessNodeConfig = {
  enabled: boolean
  port: number
  grpcEndpoint: string
  inboundTag: string
  realityPublicKey: string
  shortIds: string[]
  sni: string
  fingerprint: 'chrome' | 'firefox' | 'safari' | 'ios' | 'android' | 'random'
}

export type Hysteria2NodeConfig = {
  enabled: boolean
  port: number
  authBindHost: string
  authPort: number
  statsUrl: string
  statsSecret: string
  sni: string
  obfs: 'none' | 'salamander'
  certMode: 'acme' | 'self-signed'
  certPinSha256?: string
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
  /** Idle session resume window in ms (default: 30 minutes = 1,800,000 ms). */
  idleMs: number
  /** Hard maximum session lifetime in ms for free tier (default: 6 hours = 21,600,000 ms). */
  freeSessionMaxTtlMs: number
  /** Hard maximum session lifetime in ms for paid tier (default: 24 hours = 86,400,000 ms). */
  paidSessionMaxTtlMs: number
  /** Optional UTC timestamp (ms) after which legacy v1 WireGuard tokens are rejected. */
  legacyV1SunsetAtMs: number | null
  apiBase?: string
  nodeSecret?: string
  metricsToken?: string
  instatusDsn?: string
  instatusRelease?: string
  wgDriver: 'memory' | 'cli'
  wgInterface: string
  wgPublicKey?: string
  dns: string
  freePeerMaxBytes: number
  maxPeers: number
  vless: VlessNodeConfig
  hysteria2: Hysteria2NodeConfig
}

export const DEFAULT_FREE_PEER_MAX_BYTES = 5 * 1024 * 1024 * 1024
export const DEFAULT_PEER_IDLE_MS = DEFAULT_SESSION_RESUME_IDLE_SECONDS * 1000
export const DEFAULT_FREE_SESSION_MAX_TTL_MS = DEFAULT_FREE_SESSION_MAX_TTL_SECONDS * 1000
export const DEFAULT_PAID_SESSION_MAX_TTL_MS = DEFAULT_PAID_SESSION_MAX_TTL_SECONDS * 1000
export const DEFAULT_MAX_PEERS = 500
export const MAX_ALLOWED_PEERS = 65_000

const NODE_LABEL_MAX = 48

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i)
    if (code <= 0x1f || code === 0x7f) {
      return true
    }
  }
  return false
}

export function readNodeLabel(raw: string | undefined): string {
  const label = raw?.trim() ?? ''
  if (!label) {
    return ''
  }
  if (label.length > NODE_LABEL_MAX || hasControlChar(label)) {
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

function parsePositiveMs(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback
  const n = Number(raw)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback
}

function parseOptionalTimestampMs(raw: string | undefined): number | null {
  const trimmed = raw?.trim()
  if (!trimmed) return null
  if (/^\d+$/.test(trimmed)) {
    const n = Number(trimmed)
    if (!Number.isSafeInteger(n) || n <= 0) return null
    return n < 10_000_000_000 ? n * 1000 : n
  }
  const parsed = Date.parse(trimmed)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

function parseShortIds(raw: string | undefined): string[] {
  if (!raw) return []
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^[a-fA-F0-9]{1,16}$/.test(s))
}

function parseFingerprint(
  raw: string | undefined,
): 'chrome' | 'firefox' | 'safari' | 'ios' | 'android' | 'random' {
  switch (raw?.trim().toLowerCase()) {
    case 'firefox':
    case 'safari':
    case 'ios':
    case 'android':
    case 'random':
      return raw.trim().toLowerCase() as 'firefox' | 'safari' | 'ios' | 'android' | 'random'
    default:
      return 'chrome'
  }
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
  const hostname = env.NODE_HOSTNAME ?? '127.0.0.1'

  const vlessEnabled = env.VLESS_ENABLED === 'true' || env.VLESS_ENABLED === '1'
  const vlessShortIds = parseShortIds(env.VLESS_REALITY_SHORT_IDS)
  const vless: VlessNodeConfig = {
    enabled: vlessEnabled,
    port: Number(env.VLESS_PORT ?? 443),
    grpcEndpoint: env.XRAY_API_ENDPOINT?.trim() || '127.0.0.1:10085',
    inboundTag: env.XRAY_INBOUND_TAG?.trim() || 'vless-reality-in',
    realityPublicKey: env.VLESS_REALITY_PUBLIC_KEY?.trim() || '',
    shortIds: vlessShortIds.length > 0 ? vlessShortIds : ['a1b2c3d4'],
    sni: env.VLESS_REALITY_SNI?.trim() || 'www.cloudflare.com',
    fingerprint: parseFingerprint(env.VLESS_REALITY_FINGERPRINT),
  }

  const hysteriaEnabled = env.HYSTERIA2_ENABLED === 'true' || env.HYSTERIA2_ENABLED === '1'
  const hysteria2: Hysteria2NodeConfig = {
    enabled: hysteriaEnabled,
    port: Number(env.HYSTERIA2_PORT ?? 443),
    // Strictly loopback-only: Hysteria 2 HTTP auth is never bound to a public interface
    authBindHost: '127.0.0.1',
    authPort: Number(env.HYSTERIA2_AUTH_PORT ?? 3003),
    statsUrl: env.HYSTERIA2_STATS_URL?.trim() || 'http://127.0.0.1:9999',
    statsSecret: env.HYSTERIA2_STATS_SECRET?.trim() || '',
    sni: env.HYSTERIA2_SNI?.trim() || hostname,
    obfs: env.HYSTERIA2_OBFS === 'salamander' ? 'salamander' : 'none',
    certMode: env.HYSTERIA2_CERT_MODE === 'self-signed' ? 'self-signed' : 'acme',
    certPinSha256: env.HYSTERIA2_CERT_PIN_SHA256?.trim() || undefined,
  }

  return {
    nodeId: env.NODE_ID ?? 'local-1',
    nodeLabel: readNodeLabel(env.NODE_LABEL),
    region: env.NODE_REGION ?? 'local',
    country: env.NODE_COUNTRY ?? 'ZZ',
    // Bind address for the agent HTTP server. Keep 0.0.0.0 for local
    // development; the deployed node binds 127.0.0.1 behind Caddy.
    host: env.NODE_BIND_HOST ?? '0.0.0.0',
    hostname,
    port: Number(env.NODE_PORT ?? 51820),
    agentUrl: env.NODE_AGENT_URL ?? 'http://127.0.0.1:3001',
    freeTier: env.NODE_FREE_TIER !== 'false',
    publicKeyPem,
    idleMs: parsePositiveMs(env.PEER_IDLE_MS, DEFAULT_PEER_IDLE_MS),
    freeSessionMaxTtlMs: parsePositiveMs(
      env.FREE_SESSION_MAX_TTL_MS,
      DEFAULT_FREE_SESSION_MAX_TTL_MS,
    ),
    paidSessionMaxTtlMs: parsePositiveMs(
      env.PAID_SESSION_MAX_TTL_MS,
      DEFAULT_PAID_SESSION_MAX_TTL_MS,
    ),
    legacyV1SunsetAtMs: parseOptionalTimestampMs(env.LEGACY_V1_SUNSET_AT),
    apiBase: env.API_BASE_URL,
    nodeSecret: env.NODE_SECRET,
    metricsToken: env.METRICS_TOKEN?.trim() || env.NODE_SECRET?.trim() || undefined,
    instatusDsn: env.INSTATUS_DSN?.trim() || undefined,
    instatusRelease: env.INSTATUS_RELEASE?.trim() || undefined,
    wgDriver: env.WG_DRIVER === 'cli' ? 'cli' : 'memory',
    wgInterface: env.WG_INTERFACE ?? 'wg0',
    wgPublicKey: env.WG_PUBLIC_KEY?.trim() || undefined,
    dns: env.NODE_DNS ?? '10.8.0.1',
    freePeerMaxBytes:
      Number.isFinite(parsedMaxBytes) && parsedMaxBytes > 0
        ? parsedMaxBytes
        : DEFAULT_FREE_PEER_MAX_BYTES,
    maxPeers,
    vless,
    hysteria2,
  }
}
