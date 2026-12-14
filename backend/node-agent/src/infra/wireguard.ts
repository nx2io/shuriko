export type PeerStat = {
  publicKey: string
  latestHandshake: number | null
  rxBytes?: number
  txBytes?: number
}

export interface WireGuard {
  addPeer(publicKey: string, allowedIps: string): Promise<void>
  removePeer(publicKey: string): Promise<void>
  peers(): Promise<PeerStat[]>
  setPeerBandwidthLimit?(address: string, rateMbps: number): Promise<void>
  isHealthy?(): Promise<boolean>
}

export class MemoryDriver implements WireGuard {
  healthy = true
  readonly installed = new Map<
    string,
    {
      allowedIps: string
      latestHandshake: number | null
      rxBytes: number
      txBytes: number
      throttledMbps: number | null
    }
  >()

  async addPeer(publicKey: string, allowedIps: string): Promise<void> {
    const current = this.installed.get(publicKey)
    this.installed.set(publicKey, {
      allowedIps,
      latestHandshake: current?.latestHandshake ?? null,
      rxBytes: current?.rxBytes ?? 0,
      txBytes: current?.txBytes ?? 0,
      throttledMbps: current?.throttledMbps ?? null,
    })
  }

  async removePeer(publicKey: string): Promise<void> {
    this.installed.delete(publicKey)
  }

  async peers(): Promise<PeerStat[]> {
    return [...this.installed.entries()].map(([publicKey, peer]) => ({
      publicKey,
      latestHandshake: peer.latestHandshake,
      rxBytes: peer.rxBytes,
      txBytes: peer.txBytes,
    }))
  }

  async setPeerBandwidthLimit(address: string, rateMbps: number): Promise<void> {
    for (const peer of this.installed.values()) {
      if (peer.allowedIps.startsWith(address)) {
        peer.throttledMbps = rateMbps
      }
    }
  }

  async isHealthy(): Promise<boolean> {
    return this.healthy
  }

  setHandshake(publicKey: string, latestHandshake: number | null) {
    const peer = this.installed.get(publicKey)
    if (peer) {
      peer.latestHandshake = latestHandshake
    }
  }

  setTransfer(publicKey: string, rxBytes: number, txBytes: number) {
    const peer = this.installed.get(publicKey)
    if (peer) {
      peer.rxBytes = rxBytes
      peer.txBytes = txBytes
    }
  }
}

async function wg(args: string[]): Promise<string> {
  const process = Bun.spawn(['wg', ...args], {
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const stdout = await new Response(process.stdout).text()
  const code = await process.exited
  if (code !== 0) {
    throw new Error('wg command failed')
  }
  return stdout
}

export class WgCliDriver implements WireGuard {
  constructor(private readonly iface: string) {}

  async publicKey(): Promise<string> {
    return (await wg(['show', this.iface, 'public-key'])).trim()
  }

  async addPeer(publicKey: string, allowedIps: string): Promise<void> {
    await wg(['set', this.iface, 'peer', publicKey, 'allowed-ips', allowedIps])
  }

  async removePeer(publicKey: string): Promise<void> {
    await wg(['set', this.iface, 'peer', publicKey, 'remove'])
  }

  async peers(): Promise<PeerStat[]> {
    const dump = await wg(['show', this.iface, 'dump'])
    const lines = dump.trim().split('\n').slice(1)
    return lines.filter(Boolean).map((line) => {
      const columns = line.split('\t')
      const handshake = Number(columns[4] ?? 0)
      const rxBytes = Number(columns[5] ?? 0)
      const txBytes = Number(columns[6] ?? 0)
      // columns[2] is the client endpoint. It is the user's real address and is not retained.
      return {
        publicKey: columns[0] ?? '',
        latestHandshake: handshake > 0 ? handshake * 1000 : null,
        rxBytes: Number.isFinite(rxBytes) ? rxBytes : 0,
        txBytes: Number.isFinite(txBytes) ? txBytes : 0,
      }
    })
  }

  async setPeerBandwidthLimit(address: string, rateMbps: number): Promise<void> {
    try {
      const cleanIp = address.split('/')[0] ?? address
      const proc = Bun.spawn(
        [
          'tc',
          'filter',
          'replace',
          'dev',
          this.iface,
          'protocol',
          'ip',
          'parent',
          '1:',
          'prio',
          '1',
          'u32',
          'match',
          'ip',
          'dst',
          `${cleanIp}/32`,
          'police',
          'rate',
          `${rateMbps}mbit`,
          'burst',
          '256k',
          'drop',
        ],
        { stdout: 'ignore', stderr: 'ignore' },
      )
      await proc.exited
    } catch {
      // Ignore if tc is not available in container environment
    }
  }

  async isHealthy(): Promise<boolean> {
    try {
      const pub = await this.publicKey()
      return pub.length >= 40
    } catch {
      return false
    }
  }
}

export async function generateWireGuardKeyPair(): Promise<{
  publicKey: string
  privateKey: string
}> {
  const pair = (await crypto.subtle.generateKey({ name: 'X25519' }, true, [
    'deriveBits',
  ])) as CryptoKeyPair
  const privateJwk = await crypto.subtle.exportKey('jwk', pair.privateKey)
  const privateKey = Buffer.from(privateJwk.d ?? '', 'base64url').toString('base64')
  const publicKey = Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey)).toString(
    'base64',
  )
  return { publicKey, privateKey }
}
