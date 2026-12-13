import { importPublicKeyPem } from '@vpn/token'

import { createNode } from './app'
import { generateWireGuardKeyPair, MemoryDriver, WgCliDriver } from './infra/wireguard'
import { calculateLoadPercent, loadNodeEnv } from './shared/env'
import { Logger } from './shared/log'

const env = loadNodeEnv(process.env)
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
const node = createNode({
  publicKey,
  driver,
  clock: { now: () => Date.now() },
  serverPublicKey,
  endpoint: `${env.hostname}:${env.port}`,
  dns: env.dns,
  idleMs: env.idleMs,
  freePeerMaxBytes: env.freePeerMaxBytes,
  maxPeers: env.maxPeers,
  log,
  nodeId: env.nodeId,
  region: env.region,
  metricsToken: env.metricsToken,
})

function loadFigure(): number {
  return calculateLoadPercent(node.sessions.size, env.maxPeers)
}

async function heartbeat() {
  if (!env.apiBase || !env.nodeSecret) {
    return
  }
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
    }),
  })
}

setInterval(() => {
  node.sweep().catch(() => {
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
    heartbeat().catch(() => {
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
