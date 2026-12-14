// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test';
import { createIpRateLimiter } from './rateLimit.ts';

describe('@vpn/landing IP rate limiter', () => {
    test('enforces maxRequests within sliding window, isolates keys, and resets after windowMs', () => {
        const limiter = createIpRateLimiter({ windowMs: 1000, maxRequests: 2 });

        expect(limiter.check('1.2.3.4', 100)).toBe(true);
        expect(limiter.check('1.2.3.4', 200)).toBe(true);
        expect(limiter.check('1.2.3.4', 300)).toBe(false);

        // Distinct IP is unaffected
        expect(limiter.check('5.6.7.8', 300)).toBe(true);

        // Empty IP maps to shared 'anonymous' bucket
        expect(limiter.check('', 300)).toBe(true);
        expect(limiter.check('', 400)).toBe(true);
        expect(limiter.check('', 500)).toBe(false);

        // Window expires strictly (> cutoff): at 1100, timestamp 100 is pruned (cutoff = 100)
        expect(limiter.check('1.2.3.4', 1100)).toBe(true);
        expect(limiter.check('1.2.3.4', 1150)).toBe(false);
    });
});
