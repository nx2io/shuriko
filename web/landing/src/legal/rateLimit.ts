// SPDX-License-Identifier: AGPL-3.0-only

export interface IpRateLimiter {
    check: (ipKey: string, nowMs?: number) => boolean;
}

export function createIpRateLimiter(options?: {
    windowMs?: number;
    maxRequests?: number;
}): IpRateLimiter {
    const windowMs = options?.windowMs ?? 60_000;
    const maxRequests = options?.maxRequests ?? 10;
    const hits = new Map<string, number[]>();

    function check(ipKey: string, nowMs = Date.now()): boolean {
        const key = String(ipKey || 'anonymous');
        const cutoff = nowMs - windowMs;
        const timestamps = (hits.get(key) || []).filter((ts) => ts > cutoff);

        if (timestamps.length >= maxRequests) {
            hits.set(key, timestamps);
            return false;
        }

        timestamps.push(nowMs);
        hits.set(key, timestamps);
        return true;
    }

    return { check };
}
