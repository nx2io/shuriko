import { expect, test } from 'bun:test'

import { RSAPBSSA } from '@cloudflare/blindrsa-ts'

import { bytesToHex, i2osp } from './bytes'
import { encodeInfo } from './info'
import { exportPublicKeyPem, publicModulus } from './keys'
import { finalizeToken, signBlinded, verifyToken } from './protocol'
import { deriveExponent } from './pss'
import { loadTestSigningKey } from './test-key'

const VECTOR_PATH = new URL('../../../clients/core/src/test/resources/vector.json', import.meta.url)

async function buildVector(
  privateKey: CryptoKey,
  publicKey: CryptoKey,
  seed: number,
  messageFill: number,
  infoObj: { exp: number; kid: string; tier: 'free' | 'paid' },
) {
  const message = new Uint8Array(32).fill(messageFill)
  const info = encodeInfo(infoObj)
  const tape: Uint8Array[] = []
  let state = seed
  const original = crypto.getRandomValues.bind(crypto)
  crypto.getRandomValues = (<T extends ArrayBufferView>(array: T) => {
    const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength)
    for (let i = 0; i < bytes.length; i++) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      bytes[i] = state & 0xff
    }
    tape.push(new Uint8Array(bytes))
    return array
  }) as typeof crypto.getRandomValues

  let prepared: Uint8Array
  let blindedMsg: Uint8Array
  let inv: Uint8Array
  try {
    const suite = RSAPBSSA.SHA384.PSS.Randomized({ supportsRSARAW: false })
    prepared = suite.prepare(message)
    const blinded = await suite.blind(publicKey, prepared, info)
    blindedMsg = blinded.blindedMsg
    inv = blinded.inv
  } finally {
    crypto.getRandomValues = original
  }

  const blindSig = await signBlinded(privateKey, blindedMsg, info)
  const signature = await finalizeToken(publicKey, blindSig, inv)
  expect(await verifyToken(publicKey, signature, prepared, info)).toBe(true)
  expect(bytesToHex(prepared.subarray(0, 32))).toBe(bytesToHex(tape[0]!))

  const modulus = await publicModulus(publicKey)
  const derivedExp = await deriveExponent(modulus, info)

  return {
    messageHex: bytesToHex(message),
    infoUtf8: new TextDecoder().decode(info),
    derivedExponentHex: bytesToHex(i2osp(derivedExp, 128)),
    tapeHex: tape.map((entry) => bytesToHex(entry)),
    preparedHex: bytesToHex(prepared),
    blindedHex: bytesToHex(blindedMsg),
    invHex: bytesToHex(inv),
    blindSigHex: bytesToHex(blindSig),
    signatureHex: bytesToHex(signature),
  }
}

test('writes shared client vectors for Kotlin and iOS Swift blind-token tests', async () => {
  const { privateKey, publicKey } = await loadTestSigningKey()
  const freeVector = await buildVector(privateKey, publicKey, 0xc0ffee, 9, {
    exp: 1_800_000_000,
    kid: '1',
    tier: 'free',
  })
  const paidVector = await buildVector(privateKey, publicKey, 0xdecafbad, 0x42, {
    exp: 1_800_021_600,
    kid: '1',
    tier: 'paid',
  })

  const vector = {
    publicKeyPem: await exportPublicKeyPem(publicKey),
    n: (await publicModulus(publicKey)).toString(16),
    ...freeVector,
    paidVector,
  }
  await Bun.write(VECTOR_PATH, `${JSON.stringify(vector, null, 2)}\n`)
}, 30_000)
