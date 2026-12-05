export type Status = { status?: number | string }

export function fail(set: Status, status: number, error: string) {
  set.status = status
  return { error }
}

export function bearer(header: string | null): string | null {
  if (!header?.startsWith('Bearer ')) {
    return null
  }
  const token = header.slice('Bearer '.length).trim()
  return token.length > 0 ? token : null
}

export function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left)
  const b = Buffer.from(right)
  if (a.length !== b.length) {
    crypto.timingSafeEqual(a, a)
    return false
  }
  return crypto.timingSafeEqual(a, b)
}

export function clientIp(request: Request): string {
  const raw = request.headers.get('x-forwarded-for')
  if (raw) {
    const hops = raw
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part.length > 0)
    if (hops.length > 0) {
      // Rightmost hop is appended by the trusted reverse proxy and cannot be spoofed by clients.
      return hops[hops.length - 1]!
    }
  }
  return request.headers.get('x-real-ip')?.trim() || 'local'
}

export function clientBucket(request: Request, salt: string): string {
  const ip = clientIp(request)
  return new Bun.CryptoHasher('sha256').update(`${salt}\0${ip}`).digest('hex').slice(0, 32)
}
