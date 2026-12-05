export type SsvParts = {
  content: string
  signature: string
  keyId: string
  customData: string
  transactionId: string
}

/** AdMob puts `signature` and `key_id` last. The signed bytes are the raw query before `signature`. */
export function splitSsvQuery(query: string): SsvParts | null {
  const signatureAt = query.indexOf('signature=')
  if (signatureAt < 0) {
    return null
  }
  const content = query.slice(0, signatureAt > 0 ? signatureAt - 1 : 0)
  const params = new URLSearchParams(query)
  const signature = params.get('signature')
  const keyId = params.get('key_id')
  const customData = params.get('custom_data') ?? ''
  const transactionId = params.get('transaction_id')
  if (!signature || !keyId || !transactionId) {
    return null
  }
  return { content, signature, keyId, customData, transactionId }
}

export function derToRaw(der: Uint8Array, size = 32): Uint8Array | null {
  if (der.length < 8 || der[0] !== 0x30) {
    return null
  }
  let offset = 2
  if ((der[1] ?? 0) & 0x80) {
    return null
  }
  const readInteger = (): Uint8Array | null => {
    if (der[offset] !== 0x02) {
      return null
    }
    const length = der[offset + 1] ?? 0
    offset += 2
    let bytes = der.subarray(offset, offset + length)
    offset += length
    if (bytes[0] === 0x00) {
      bytes = bytes.subarray(1)
    }
    if (bytes.length > size) {
      return null
    }
    const padded = new Uint8Array(size)
    padded.set(bytes, size - bytes.length)
    return padded
  }
  const r = readInteger()
  const s = readInteger()
  if (!r || !s) {
    return null
  }
  const raw = new Uint8Array(size * 2)
  raw.set(r, 0)
  raw.set(s, size)
  return raw
}

export function rawToDer(raw: Uint8Array): Uint8Array {
  const size = raw.length / 2
  const encode = (value: Uint8Array) => {
    let bytes = value
    while (bytes.length > 1 && bytes[0] === 0) {
      bytes = bytes.subarray(1)
    }
    const needsPad = (bytes[0] ?? 0) & 0x80
    const body = needsPad ? new Uint8Array([0, ...bytes]) : bytes
    return new Uint8Array([0x02, body.length, ...body])
  }
  const r = encode(raw.subarray(0, size))
  const s = encode(raw.subarray(size))
  const length = r.length + s.length
  return new Uint8Array([0x30, length, ...r, ...s])
}

export async function verifyEcdsaDer(
  publicKey: CryptoKey,
  signature: string,
  content: string,
): Promise<boolean> {
  const normalized = signature.replace(/-/g, '+').replace(/_/g, '/')
  const der = Buffer.from(normalized, 'base64')
  const raw = derToRaw(new Uint8Array(der))
  if (!raw) {
    return false
  }
  return crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    publicKey,
    raw,
    new TextEncoder().encode(content),
  )
}

export type AdVerifier = {
  verify(query: string): Promise<SsvParts | null>
}

export class KeyedAdVerifier implements AdVerifier {
  constructor(private readonly keys: () => Promise<Map<string, CryptoKey>>) {}

  async verify(query: string): Promise<SsvParts | null> {
    const parts = splitSsvQuery(query)
    if (!parts) {
      return null
    }
    const key = (await this.keys()).get(parts.keyId)
    if (!key) {
      return null
    }
    const ok = await verifyEcdsaDer(key, parts.signature, parts.content)
    return ok ? parts : null
  }
}

export async function importEcSpki(pem: string): Promise<CryptoKey> {
  const body = pem
    .replace(/\\n/g, '')
    .replace(/-----BEGIN [^-]+-----/g, '')
    .replace(/-----END [^-]+-----/g, '')
    .replace(/\s+/g, '')
  return crypto.subtle.importKey(
    'spki',
    Buffer.from(body, 'base64'),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify'],
  )
}

export function googleAdKeyLoader(
  fetchImpl: typeof fetch = fetch,
): () => Promise<Map<string, CryptoKey>> {
  let cache: { at: number; keys: Map<string, CryptoKey> } | null = null
  return async () => {
    if (cache && Date.now() - cache.at < 86_400_000) {
      return cache.keys
    }
    const response = await fetchImpl('https://www.gstatic.com/admob/reward/verifier-keys.json')
    if (!response.ok) {
      throw new Error('admob keys unavailable')
    }
    const body = (await response.json()) as {
      keys?: { keyId: number; pem: string }[]
    }
    const keys = new Map<string, CryptoKey>()
    for (const key of body.keys ?? []) {
      keys.set(String(key.keyId), await importEcSpki(key.pem))
    }
    cache = { at: Date.now(), keys }
    return keys
  }
}

export async function signSsv(privateKey: CryptoKey, content: string): Promise<string> {
  const raw = new Uint8Array(
    await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      privateKey,
      new TextEncoder().encode(content),
    ),
  )
  return Buffer.from(rawToDer(raw)).toString('base64')
}
