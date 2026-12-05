import { bitLength, concat, i2osp, modPow, os2ip, timingSafeEqual, utf8 } from './bytes'

const HASH = 'SHA-384'
const H_LEN = 48
export const SALT_LEN = 48

async function sha384(data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest(HASH, data.slice().buffer))
}

async function mgf1(seed: Uint8Array, length: number): Promise<Uint8Array> {
  const counter = new Uint8Array(4)
  const chunks: Uint8Array[] = []
  const count = Math.ceil(length / H_LEN)
  for (let i = 0; i < count; i++) {
    new DataView(counter.buffer).setUint32(0, i)
    chunks.push(await sha384(concat([seed, counter])))
  }
  return concat(chunks).subarray(0, length)
}

function xor(left: Uint8Array, right: Uint8Array): Uint8Array {
  const out = new Uint8Array(left.length)
  for (let i = 0; i < left.length; i++) {
    out[i] = left[i]! ^ right[i]!
  }
  return out
}

/** EMSA-PSS-VERIFY from RFC 8017, SHA-384, salt length 48. */
export async function emsaPssVerify(
  message: Uint8Array,
  em: Uint8Array,
  emBits: number,
): Promise<boolean> {
  const emLen = Math.ceil(emBits / 8)
  if (emLen < H_LEN + SALT_LEN + 2 || em.length !== emLen) {
    return false
  }
  if (em[em.length - 1] !== 0xbc) {
    return false
  }
  const maskedLen = emLen - H_LEN - 1
  const maskedDb = em.subarray(0, maskedLen)
  const hash = em.subarray(maskedLen, maskedLen + H_LEN)
  const unusedBits = 8 * emLen - emBits
  if ((maskedDb[0]! & (0xff << (8 - unusedBits))) !== 0) {
    return false
  }
  const db = xor(maskedDb, await mgf1(hash, maskedLen))
  db[0] = db[0]! & (0xff >> unusedBits)
  const padLen = emLen - H_LEN - SALT_LEN - 2
  for (let i = 0; i < padLen; i++) {
    if (db[i] !== 0) {
      return false
    }
  }
  if (db[padLen] !== 0x01) {
    return false
  }
  const salt = db.subarray(maskedLen - SALT_LEN)
  const mHash = await sha384(message)
  const prime = concat([new Uint8Array(8), mHash, salt])
  const expected = await sha384(prime)
  return timingSafeEqual(expected, hash)
}

/**
 * Partially-blind public exponent from draft-amjad-cfrg-partially-blind-rsa. Matches
 *
 * @cloudflare/blindrsa-ts derivePublicKey.
 */
export async function deriveExponent(modulus: bigint, info: Uint8Array): Promise<bigint> {
  const nBits = bitLength(modulus)
  const modulusLen = nBits >> 3
  const lambdaLen = nBits >> 4
  const hkdfLen = lambdaLen + 16
  const input = concat([utf8('key'), info, new Uint8Array([0])])
  const salt = i2osp(modulus, modulusLen)
  const key = await crypto.subtle.importKey('raw', input, 'HKDF', false, ['deriveBits'])
  const expanded = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'HKDF', hash: HASH, salt, info: utf8('PBRSA') },
      key,
      hkdfLen * 8,
    ),
  )
  expanded[0] = expanded[0]! & 0x3f
  expanded[lambdaLen - 1] = expanded[lambdaLen - 1]! | 0x01
  return os2ip(expanded.subarray(0, lambdaLen))
}

export function messagePrime(info: Uint8Array, prepared: Uint8Array): Uint8Array {
  const length = new Uint8Array(4)
  new DataView(length.buffer).setUint32(0, info.length)
  return concat([utf8('msg'), length, info, prepared])
}

/** RSASSA-PSS verify under the partially-blind derived exponent. */
export async function verifyPartiallyBlind(
  modulus: bigint,
  signature: Uint8Array,
  prepared: Uint8Array,
  info: Uint8Array,
): Promise<boolean> {
  const nBits = bitLength(modulus)
  const k = Math.ceil(nBits / 8)
  if (signature.length !== k) {
    return false
  }
  const representative = os2ip(signature)
  if (representative >= modulus) {
    return false
  }
  const derived = await deriveExponent(modulus, info)
  const emBits = nBits - 1
  const emLen = Math.ceil(emBits / 8)
  let encoded: Uint8Array
  try {
    encoded = i2osp(modPow(representative, derived, modulus), emLen)
  } catch {
    return false
  }
  return emsaPssVerify(messagePrime(info, prepared), encoded, emBits)
}

export function unblind(
  modulus: bigint,
  blindSignature: Uint8Array,
  inverse: Uint8Array,
): Uint8Array {
  const k = Math.ceil(bitLength(modulus) / 8)
  if (blindSignature.length !== k || inverse.length !== k) {
    throw new Error('unexpected input size')
  }
  const signature = (os2ip(blindSignature) * os2ip(inverse)) % modulus
  return i2osp(signature, k)
}
