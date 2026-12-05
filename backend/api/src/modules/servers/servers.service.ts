import type { NodeRecord } from '../../deps'
import type { Kv } from '../../infra/store'

export const NODE_TTL = 90

export async function listNodes(kv: Kv): Promise<NodeRecord[]> {
  const nodes: NodeRecord[] = []
  for (const key of await kv.keys('node:')) {
    const raw = await kv.get(key)
    if (raw) {
      nodes.push(JSON.parse(raw) as NodeRecord)
    }
  }
  return nodes
}

export function agentOrigin(value: string, appEnv: string): string | null {
  try {
    const url = new URL(value)
    if (url.username || url.password) {
      return null
    }
    if (url.protocol === 'https:' || (appEnv === 'development' && url.protocol === 'http:')) {
      return url.origin
    }
    return null
  } catch {
    return null
  }
}
