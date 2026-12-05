import { keyPairFromPrivatePem } from './keys'

let cached: Promise<CryptoKeyPair> | undefined

/** Dev/test signing key committed in testdata. Not a production key. */
export function loadTestSigningKey(): Promise<CryptoKeyPair> {
  cached ??= readKey()
  return cached
}

async function readKey(): Promise<CryptoKeyPair> {
  const file = Bun.file(new URL('../testdata/signing-key.pem', import.meta.url))
  if (!(await file.exists())) {
    throw new Error(
      'missing packages/token/testdata/signing-key.pem; run packages/token/scripts/generate-signing-key',
    )
  }
  return keyPairFromPrivatePem(await file.text())
}
