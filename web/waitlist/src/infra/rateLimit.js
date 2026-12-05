export function createIpRateLimiter(options = {}) {
  const windowMs = options.windowMs ?? 60_000
  const maxRequests = options.maxRequests ?? 10
  const hits = new Map()

  function check(ipKey, nowMs = Date.now()) {
    const key = String(ipKey || 'anonymous')
    const cutoff = nowMs - windowMs
    const timestamps = (hits.get(key) || []).filter((ts) => ts > cutoff)

    if (timestamps.length >= maxRequests) {
      hits.set(key, timestamps)
      return false
    }

    timestamps.push(nowMs)
    hits.set(key, timestamps)
    return true
  }

  return { check }
}
