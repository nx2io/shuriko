import { RSAPBSSA } from '@cloudflare/blindrsa-ts'

import { publicModulus } from './keys'
import { unblind, verifyPartiallyBlind } from './pss'

export const TOKEN_VARIANT = 'RSAPBSSA-SHA384-PSS-Randomized'

const suite = RSAPBSSA.SHA384.PSS.Randomized({ supportsRSARAW: false })

export type BlindedToken = {
  prepared: Uint8Array
  blindedMsg: Uint8Array
  inv: Uint8Array
}

export async function prepareAndBlind(
  publicKey: CryptoKey,
  message: Uint8Array,
  info: Uint8Array,
): Promise<BlindedToken> {
  const prepared = suite.prepare(message)
  const blinded = await suite.blind(publicKey, prepared, info)
  return { prepared, blindedMsg: blinded.blindedMsg, inv: blinded.inv }
}

export async function signBlinded(
  privateKey: CryptoKey,
  blindedMsg: Uint8Array,
  info: Uint8Array,
): Promise<Uint8Array> {
  return suite.blindSign(privateKey, blindedMsg, info)
}

export async function finalizeToken(
  publicKey: CryptoKey,
  blindSignature: Uint8Array,
  inverse: Uint8Array,
): Promise<Uint8Array> {
  return unblind(await publicModulus(publicKey), blindSignature, inverse)
}

export async function verifyToken(
  publicKey: CryptoKey,
  signature: Uint8Array,
  prepared: Uint8Array,
  info: Uint8Array,
): Promise<boolean> {
  return verifyPartiallyBlind(await publicModulus(publicKey), signature, prepared, info)
}
