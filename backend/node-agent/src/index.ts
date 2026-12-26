// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 KYRAZO LLC and contributors
// Additional terms under AGPL section 7 apply. See ADDITIONAL_TERMS.md.
import { createErrorSender, reportCrashes } from '@vpn/error-report'
import { importPublicKeyPem } from '@vpn/token'

import { createNode } from './app'
import { HysteriaHttpDriver } from './infra/hysteria'
import { HttpCentralRedeemer } from './infra/redeem-client'
import { generateWireGuardKeyPair, MemoryDriver, WgCliDriver } from './infra/wireguard'
import { XrayGrpcDriver } from './infra/xray'
import { calculateLoadPercent, loadNodeEnv } from './shared/env'
import { Logger } from './shared/log'

const env = loadNodeEnv(process.env)
const errors = createErrorSender({
  dsn: env.instatusDsn,
  service: 'shuriko-node',
  release: env.instatusRelease,
  tags: { node: env.nodeId },
})
if (errors) {
  reportCrashes(errors)
}
const publicKey = await importPublicKeyPem(env.publicKeyPem)
const driver = env.wgDriver === 'cli' ? new WgCliDriver(env.wgInterface) : new MemoryDriver()
const serverPublicKey =
  env.wgPublicKey ??
  (driver instanceof WgCliDriver
    ? await driver.publicKey()
    : (await generateWireGuardKeyPair()).publicKey)
const log = new Logger((line) => {
  console.log(line)
})

const redeemer =
  env.apiBase && env.nodeSecret
    ? new HttpCentralRedeemer({
        apiBase: env.apiBase,
        nodeSecret: env.nodeSecret,
      })
    : undefined

const xray = env.vless.enabled
  ? new XrayGrpcDriver({
      endpoint: env.vless.grpcEndpoint,
      inboundTag: env.vless.inboundTag,
    })
  : undefined

const hysteria = env.hysteria2.enabled
  ? new HysteriaHttpDriver({
      statsUrl: env.hysteria2.statsUrl,
      secret: env.hysteria2.statsSecret,
    })
  : undefined

const node = createNode({
  publicKey,
  driver,
  clock: { now: () => Date.now() },
  serverPublicKey,
  endpoint: `${env.hostname}:${env.port}`,
  hostname: env.hostname,
  wgPort: env.port,
  dns: env.dns,
  idleMs: env.idleMs,
  freePeerMaxBytes: env.freePeerMaxBytes,
  freeSessionMaxTtlMs: env.freeSessionMaxTtlMs,
  paidSessionMaxTtlMs: env.paidSessionMaxTtlMs,
  legacyV1SunsetAtMs: env.legacyV1SunsetAtMs,
  maxPeers: env.maxPeers,
  log,
  onUnexpectedError: (error) => errors?.capture(error),
  nodeId: env.nodeId,
  region: env.region,
  metricsToken: env.metricsToken,
  redeemer,
  xray,
  vlessConfig: env.vless,
  hysteria,
  hysteriaConfig: env.hysteria2,
})

function loadFigure(): number {
  return calculateLoadPercent(node.sessions.size, env.maxPeers)
}

async function heartbeat() {
  if (!env.apiBase || !env.nodeSecret) {
    return
  }
  const protocols = await node.protocolHealth()
  await fetch(`${env.apiBase}/v1/internal/nodes/heartbeat`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${env.nodeSecret}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      nodeId: env.nodeId,
      ...(env.nodeLabel ? { label: env.nodeLabel } : {}),
      region: env.region,
      country: env.country,
      hostname: env.hostname,
      port: env.port,
      publicKey: serverPublicKey,
      load: loadFigure(),
      activePeers: node.sessions.size,
      freeTier: env.freeTier,
      agentUrl: env.agentUrl,
      protocols,
    }),
  })
}

setInterval(() => {
  node.sweep().catch((error) => {
    errors?.capture(error)
    log.info({
      msg: 'error',
      route: '/sweep',
      status: 500,
      err: 'sweep_failed',
    })
  })
}, 30_000)

if (env.apiBase && env.nodeSecret) {
  setInterval(() => {
    heartbeat().catch((error) => {
      errors?.capture(error)
      log.info({
        msg: 'error',
        route: '/heartbeat',
        status: 502,
        err: 'heartbeat_failed',
      })
    })
  }, 30_000)
}

node.app.listen({
  port: Number(process.env.PORT ?? 3001),
  hostname: env.host,
})

if (env.hysteria2.enabled) {
  // Strictly bound to 127.0.0.1 — never exposed through Caddy or public interfaces.
  node.hysteriaAuthApp.listen({
    port: env.hysteria2.authPort,
    hostname: '127.0.0.1',
  })
}
