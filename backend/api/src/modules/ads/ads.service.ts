export const NONCE_TTL = 900
export const AD_TRANSACTION_TTL = 48 * 3600

export function newNonce(): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')
}
