import { describe, expect, test } from 'bun:test'

import { RSAPBSSA } from '@cloudflare/blindrsa-ts'

import { bytesToHex } from './bytes'
import {
  decodeInfo,
  DEFAULT_EXP_SLOT_SECONDS,
  encodeInfo,
  FREE_16M_MAX_BYTES,
  FREE_256M_MAX_BYTES,
  isFreeTier,
  isLegacyV1Allowed,
  quantizeExp,
  tokenSessionMaxBytes,
} from './info'
import { finalizeToken, prepareAndBlind, signBlinded, verifyToken } from './protocol'
import { loadTestSigningKey } from './test-key'

describe('token info', () => {
  test('round-trips canonical metadata and rejects reordered keys', () => {
    const bytes = encodeInfo({
      exp: 1_730_000_000,
      kid: '1',
      tier: 'free',
    })
    expect(new TextDecoder().decode(bytes)).toBe('{"exp":1730000000,"kid":"1","tier":"free","v":1}')
    expect(decodeInfo(bytes)).toEqual({
      v: 1,
      exp: 1_730_000_000,
      kid: '1',
      tier: 'free',
    })
    const reordered = new TextEncoder().encode('{"v":1,"exp":1730000000,"kid":"1","tier":"free"}')
    expect(() => decodeInfo(reordered)).toThrow('bad info')
  })

  test('quantizeExp maps timestamps in the same UTC slot to identical info bytes', () => {
    const slot = DEFAULT_EXP_SLOT_SECONDS // 6 hours
    const slotStart = 1_800_000_000 - (1_800_000_000 % slot)
    const early = quantizeExp(slotStart + 1, slot)
    const middle = quantizeExp(slotStart + 7_321, slot)
    const late = quantizeExp(slotStart + slot, slot)
    const nextSlot = quantizeExp(slotStart + slot + 1, slot)

    expect(early).toBe(middle)
    expect(middle).toBe(late)
    expect(early % slot).toBe(0)
    expect(quantizeExp(early, slot)).toBe(early) // idempotent on slot boundaries
    expect(nextSlot).toBe(early + slot)

    const infoA = encodeInfo({ exp: early, kid: '1', tier: 'free' })
    const infoB = encodeInfo({ exp: late, kid: '1', tier: 'free' })
    expect(Buffer.from(infoA).equals(Buffer.from(infoB))).toBe(true)
  })

  test('round-trips v2 canonical metadata without node ID and rejects invalid version/tier pairs', () => {
    const small = encodeInfo({ exp: 1_800_000_000, kid: '2', tier: 'free_16m' })
    expect(new TextDecoder().decode(small)).toBe(
      '{"exp":1800000000,"kid":"2","tier":"free_16m","v":2}',
    )
    expect(decodeInfo(small)).toEqual({
      v: 2,
      exp: 1_800_000_000,
      kid: '2',
      tier: 'free_16m',
    })

    const large = encodeInfo({ exp: 1_800_000_000, kid: '2', tier: 'free_256m', v: 2 })
    expect(decodeInfo(large)).toEqual({
      v: 2,
      exp: 1_800_000_000,
      kid: '2',
      tier: 'free_256m',
    })

    const paidV2 = encodeInfo({ exp: 1_800_000_000, kid: '2', tier: 'paid', v: 2 })
    expect(decodeInfo(paidV2)).toEqual({
      v: 2,
      exp: 1_800_000_000,
      kid: '2',
      tier: 'paid',
    })

    // Must reject node IDs or extra fields in blind token metadata
    const withNid = new TextEncoder().encode(
      '{"exp":1800000000,"kid":"2","nid":"eu-ie-1","tier":"free_16m","v":2}',
    )
    expect(() => decodeInfo(withNid)).toThrow('bad info')

    // Must reject cross-version tier mismatches
    expect(() => encodeInfo({ exp: 1_800_000_000, kid: '2', tier: 'free', v: 2 })).toThrow(
      'bad tier',
    )
    expect(() => encodeInfo({ exp: 1_800_000_000, kid: '2', tier: 'free_16m', v: 1 })).toThrow(
      'bad tier',
    )

    expect(isFreeTier('free')).toBe(true)
    expect(isFreeTier('free_16m')).toBe(true)
    expect(isFreeTier('free_256m')).toBe(true)
    expect(isFreeTier('paid')).toBe(false)
    expect(tokenSessionMaxBytes('free_16m')).toBe(FREE_16M_MAX_BYTES)
    expect(tokenSessionMaxBytes('free_256m')).toBe(FREE_256M_MAX_BYTES)
    expect(tokenSessionMaxBytes('paid')).toBeNull()

    expect(isLegacyV1Allowed(1000, null)).toBe(true)
    expect(isLegacyV1Allowed(1000, 2000)).toBe(true)
    expect(isLegacyV1Allowed(2000, 2000)).toBe(false)
  })
})

describe('partially blind tokens', () => {
  test('a library signature verifies without WebCrypto large-exponent import', async () => {
    const { privateKey, publicKey } = await loadTestSigningKey()
    const message = crypto.getRandomValues(new Uint8Array(32))
    const info = encodeInfo({ exp: 1_800_000_000, kid: '1', tier: 'paid' })
    const blinded = await prepareAndBlind(publicKey, message, info)
    const blindSignature = await signBlinded(privateKey, blinded.blindedMsg, info)
    const signature = await finalizeToken(publicKey, blindSignature, blinded.inv)
    expect(await verifyToken(publicKey, signature, blinded.prepared, info)).toBe(true)
    const other = encodeInfo({
      exp: 1_900_000_000,
      kid: '1',
      tier: 'free',
    })
    const second = await prepareAndBlind(publicKey, message, other)
    const secondSig = await finalizeToken(
      publicKey,
      await signBlinded(privateKey, second.blindedMsg, other),
      second.inv,
    )
    expect(await verifyToken(publicKey, secondSig, second.prepared, other)).toBe(true)

    const tampered = new Uint8Array(signature)
    tampered[tampered.length - 1] ^= 0x01
    expect(await verifyToken(publicKey, tampered, blinded.prepared, info)).toBe(false)
    expect(bytesToHex(signature).length).toBe(512)
  }, 30_000)

  test('records the client random tape in library order', async () => {
    const { publicKey } = await loadTestSigningKey()
    const message = new Uint8Array(32).fill(7)
    const info = encodeInfo({ exp: 1_800_000_000, kid: '1', tier: 'free' })
    const tape: number[] = []
    const original = crypto.getRandomValues.bind(crypto)
    crypto.getRandomValues = (<T extends ArrayBufferView>(array: T) => {
      const filled = original(array)
      const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength)
      tape.push(bytes.length)
      return filled
    }) as typeof crypto.getRandomValues
    try {
      const suite = RSAPBSSA.SHA384.PSS.Randomized({
        supportsRSARAW: false,
      })
      suite.prepare(message)
      const prepared = suite.prepare(message)
      await suite.blind(publicKey, prepared, info)
    } finally {
      crypto.getRandomValues = original
    }
    expect(tape[0]).toBe(32)
    expect(tape[1]).toBe(32)
    expect(tape[2]).toBe(48)
    expect(tape.slice(3).every((length) => length === 256)).toBe(true)
  }, 30_000)
})
