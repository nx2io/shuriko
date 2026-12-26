import { describe, expect, test } from 'bun:test';

import {
    DEFAULT_EXP_SLOT_SECONDS,
    DEFAULT_FREE_16M_MONTHLY_TOKENS,
    DEFAULT_FREE_256M_MONTHLY_TOKENS,
    DEFAULT_FREE_SESSION_MAX_TTL_SECONDS,
    DEFAULT_FREE_V1_MAX_BYTES,
    DEFAULT_PAID_SESSION_MAX_TTL_SECONDS,
    DEFAULT_SESSION_RESUME_IDLE_SECONDS,
    decodeInfo,
    encodeInfo,
    FREE_16M_MAX_BYTES,
    FREE_256M_MAX_BYTES,
    FREE_TOKEN_BUDGET_BASE_QUOTA_BYTES,
    isFreeTier,
    isLegacyV1Allowed,
    quantizeExp,
    tokenSessionMaxBytes,
} from './info';

describe('token info metadata & policy helpers', () => {
    test('exposes canonical tier byte caps, token budgets, and resume TTL constants', () => {
        expect(DEFAULT_EXP_SLOT_SECONDS).toBe(21_600);
        expect(FREE_16M_MAX_BYTES).toBe(16 * 1024 * 1024);
        expect(FREE_256M_MAX_BYTES).toBe(256 * 1024 * 1024);
        expect(DEFAULT_FREE_V1_MAX_BYTES).toBe(5 * 1024 * 1024 * 1024);
        expect(FREE_TOKEN_BUDGET_BASE_QUOTA_BYTES).toBe(2 * 1024 * 1024 * 1024);
        expect(DEFAULT_FREE_16M_MONTHLY_TOKENS).toBe(128);
        expect(DEFAULT_FREE_256M_MONTHLY_TOKENS).toBe(8);
        expect(DEFAULT_SESSION_RESUME_IDLE_SECONDS).toBe(1800);
        expect(DEFAULT_FREE_SESSION_MAX_TTL_SECONDS).toBe(21_600);
        expect(DEFAULT_PAID_SESSION_MAX_TTL_SECONDS).toBe(86_400);
    });

    test('isFreeTier distinguishes free tiers from paid', () => {
        expect(isFreeTier('free')).toBe(true);
        expect(isFreeTier('free_16m')).toBe(true);
        expect(isFreeTier('free_256m')).toBe(true);
        expect(isFreeTier('paid')).toBe(false);
    });

    test('isLegacyV1Allowed enforces optional sunset timestamp strictly', () => {
        expect(isLegacyV1Allowed(0, null)).toBe(true);
        expect(isLegacyV1Allowed(10_000, null)).toBe(true);
        expect(isLegacyV1Allowed(1_999, 2_000)).toBe(true);
        expect(isLegacyV1Allowed(2_000, 2_000)).toBe(false);
        expect(isLegacyV1Allowed(2_001, 2_000)).toBe(false);
    });

    test('tokenSessionMaxBytes returns per-tier ceilings and custom v1 fallback', () => {
        expect(tokenSessionMaxBytes('paid')).toBeNull();
        expect(tokenSessionMaxBytes('free_16m')).toBe(FREE_16M_MAX_BYTES);
        expect(tokenSessionMaxBytes('free_256m')).toBe(FREE_256M_MAX_BYTES);
        expect(tokenSessionMaxBytes('free')).toBe(DEFAULT_FREE_V1_MAX_BYTES);
        expect(tokenSessionMaxBytes('free', 512 * 1024 * 1024)).toBe(512 * 1024 * 1024);
    });

    test('quantizeExp validates inputs and quantizes timestamps up to slot boundaries', () => {
        expect(quantizeExp(0, 3600)).toBe(0);
        expect(quantizeExp(1, 3600)).toBe(3600);
        expect(quantizeExp(3600, 3600)).toBe(3600);
        expect(quantizeExp(3601, 3600)).toBe(7200);

        expect(() => quantizeExp(-1)).toThrow('bad exp');
        expect(() => quantizeExp(1.5)).toThrow('bad exp');
        expect(() => quantizeExp(Number.MAX_SAFE_INTEGER + 1)).toThrow('bad exp');
        expect(() => quantizeExp(100, 0)).toThrow('bad slot');
        expect(() => quantizeExp(100, -60)).toThrow('bad slot');
        expect(() => quantizeExp(100, 1.5)).toThrow('bad slot');
    });

    test('encodeInfo validates exp, kid, version, and tier invariants', () => {
        const encoded = encodeInfo({ exp: 1_800_000_000, kid: 'key_2026.01-a', tier: 'paid' });
        expect(decodeInfo(encoded)).toEqual({
            v: 1,
            exp: 1_800_000_000,
            kid: 'key_2026.01-a',
            tier: 'paid',
        });

        expect(() => encodeInfo({ exp: -1, kid: '1', tier: 'free' })).toThrow('bad exp');
        expect(() => encodeInfo({ exp: 1.25, kid: '1', tier: 'free' })).toThrow('bad exp');
        expect(() => encodeInfo({ exp: 100, kid: '', tier: 'free' })).toThrow('bad kid');
        expect(() => encodeInfo({ exp: 100, kid: 'a'.repeat(33), tier: 'free' })).toThrow(
            'bad kid',
        );
        expect(() => encodeInfo({ exp: 100, kid: 'bad/kid', tier: 'free' })).toThrow('bad kid');
        expect(() => encodeInfo({ exp: 100, kid: '1', tier: 'free', v: 2 })).toThrow('bad tier');
        expect(() => encodeInfo({ exp: 100, kid: '1', tier: 'free_256m', v: 1 })).toThrow(
            'bad tier',
        );
        expect(() =>
            encodeInfo({ exp: 100, kid: '1', tier: 'free', v: 3 as unknown as 1 }),
        ).toThrow('bad version');
    });

    test('decodeInfo rejects malformed JSON, non-canonical formatting, and invalid fields', () => {
        const enc = new TextEncoder();
        expect(() => decodeInfo(enc.encode('not json'))).toThrow('bad info');
        expect(() => decodeInfo(enc.encode('null'))).toThrow('bad info');
        expect(() => decodeInfo(enc.encode('[]'))).toThrow('bad info');
        expect(() => decodeInfo(enc.encode('{"exp":"100","kid":"1","tier":"free","v":1}'))).toThrow(
            'bad info',
        );
        expect(() => decodeInfo(enc.encode('{"exp": 100,"kid":"1","tier":"free","v":1}'))).toThrow(
            'bad info',
        );
        expect(() =>
            decodeInfo(enc.encode('{"exp":100,"kid":"1","tier":"free_16m","v":1}')),
        ).toThrow('bad info');
        expect(() => decodeInfo(enc.encode('{"exp":100,"kid":"1","tier":"free","v":2}'))).toThrow(
            'bad info',
        );
        expect(() => decodeInfo(enc.encode('{"exp":100,"kid":"1","tier":"free","v":3}'))).toThrow(
            'bad info',
        );
    });
});
