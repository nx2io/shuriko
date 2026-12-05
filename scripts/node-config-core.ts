/**
 * Pure core logic for the Shuriko VPN standardized node configuration generator.
 *
 * Enforces the `<country>-<city-code>-<nn>` node ID naming standard (e.g. `us-dal-01`) and
 * validates all fields against the control-plane heartbeat schema
 * (`backend/api/src/modules/servers/servers.schema.ts`) and bare-metal bootstrap rules
 * (`infra/systemd/node/node.sh`).
 */

export interface CityPreset {
  name: string
  code: string
  region: string
}

export interface CountryPreset {
  code: string
  name: string
  defaultRegion: string
  cities: readonly CityPreset[]
}

export interface NodeIdentityInput {
  country: string
  cityCode?: string
  index: number
  region: string
  freeTier: boolean
}

export interface NodeDeploymentInput {
  hostname: string
  apiBaseUrl: string
  nodeSecret: string
  tokenPublicKeyFile: string
  nodePort: number
  nodeAgentPort: number
  maxPeers: number
}

export interface GeneratedNodeConfig {
  nodeId: string
  country: string
  cityCode?: string
  index: number
  region: string
  freeTier: boolean
  mode: 'identity' | 'full'
  deployment?: NodeDeploymentInput & {
    nodeAgentUrl: string
  }
}

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; error: string }

export const NODE_ID_REGEX = /^[a-z0-9-]{1,64}$/
export const NODE_REGION_REGEX = /^[a-z0-9-]{1,32}$/
export const NODE_COUNTRY_REGEX = /^[A-Z]{2}$/
export const CITY_CODE_REGEX = /^[a-z0-9]{2,5}$/

export const DEFAULT_NODE_PORT = 51820
export const DEFAULT_NODE_AGENT_PORT = 3001
export const DEFAULT_MAX_PEERS = 500
export const MAX_ALLOWED_PEERS = 65_000
export const DEFAULT_TOKEN_PUBLIC_KEY_FILE = '/etc/shuriko-node/signing-public.pem'
export const DEFAULT_NODE_SECRET_PLACEHOLDER = 'replace-with-production-node-secret'

export const DENIED_ENV_PATTERNS = [
  'FIRESTORE',
  'FIREBASE',
  'REDIS_URL',
  'TOKEN_SIGNING_KEY_PEM',
  'GOOGLE_SERVICE_ACCOUNT',
  'GOOGLE_APPLICATION_CREDENTIALS',
] as const

export const COUNTRY_PRESETS: readonly CountryPreset[] = [
  {
    code: 'US',
    name: 'United States',
    defaultRegion: 'us-central',
    cities: [
      { name: 'Dallas', code: 'dal', region: 'us-central' },
      { name: 'Ashburn', code: 'iad', region: 'us-east' },
      { name: 'New York', code: 'nyc', region: 'us-east' },
      { name: 'Los Angeles', code: 'lax', region: 'us-west' },
      { name: 'San Jose', code: 'sjc', region: 'us-west' },
      { name: 'Chicago', code: 'chi', region: 'us-central' },
      { name: 'Seattle', code: 'sea', region: 'us-west' },
      { name: 'Miami', code: 'mia', region: 'us-east' },
    ],
  },
  {
    code: 'DE',
    name: 'Germany',
    defaultRegion: 'eu-central',
    cities: [
      { name: 'Frankfurt', code: 'fra', region: 'eu-central' },
      { name: 'Berlin', code: 'ber', region: 'eu-central' },
      { name: 'Munich', code: 'muc', region: 'eu-central' },
    ],
  },
  {
    code: 'JP',
    name: 'Japan',
    defaultRegion: 'ap-northeast',
    cities: [
      { name: 'Tokyo', code: 'tyo', region: 'ap-northeast' },
      { name: 'Osaka', code: 'osa', region: 'ap-northeast' },
    ],
  },
  {
    code: 'GB',
    name: 'United Kingdom',
    defaultRegion: 'eu-west',
    cities: [
      { name: 'London', code: 'lon', region: 'eu-west' },
      { name: 'Manchester', code: 'man', region: 'eu-west' },
    ],
  },
  {
    code: 'NL',
    name: 'Netherlands',
    defaultRegion: 'eu-west',
    cities: [{ name: 'Amsterdam', code: 'ams', region: 'eu-west' }],
  },
  {
    code: 'SG',
    name: 'Singapore',
    defaultRegion: 'ap-southeast',
    cities: [{ name: 'Singapore', code: 'sin', region: 'ap-southeast' }],
  },
  {
    code: 'CA',
    name: 'Canada',
    defaultRegion: 'ca-central',
    cities: [
      { name: 'Toronto', code: 'tor', region: 'toronto' },
      { name: 'Montreal', code: 'mtl', region: 'montreal' },
      { name: 'Vancouver', code: 'van', region: 'vancouver' },
    ],
  },
  {
    code: 'FR',
    name: 'France',
    defaultRegion: 'eu-west',
    cities: [
      { name: 'Paris', code: 'par', region: 'eu-west' },
      { name: 'Marseille', code: 'mrs', region: 'eu-west' },
    ],
  },
  {
    code: 'CH',
    name: 'Switzerland',
    defaultRegion: 'eu-central',
    cities: [
      { name: 'Zurich', code: 'zrh', region: 'eu-central' },
      { name: 'Geneva', code: 'gva', region: 'eu-central' },
    ],
  },
  {
    code: 'SE',
    name: 'Sweden',
    defaultRegion: 'eu-north',
    cities: [{ name: 'Stockholm', code: 'sto', region: 'eu-north' }],
  },
  {
    code: 'FI',
    name: 'Finland',
    defaultRegion: 'eu-north',
    cities: [{ name: 'Helsinki', code: 'hel', region: 'eu-north' }],
  },
  {
    code: 'AU',
    name: 'Australia',
    defaultRegion: 'ap-southeast',
    cities: [
      { name: 'Sydney', code: 'syd', region: 'sydney' },
      { name: 'Melbourne', code: 'mel', region: 'melbourne' },
    ],
  },
  {
    code: 'IN',
    name: 'India',
    defaultRegion: 'ap-south',
    cities: [
      { name: 'Mumbai', code: 'bom', region: 'ap-south' },
      { name: 'Bangalore', code: 'blr', region: 'ap-south' },
    ],
  },
  {
    code: 'KR',
    name: 'South Korea',
    defaultRegion: 'ap-northeast',
    cities: [{ name: 'Seoul', code: 'sel', region: 'ap-northeast' }],
  },
  {
    code: 'BR',
    name: 'Brazil',
    defaultRegion: 'sa-east',
    cities: [{ name: 'Sao Paulo', code: 'gru', region: 'sa-east' }],
  },
  {
    code: 'AE',
    name: 'United Arab Emirates',
    defaultRegion: 'me-central',
    cities: [{ name: 'Dubai', code: 'dxb', region: 'dubai' }],
  },
]

export function findCountryPreset(code: string): CountryPreset | undefined {
  const upper = code.trim().toUpperCase()
  return COUNTRY_PRESETS.find((preset) => preset.code === upper)
}

export function findCityPreset(
  country: CountryPreset | undefined,
  rawCity: string,
): CityPreset | undefined {
  if (!country) return undefined
  const lower = rawCity.trim().toLowerCase()
  return country.cities.find((city) => city.code === lower || city.name.toLowerCase() === lower)
}

export function validateCountryCode(raw: string): ValidationResult<string> {
  const normalized = raw.trim().toUpperCase()
  if (!NODE_COUNTRY_REGEX.test(normalized)) {
    return {
      ok: false,
      error: 'Country must be a 2-letter ISO-3166 alpha-2 code (e.g. US, DE, JP, GB).',
    }
  }
  return { ok: true, value: normalized }
}

export function suggestCityCode(cityNameOrCode: string): string {
  const cleaned = cityNameOrCode
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
  if (cleaned.length <= 3) return cleaned
  return cleaned.slice(0, 3)
}

export function validateCityCode(raw: string): ValidationResult<string> {
  const normalized = raw.trim().toLowerCase()
  if (!CITY_CODE_REGEX.test(normalized)) {
    return {
      ok: false,
      error:
        'City code must be 2-5 lowercase letters or digits (recommended 3-letter IATA code like dal, fra, tyo).',
    }
  }
  return { ok: true, value: normalized }
}

export function validateOptionalCityCode(
  raw: string | undefined,
): ValidationResult<string | undefined> {
  const trimmed = raw?.trim() ?? ''
  if (!trimmed) {
    return { ok: true, value: undefined }
  }
  return validateCityCode(trimmed)
}

export function validateNodeIndex(raw: string): ValidationResult<number> {
  const trimmed = raw.trim()
  if (!/^\d+$/.test(trimmed)) {
    return {
      ok: false,
      error: 'Node number must be a positive integer (e.g. 1, 2, 10).',
    }
  }
  const parsed = Number.parseInt(trimmed, 10)
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 9999) {
    return {
      ok: false,
      error: 'Node number must be between 1 and 9999.',
    }
  }
  return { ok: true, value: parsed }
}

export function formatNodeIndex(index: number): string {
  return String(index).padStart(2, '0')
}

export function buildNodeId(country: string, cityCode: string | undefined, index: number): string {
  const cleanCity = cityCode?.trim().toLowerCase()
  const parts = cleanCity
    ? [country.toLowerCase(), cleanCity, formatNodeIndex(index)]
    : [country.toLowerCase(), formatNodeIndex(index)]
  const nodeId = parts.join('-')
  if (!NODE_ID_REGEX.test(nodeId)) {
    throw new Error(
      `Generated NODE_ID "${nodeId}" does not match control-plane pattern ${NODE_ID_REGEX}`,
    )
  }
  return nodeId
}

export function validateRegion(raw: string): ValidationResult<string> {
  const normalized = raw
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
  if (!NODE_REGION_REGEX.test(normalized)) {
    return {
      ok: false,
      error:
        'Region must be 1-32 lowercase letters, digits, or hyphens (e.g. us-central, eu-west, ap-northeast).',
    }
  }
  return { ok: true, value: normalized }
}

export function validateHostname(raw: string): ValidationResult<string> {
  const trimmed = raw.trim()
  if (trimmed.length === 0 || trimmed.length > 255) {
    return {
      ok: false,
      error:
        'Hostname must be between 1 and 255 characters (public IPv4/IPv6 literal or DNS name).',
    }
  }
  if (trimmed.includes('://') || /[\s/\\]/.test(trimmed)) {
    return {
      ok: false,
      error:
        'Enter only the IP address or domain name without scheme or path (e.g. 203.0.113.10 or us-dal-01.vpn.example.com).',
    }
  }
  return { ok: true, value: trimmed }
}

export function validateApiBaseUrl(raw: string): ValidationResult<string> {
  const trimmed = raw.trim().replace(/\/+$/, '')
  if (!trimmed) {
    return {
      ok: false,
      error: 'API_BASE_URL is required (e.g. https://api.shurikovpn.com).',
    }
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return {
        ok: false,
        error: 'API_BASE_URL must start with https:// or http://.',
      }
    }
    return { ok: true, value: trimmed }
  } catch {
    return {
      ok: false,
      error: 'API_BASE_URL must be a valid URL (e.g. https://api.shurikovpn.com).',
    }
  }
}

export function validatePort(raw: string, label: string): ValidationResult<number> {
  const trimmed = raw.trim()
  if (!/^\d+$/.test(trimmed)) {
    return { ok: false, error: `${label} must be an integer between 1 and 65535.` }
  }
  const parsed = Number.parseInt(trimmed, 10)
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    return { ok: false, error: `${label} must be between 1 and 65535.` }
  }
  return { ok: true, value: parsed }
}

export function validateMaxPeers(raw: string): ValidationResult<number> {
  const trimmed = raw.trim()
  if (!/^\d+$/.test(trimmed)) {
    return {
      ok: false,
      error: `MAX_PEERS must be an integer between 1 and ${MAX_ALLOWED_PEERS}.`,
    }
  }
  const parsed = Number.parseInt(trimmed, 10)
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_ALLOWED_PEERS) {
    return {
      ok: false,
      error: `MAX_PEERS must be between 1 and ${MAX_ALLOWED_PEERS}.`,
    }
  }
  return { ok: true, value: parsed }
}

export function formatAgentUrl(hostname: string, agentPort: number): string {
  const isBareIpv6 = hostname.includes(':') && !hostname.startsWith('[') && !hostname.endsWith(']')
  const hostPart = isBareIpv6 ? `[${hostname}]` : hostname
  const url = `https://${hostPart}:${agentPort}`
  if (url.length < 8 || url.length > 200) {
    throw new Error(
      `Derived NODE_AGENT_URL length (${url.length}) must be between 8 and 200 characters.`,
    )
  }
  return url
}

export function buildNodeConfig(
  identity: NodeIdentityInput,
  deployment?: NodeDeploymentInput,
): GeneratedNodeConfig {
  const countryCheck = validateCountryCode(identity.country)
  if (!countryCheck.ok) throw new Error(countryCheck.error)

  const cityCheck = validateOptionalCityCode(identity.cityCode)
  if (!cityCheck.ok) throw new Error(cityCheck.error)

  const indexCheck = validateNodeIndex(String(identity.index))
  if (!indexCheck.ok) throw new Error(indexCheck.error)

  const regionCheck = validateRegion(identity.region)
  if (!regionCheck.ok) throw new Error(regionCheck.error)

  const nodeId = buildNodeId(countryCheck.value, cityCheck.value, indexCheck.value)

  if (!deployment) {
    return {
      nodeId,
      country: countryCheck.value,
      cityCode: cityCheck.value,
      index: indexCheck.value,
      region: regionCheck.value,
      freeTier: identity.freeTier,
      mode: 'identity',
    }
  }

  const hostCheck = validateHostname(deployment.hostname)
  if (!hostCheck.ok) throw new Error(hostCheck.error)

  const apiCheck = validateApiBaseUrl(deployment.apiBaseUrl)
  if (!apiCheck.ok) throw new Error(apiCheck.error)

  const portCheck = validatePort(String(deployment.nodePort), 'NODE_PORT')
  if (!portCheck.ok) throw new Error(portCheck.error)

  const agentPortCheck = validatePort(String(deployment.nodeAgentPort), 'NODE_AGENT_PORT')
  if (!agentPortCheck.ok) throw new Error(agentPortCheck.error)

  const maxPeersCheck = validateMaxPeers(String(deployment.maxPeers))
  if (!maxPeersCheck.ok) throw new Error(maxPeersCheck.error)

  const tokenPublicKeyFile = deployment.tokenPublicKeyFile.trim() || DEFAULT_TOKEN_PUBLIC_KEY_FILE
  const nodeSecret = deployment.nodeSecret.trim() || DEFAULT_NODE_SECRET_PLACEHOLDER
  const nodeAgentUrl = formatAgentUrl(hostCheck.value, agentPortCheck.value)

  return {
    nodeId,
    country: countryCheck.value,
    cityCode: cityCheck.value,
    index: indexCheck.value,
    region: regionCheck.value,
    freeTier: identity.freeTier,
    mode: 'full',
    deployment: {
      hostname: hostCheck.value,
      apiBaseUrl: apiCheck.value,
      nodeSecret,
      tokenPublicKeyFile,
      nodePort: portCheck.value,
      nodeAgentPort: agentPortCheck.value,
      maxPeers: maxPeersCheck.value,
      nodeAgentUrl,
    },
  }
}

function formatEnvValue(value: string): string {
  if (value === '' || /[\s#"'`$\\]/.test(value)) {
    return JSON.stringify(value)
  }
  return value
}

export function assertSafeRenderedEnv(content: string): void {
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const eqIdx = line.indexOf('=')
    if (eqIdx <= 0) continue
    const key = line.slice(0, eqIdx).trim().toUpperCase()
    for (const denied of DENIED_ENV_PATTERNS) {
      if (key.includes(denied)) {
        throw new Error(
          `Refusing to emit prohibited control-plane environment key "${key}" (matches "${denied}").`,
        )
      }
    }
  }
}

export function renderNodeEnv(config: GeneratedNodeConfig): string {
  const lines: string[] = []

  if (config.mode === 'identity' || !config.deployment) {
    lines.push(
      '# ==============================================================================',
      `# Shuriko VPN — Node Identity Configuration (${config.nodeId})`,
      '# Standard format: <country>[-<city-code>]-<nn>',
      '# ==============================================================================',
      `NODE_ID=${formatEnvValue(config.nodeId)}`,
      `NODE_REGION=${formatEnvValue(config.region)}`,
      `NODE_COUNTRY=${formatEnvValue(config.country)}`,
      `NODE_FREE_TIER=${config.freeTier ? 'true' : 'false'}`,
      `# Suggested DNS hostname: ${config.nodeId}.vpn.example.com`,
    )
  } else {
    const dep = config.deployment
    lines.push(
      '# ==============================================================================',
      `# Shuriko VPN — Bare-Metal Node Configuration (${config.nodeId})`,
      '# Generated by: bun run node:config',
      '# Deploy with : sudo ./infra/systemd/node/node.sh',
      '# ==============================================================================',
      '',
      '# --- Required Node Identity & Endpoints ---',
      `NODE_ID=${formatEnvValue(config.nodeId)}`,
      `NODE_REGION=${formatEnvValue(config.region)}`,
      `NODE_COUNTRY=${formatEnvValue(config.country)}`,
      `NODE_HOSTNAME=${formatEnvValue(dep.hostname)}`,
      '',
      '# --- Control Plane Connection ---',
      `API_BASE_URL=${formatEnvValue(dep.apiBaseUrl)}`,
      `NODE_SECRET=${formatEnvValue(dep.nodeSecret)}`,
      '',
      '# --- Blind-Token Public Key (SPKI PEM) ---',
      `TOKEN_PUBLIC_KEY_FILE=${formatEnvValue(dep.tokenPublicKeyFile)}`,
      '',
      '# --- Tier, Capacity & Network Settings ---',
      `NODE_FREE_TIER=${config.freeTier ? 'true' : 'false'}`,
      dep.maxPeers !== DEFAULT_MAX_PEERS
        ? `MAX_PEERS=${dep.maxPeers}`
        : `# MAX_PEERS=${DEFAULT_MAX_PEERS}`,
      dep.nodePort !== DEFAULT_NODE_PORT
        ? `NODE_PORT=${dep.nodePort}`
        : `# NODE_PORT=${DEFAULT_NODE_PORT}`,
      dep.nodeAgentPort !== DEFAULT_NODE_AGENT_PORT
        ? `NODE_AGENT_PORT=${dep.nodeAgentPort}`
        : `# NODE_AGENT_PORT=${DEFAULT_NODE_AGENT_PORT}`,
      dep.nodeAgentPort !== DEFAULT_NODE_AGENT_PORT
        ? `NODE_AGENT_URL=${formatEnvValue(dep.nodeAgentUrl)}`
        : `# NODE_AGENT_URL=${formatEnvValue(dep.nodeAgentUrl)}`,
      '',
      '# --- Optional Advanced Defaults ---',
      '# INTERNAL_AGENT_PORT=3002',
      '# NODE_BIND_HOST=127.0.0.1',
      '# FREE_PEER_MAX_BYTES=2147483648',
      '# PEER_IDLE_MS=180000',
      '# WG_INTERFACE=wg0',
      '# WG_ADDRESS=10.8.0.1/16',
      '# WG_SUBNET=10.8.0.0/16',
      '# NODE_DNS=10.8.0.1',
    )
  }

  const rendered = `${lines.join('\n')}\n`
  assertSafeRenderedEnv(rendered)
  return rendered
}

export interface CliArgs {
  help: boolean
  country?: string
  city?: string
  index?: string
  region?: string
  tier?: 'free' | 'pro'
  full: boolean
  hostname?: string
  apiBaseUrl?: string
  nodeSecret?: string
  tokenPublicKeyFile?: string
  nodePort?: string
  nodeAgentPort?: string
  maxPeers?: string
  out?: string
  force: boolean
}

export function parseCliArgs(argv: string[]): CliArgs {
  const args: CliArgs = {
    help: false,
    full: false,
    force: false,
  }

  const readValue = (flag: string, arg: string, idxRef: { i: number }): string => {
    const eq = arg.indexOf('=')
    if (eq !== -1) {
      const val = arg.slice(eq + 1)
      if (!val) throw new Error(`Missing value for ${flag}`)
      return val
    }
    const next = argv[++idxRef.i]
    if (!next || next.startsWith('-')) {
      throw new Error(`Missing value for ${flag}`)
    }
    return next
  }

  const idxRef = { i: 0 }
  for (; idxRef.i < argv.length; idxRef.i++) {
    const arg = argv[idxRef.i]
    if (arg === '-h' || arg === '--help') {
      args.help = true
    } else if (arg === '--full') {
      args.full = true
    } else if (arg === '--force' || arg === '-y') {
      args.force = true
    } else if (arg === '--country' || arg.startsWith('--country=')) {
      args.country = readValue('--country', arg, idxRef)
    } else if (arg === '--city' || arg.startsWith('--city=')) {
      args.city = readValue('--city', arg, idxRef)
    } else if (arg === '--index' || arg.startsWith('--index=')) {
      args.index = readValue('--index', arg, idxRef)
    } else if (arg === '--region' || arg.startsWith('--region=')) {
      args.region = readValue('--region', arg, idxRef)
    } else if (arg === '--tier' || arg.startsWith('--tier=')) {
      const val = readValue('--tier', arg, idxRef).trim().toLowerCase()
      if (val !== 'free' && val !== 'pro') {
        throw new Error(`Invalid --tier "${val}". Expected "free" or "pro".`)
      }
      args.tier = val
    } else if (arg === '--hostname' || arg.startsWith('--hostname=')) {
      args.hostname = readValue('--hostname', arg, idxRef)
    } else if (arg === '--api-url' || arg.startsWith('--api-url=')) {
      args.apiBaseUrl = readValue('--api-url', arg, idxRef)
    } else if (arg === '--node-secret' || arg.startsWith('--node-secret=')) {
      args.nodeSecret = readValue('--node-secret', arg, idxRef)
    } else if (arg === '--token-key-file' || arg.startsWith('--token-key-file=')) {
      args.tokenPublicKeyFile = readValue('--token-key-file', arg, idxRef)
    } else if (arg === '--port' || arg.startsWith('--port=')) {
      args.nodePort = readValue('--port', arg, idxRef)
    } else if (arg === '--agent-port' || arg.startsWith('--agent-port=')) {
      args.nodeAgentPort = readValue('--agent-port', arg, idxRef)
    } else if (arg === '--max-peers' || arg.startsWith('--max-peers=')) {
      args.maxPeers = readValue('--max-peers', arg, idxRef)
    } else if (arg === '--out' || arg.startsWith('--out=')) {
      args.out = readValue('--out', arg, idxRef)
    } else {
      throw new Error(`Unknown argument: ${arg}. Run with --help for usage.`)
    }
  }

  return args
}
