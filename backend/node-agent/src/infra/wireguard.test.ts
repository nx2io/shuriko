import { describe, expect, spyOn, test } from 'bun:test'

import { generateWireGuardKeyPair, MemoryDriver, WgCliDriver } from './wireguard'

function mockSpawnResult(stdout: string, exitCode = 0) {
  return {
    stdout: new Blob([stdout]).stream(),
    stderr: new Blob(['']).stream(),
    exited: Promise.resolve(exitCode),
  } as unknown as ReturnType<typeof Bun.spawn>
}

describe('WireGuard drivers and key generation', () => {
  test('MemoryDriver manages peers, preserves existing transfer/handshake on re-add, and throttles by IP', async () => {
    const driver = new MemoryDriver()
    expect(await driver.isHealthy()).toBe(true)

    await driver.addPeer('pk-1', '10.8.0.2/32')
    driver.setHandshake('pk-1', 1_700_000_000_000)
    driver.setTransfer('pk-1', 1024, 2048)

    // Re-adding the same key preserves observed stats
    await driver.addPeer('pk-1', '10.8.0.2/32')
    expect(await driver.peers()).toEqual([
      {
        publicKey: 'pk-1',
        latestHandshake: 1_700_000_000_000,
        rxBytes: 1024,
        txBytes: 2048,
      },
    ])

    await driver.setPeerBandwidthLimit('10.8.0.2', 10)
    expect(driver.installed.get('pk-1')?.throttledMbps).toBe(10)

    driver.healthy = false
    expect(await driver.isHealthy()).toBe(false)

    await driver.removePeer('pk-1')
    expect(await driver.peers()).toEqual([])
  })

  test('WgCliDriver builds expected wg/tc commands and strips client endpoints from dump', async () => {
    const calls: string[][] = []
    const validServerPub = `${'A'.repeat(43)}=`
    const dumpOutput = [
      'server-priv\tserver-pub\t51820\toff',
      `peerA=\tpreshared\t198.51.100.77:55555\t10.8.0.2/32\t1700000123\t1234\t5678\t25`,
      `peerB=\tpreshared\t198.51.100.88:55556\t10.8.0.3/32\t0\tbad\t99\t25`,
    ].join('\n')

    const spy = spyOn(Bun, 'spawn').mockImplementation((cmd) => {
      const args = cmd as string[]
      calls.push(args)
      if (args[0] === 'wg' && args[1] === 'show' && args[3] === 'public-key') {
        return mockSpawnResult(`${validServerPub}\n`, 0)
      }
      if (args[0] === 'wg' && args[1] === 'show' && args[3] === 'dump') {
        return mockSpawnResult(dumpOutput, 0)
      }
      return mockSpawnResult('', 0)
    })

    try {
      const cli = new WgCliDriver('wg0')
      expect(await cli.publicKey()).toBe(validServerPub)
      expect(await cli.isHealthy()).toBe(true)

      await cli.addPeer('peerA=', '10.8.0.2/32')
      await cli.removePeer('peerA=')
      await cli.setPeerBandwidthLimit('10.8.0.2/32', 5)

      const peers = await cli.peers()
      expect(peers).toEqual([
        {
          publicKey: 'peerA=',
          latestHandshake: 1700000123 * 1000,
          rxBytes: 1234,
          txBytes: 5678,
        },
        {
          publicKey: 'peerB=',
          latestHandshake: null,
          rxBytes: 0,
          txBytes: 99,
        },
      ])
      expect(JSON.stringify(peers)).not.toContain('198.51.100.77')
      expect(JSON.stringify(peers)).not.toContain('198.51.100.88')

      expect(calls).toEqual([
        ['wg', 'show', 'wg0', 'public-key'],
        ['wg', 'show', 'wg0', 'public-key'],
        ['wg', 'set', 'wg0', 'peer', 'peerA=', 'allowed-ips', '10.8.0.2/32'],
        ['wg', 'set', 'wg0', 'peer', 'peerA=', 'remove'],
        [
          'tc',
          'filter',
          'replace',
          'dev',
          'wg0',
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
          '10.8.0.2/32',
          'police',
          'rate',
          '5mbit',
          'burst',
          '256k',
          'drop',
        ],
        ['wg', 'show', 'wg0', 'dump'],
      ])
    } finally {
      spy.mockRestore()
    }
  })

  test('WgCliDriver handles command failures, short keys, and missing tc gracefully', async () => {
    const spy = spyOn(Bun, 'spawn').mockImplementation((cmd) => {
      const args = cmd as string[]
      if (args[0] === 'tc') {
        throw new Error('tc not found')
      }
      if (args[3] === 'public-key') {
        return mockSpawnResult('short', 0)
      }
      return mockSpawnResult('', 1)
    })

    try {
      const cli = new WgCliDriver('wg0')
      expect(await cli.isHealthy()).toBe(false)
      await expect(cli.addPeer('peerA=', '10.8.0.2/32')).rejects.toThrow('wg command failed')
      await expect(cli.setPeerBandwidthLimit('10.8.0.2', 10)).resolves.toBeUndefined()
    } finally {
      spy.mockRestore()
    }

    const failHealthSpy = spyOn(Bun, 'spawn').mockImplementation(() => mockSpawnResult('', 1))
    try {
      const cli = new WgCliDriver('wg0')
      expect(await cli.isHealthy()).toBe(false)
    } finally {
      failHealthSpy.mockRestore()
    }
  })

  test('generateWireGuardKeyPair produces distinct valid 32-byte base64 X25519 keys', async () => {
    const a = await generateWireGuardKeyPair()
    const b = await generateWireGuardKeyPair()
    expect(a.publicKey).toMatch(/^[A-Za-z0-9+/]{43}=$/)
    expect(a.privateKey).toMatch(/^[A-Za-z0-9+/]{43}=$/)
    expect(a.publicKey).not.toBe(b.publicKey)
    expect(a.privateKey).not.toBe(b.privateKey)
  })
})
