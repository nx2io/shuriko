import type { ApiDeps, NodeProtocols, NodeRecord } from '../../deps'
import { accountIsActive, sessionFrom } from '../../shared/access'
import { bearer, fail, safeEqual, type Status } from '../../shared/http'
import { heartbeatSchema } from './servers.schema'
import { agentOrigin, listNodes, NODE_TTL } from './servers.service'

function resolveNodeProtocols(node: NodeRecord): NodeProtocols {
  if (node.protocols) {
    return node.protocols
  }
  const portText = node.endpoint.slice(node.endpoint.lastIndexOf(':') + 1)
  const port = Number.parseInt(portText, 10)
  return {
    wireguard: {
      enabled: true,
      healthy: true,
      port: Number.isInteger(port) && port >= 1 && port <= 65535 ? port : 51820,
    },
  }
}

function hasHealthyWireGuard(protocols: NodeProtocols): boolean {
  if (!protocols.wireguard) {
    return false
  }
  return protocols.wireguard.enabled && protocols.wireguard.healthy
}

function hasAnyHealthyProtocol(protocols: NodeProtocols): boolean {
  return (
    Boolean(protocols.wireguard?.enabled && protocols.wireguard.healthy) ||
    Boolean(protocols.vless?.enabled && protocols.vless.healthy) ||
    Boolean(protocols.hysteria2?.enabled && protocols.hysteria2.healthy)
  )
}

export function serversController(deps: ApiDeps) {
  return {
    async list({ request, set }: { request: Request; set: Status }) {
      const session = await sessionFrom(deps, request)
      if (!session) {
        return fail(set, 401, 'unauthorized')
      }
      const account = (await deps.accounts.findById(session.account.id)) ?? session.account
      const paid = account.plan === 'paid' && accountIsActive(account, deps.clock.now())
      const url = new URL(request.url)
      const includeMultiProtocol =
        url.searchParams.get('includeMultiProtocol') === 'true' ||
        url.searchParams.get('includeMultiProtocol') === '1'

      const nodes = await listNodes(deps.kv)
      const visible = nodes
        .filter((node) => {
          if (!paid && !node.freeTier) {
            return false
          }
          const protocols = resolveNodeProtocols(node)
          if (includeMultiProtocol) {
            return hasAnyHealthyProtocol(protocols)
          }
          // Legacy WireGuard-only callers only receive nodes where WireGuard is healthy
          return hasHealthyWireGuard(protocols)
        })
        .sort((left, right) => left.load - right.load || left.id.localeCompare(right.id))

      return {
        servers: visible.map((node) => ({
          id: node.id,
          ...(node.label ? { label: node.label } : {}),
          region: node.region,
          country: node.country,
          endpoint: node.endpoint,
          publicKey: node.publicKey,
          load: node.load,
          freeTier: node.freeTier,
          agentUrl: node.agentUrl,
          protocols: resolveNodeProtocols(node),
        })),
      }
    },

    async heartbeat({ body, request, set }: { body: unknown; request: Request; set: Status }) {
      const secret = bearer(request.headers.get('authorization'))
      if (!secret || !safeEqual(secret, deps.config.nodeSecret)) {
        return fail(set, 401, 'unauthorized')
      }
      const parsed = heartbeatSchema.safeParse(body)
      if (!parsed.success) {
        return fail(set, 400, 'invalid_request')
      }
      const agentUrl = agentOrigin(parsed.data.agentUrl, deps.config.appEnv)
      if (!agentUrl) {
        return fail(set, 400, 'invalid_request')
      }
      const protocols: NodeProtocols = parsed.data.protocols ?? {
        wireguard: {
          enabled: true,
          healthy: true,
          port: parsed.data.port,
        },
      }
      const record: NodeRecord = {
        id: parsed.data.nodeId,
        ...(parsed.data.label ? { label: parsed.data.label } : {}),
        region: parsed.data.region,
        country: parsed.data.country,
        endpoint: `${parsed.data.hostname}:${parsed.data.port}`,
        publicKey: parsed.data.publicKey,
        load: parsed.data.load,
        freeTier: parsed.data.freeTier,
        agentUrl,
        protocols,
      }
      await deps.kv.set(`node:${record.id}`, JSON.stringify(record), NODE_TTL)
      return { ok: true }
    },
  }
}
