import type { AppConfig } from './config'
import type { AppCheckVerifier } from './infra/app-check'
import type { GoogleIdTokenVerifier, GoogleOAuthCodeExchanger } from './infra/google'
import type { Identity } from './infra/identity'
import type { LimitSource } from './infra/limits'
import type { AdVerifier } from './infra/ssv'
import type { AccountStore, Kv } from './infra/store'
import type { Telemetry } from './infra/telemetry'
import type { BillingGateway } from './modules/billing/billing.provider'
import type { AccountEntitlementRepository } from './modules/billing/entitlement.repository'
import type { Clock } from './shared/clock'
import type { Logger } from './shared/log'
import type { Metrics } from './shared/metrics'

export type Signer = {
  kid: string
  publicKeyPem: string
  modulusBytes: number
  sign(blinded: Uint8Array, info: Uint8Array): Promise<Uint8Array>
}

export type WireGuardProtocolInfo = {
  enabled: boolean
  healthy: boolean
  port: number
}

export type VlessProtocolInfo = {
  enabled: boolean
  healthy: boolean
  port: number
  flow: 'xtls-rprx-vision'
  realityPublicKey: string
  shortIds: string[]
  sni: string
  fingerprint?: string
}

export type Hysteria2ProtocolInfo = {
  enabled: boolean
  healthy: boolean
  port: number
  sni: string
  obfs?: 'none' | 'salamander'
  certMode?: 'acme' | 'self-signed'
  certPinSha256?: string
}

export type NodeProtocols = {
  wireguard?: WireGuardProtocolInfo
  vless?: VlessProtocolInfo
  hysteria2?: Hysteria2ProtocolInfo
}

export type NodeRecord = {
  id: string
  label?: string
  region: string
  country: string
  endpoint: string
  publicKey: string
  load: number
  freeTier: boolean
  agentUrl: string
  protocols?: NodeProtocols
}

export type ApiDeps = {
  config: AppConfig
  accounts: AccountStore
  kv: Kv
  /** Dedicated store for spent:* blind-token tombstones when REDEEM_REDIS_URL is set; defaults to kv. */
  redeemKv?: Kv
  clock: Clock
  signer: Signer
  billing: BillingGateway
  entitlements: AccountEntitlementRepository
  ads: AdVerifier
  limits: LimitSource
  appCheck: AppCheckVerifier
  log: Logger
  metrics: Metrics
  /** Set only when Instatus reporting is configured. */
  telemetry?: Telemetry
  identity: Identity
  googleAuth: GoogleIdTokenVerifier
  googleOAuth: GoogleOAuthCodeExchanger
}
