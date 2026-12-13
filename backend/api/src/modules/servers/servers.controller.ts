import type { ApiDeps, NodeRecord } from '../../deps'
import { accountIsActive, sessionFrom } from '../../shared/access'
import { bearer, fail, safeEqual, type Status } from '../../shared/http'
import { heartbeatSchema } from './servers.schema'
import { agentOrigin, listNodes, NODE_TTL } from './servers.service'

export function serversController(deps: ApiDeps) {
  return {
    async list({ request, set }: { request: Request; set: Status }) {
      const session = await sessionFrom(deps, request)
      if (!session) {
        return fail(set, 401, 'unauthorized')
      }
      const account = (await deps.accounts.findById(session.account.id)) ?? session.account
      const paid = account.plan === 'paid' && accountIsActive(account, deps.clock.now())
      const nodes = await listNodes(deps.kv)
      const visible = (paid ? nodes : nodes.filter((node) => node.freeTier)).sort(
        (left, right) => left.load - right.load || left.id.localeCompare(right.id),
      )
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
      }
      await deps.kv.set(`node:${record.id}`, JSON.stringify(record), NODE_TTL)
      return { ok: true }
    },
  }
}
