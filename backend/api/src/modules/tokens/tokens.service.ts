import { encodeInfo, signBlinded } from '@vpn/token'

import type { ApiDeps, Signer } from '../../deps'

const GRANT_TTL = 120

export async function issueGrant(
  deps: ApiDeps,
  accountId: string,
  tier: 'free' | 'paid',
  exp: number,
) {
  const info = encodeInfo({ exp, kid: deps.signer.kid, tier })
  const grantId = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')
  await deps.kv.set(
    `grant:${grantId}`,
    JSON.stringify({
      accountId,
      info: Buffer.from(info).toString('base64'),
    }),
    GRANT_TTL,
  )
  return {
    grantId,
    info: Buffer.from(info).toString('base64'),
    publicKey: deps.signer.publicKeyPem,
    kid: deps.signer.kid,
  }
}

export async function signerFromPrivateKey(
  privateKey: CryptoKey,
  publicKeyPem: string,
  kid: string,
): Promise<Signer> {
  const jwk = await crypto.subtle.exportKey('jwk', privateKey)
  const modulus = BigInt(`0x${Buffer.from(jwk.n ?? '', 'base64url').toString('hex')}`)
  return {
    kid,
    publicKeyPem,
    modulusBytes: Math.ceil(modulus.toString(2).length / 8),
    sign: (blinded, info) => signBlinded(privateKey, blinded, info),
  }
}
