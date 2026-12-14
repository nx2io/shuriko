import { describe, expect, test } from 'bun:test';

import {
    base64ToBytes,
    bitLength,
    bytesToBase64,
    bytesToBase64Url,
    bytesToHex,
    concat,
    hexToBytes,
    i2osp,
    modPow,
    os2ip,
    timingSafeEqual,
    utf8,
} from './bytes';

describe('bytes helpers', () => {
    test('concat joins empty and multi-part byte arrays in order', () => {
        expect(concat([])).toEqual(new Uint8Array([]));
        expect(concat([new Uint8Array([1, 2])])).toEqual(new Uint8Array([1, 2]));
        expect(
            concat([new Uint8Array([1, 2]), new Uint8Array([]), new Uint8Array([3, 4, 5])]),
        ).toEqual(new Uint8Array([1, 2, 3, 4, 5]));
    });

    test('utf8 encodes ASCII and multibyte characters', () => {
        expect(utf8('')).toEqual(new Uint8Array([]));
        expect(utf8('abc')).toEqual(new Uint8Array([0x61, 0x62, 0x63]));
        expect(utf8('€')).toEqual(new Uint8Array([0xe2, 0x82, 0xac]));
    });

    test('bitLength computes binary bit width and rejects negative integers', () => {
        expect(bitLength(0n)).toBe(0);
        expect(bitLength(1n)).toBe(1);
        expect(bitLength(2n)).toBe(2);
        expect(bitLength(255n)).toBe(8);
        expect(bitLength(256n)).toBe(9);
        expect(bitLength(1n << 2047n)).toBe(2048);
        expect(() => bitLength(-1n)).toThrow('negative integer');
    });

    test('os2ip and i2osp round-trip big-endian unsigned integers', () => {
        expect(os2ip(new Uint8Array([]))).toBe(0n);
        expect(os2ip(new Uint8Array([0, 0]))).toBe(0n);
        expect(os2ip(new Uint8Array([0x01, 0x00]))).toBe(256n);

        expect(i2osp(0n, 4)).toEqual(new Uint8Array([0, 0, 0, 0]));
        expect(i2osp(258n, 4)).toEqual(new Uint8Array([0, 0, 1, 2]));
        expect(os2ip(i2osp(0xdeadbeefcafen, 6))).toBe(0xdeadbeefcafen);

        expect(() => i2osp(-1n, 2)).toThrow('negative integer');
        expect(() => i2osp(256n, 1)).toThrow('integer does not fit in 1 bytes');
    });

    test('base64, base64url, and hex conversions round-trip accurately', () => {
        const sample = new Uint8Array([0x00, 0x10, 0xfb, 0xff, 0xfe, 0x41]);
        const b64 = bytesToBase64(sample);
        expect(b64).toBe('ABD7//5B');
        expect(base64ToBytes(b64)).toEqual(sample);

        const b64Url = bytesToBase64Url(sample);
        expect(b64Url).toBe('ABD7__5B');
        expect(b64Url).not.toContain('+');
        expect(b64Url).not.toContain('/');
        expect(b64Url).not.toContain('=');

        const hex = bytesToHex(sample);
        expect(hex).toBe('0010fbfffe41');
        expect(hexToBytes(hex)).toEqual(sample);
        expect(hexToBytes('0A0B')).toEqual(new Uint8Array([10, 11]));
        expect(hexToBytes('')).toEqual(new Uint8Array([]));
        expect(() => hexToBytes('abc')).toThrow('odd hex length');
    });

    test('modPow computes modular exponentiation and validates modulus', () => {
        expect(modPow(4n, 13n, 497n)).toBe(445n);
        expect(modPow(0n, 5n, 7n)).toBe(0n);
        expect(modPow(7n, 0n, 13n)).toBe(1n);
        expect(modPow(-2n, 3n, 5n)).toBe(2n);
        expect(() => modPow(2n, 3n, 0n)).toThrow('bad modulus');
        expect(() => modPow(2n, 3n, -5n)).toThrow('bad modulus');
    });

    test('timingSafeEqual compares equal, mismatched, and different-length arrays', () => {
        expect(timingSafeEqual(new Uint8Array([]), new Uint8Array([]))).toBe(true);
        expect(timingSafeEqual(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 3]))).toBe(true);
        expect(timingSafeEqual(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 4]))).toBe(false);
        expect(timingSafeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 2, 3]))).toBe(false);
    });
});
