import { describe, expect, test } from 'bun:test';

import { bitLength, i2osp, modPow, os2ip } from './bytes';
import { encodeInfo } from './info';
import { publicModulus } from './keys';
import { finalizeToken, prepareAndBlind, signBlinded } from './protocol';
import {
    deriveExponent,
    emsaPssVerify,
    messagePrime,
    SALT_LEN,
    unblind,
    verifyPartiallyBlind,
} from './pss';
import { loadTestSigningKey } from './test-key';

describe('PSS & partially-blind RSA primitives', () => {
    test('SALT_LEN and messagePrime follow RFC 9474 / draft-amjad-cfrg format', () => {
        expect(SALT_LEN).toBe(48);
        const info = new Uint8Array([0xaa, 0xbb, 0xcc]);
        const prepared = new Uint8Array([0x11, 0x22]);
        const prime = messagePrime(info, prepared);
        expect(Array.from(prime)).toEqual([
            0x6d,
            0x73,
            0x67, // "msg"
            0x00,
            0x00,
            0x00,
            0x03, // uint32BE(info.length)
            0xaa,
            0xbb,
            0xcc, // info
            0x11,
            0x22, // prepared
        ]);
    });

    test('deriveExponent produces deterministic odd half-width exponents bounded below 2^(nBits/2 - 2)', async () => {
        const { publicKey } = await loadTestSigningKey();
        const modulus = await publicModulus(publicKey);
        const infoA = encodeInfo({ exp: 1_800_000_000, kid: '1', tier: 'free' });
        const infoB = encodeInfo({ exp: 1_800_000_000, kid: '1', tier: 'paid' });

        const expA1 = await deriveExponent(modulus, infoA);
        const expA2 = await deriveExponent(modulus, infoA);
        const expB = await deriveExponent(modulus, infoB);

        expect(expA1).toBe(expA2);
        expect(expA1).not.toBe(expB);
        expect(expA1 & 1n).toBe(1n);
        expect(bitLength(expA1)).toBeLessThanOrEqual(1022);
    });

    test('emsaPssVerify and verifyPartiallyBlind validate genuine signatures and reject corruptions', async () => {
        const { privateKey, publicKey } = await loadTestSigningKey();
        const modulus = await publicModulus(publicKey);
        const info = encodeInfo({ exp: 1_800_000_000, kid: '1', tier: 'free_16m', v: 2 });
        const message = new Uint8Array(32).fill(0x55);

        const blinded = await prepareAndBlind(publicKey, message, info);
        const blindSig = await signBlinded(privateKey, blinded.blindedMsg, info);
        const signature = await finalizeToken(publicKey, blindSig, blinded.inv);

        expect(await verifyPartiallyBlind(modulus, signature, blinded.prepared, info)).toBe(true);

        // Recover EM to exercise emsaPssVerify directly
        const derived = await deriveExponent(modulus, info);
        const emBits = bitLength(modulus) - 1;
        const emLen = Math.ceil(emBits / 8);
        const em = i2osp(modPow(os2ip(signature), derived, modulus), emLen);
        const mPrime = messagePrime(info, blinded.prepared);

        expect(await emsaPssVerify(mPrime, em, emBits)).toBe(true);

        // Wrong trailer byte
        const badTrailer = new Uint8Array(em);
        badTrailer[badTrailer.length - 1] = 0xbd;
        expect(await emsaPssVerify(mPrime, badTrailer, emBits)).toBe(false);

        // Non-zero unused top bit (bit 7 of byte 0 when emBits = 2047)
        const badTopBit = new Uint8Array(em);
        badTopBit[0] = (badTopBit[0] ?? 0) | 0x80;
        expect(await emsaPssVerify(mPrime, badTopBit, emBits)).toBe(false);

        // Corrupted maskedDb / missing 0x01 delimiter
        const badDb = new Uint8Array(em);
        badDb[1] ^= 0xff;
        expect(await emsaPssVerify(mPrime, badDb, emBits)).toBe(false);

        // Wrong message or wrong emLen
        expect(await emsaPssVerify(new Uint8Array([1, 2, 3]), em, emBits)).toBe(false);
        expect(await emsaPssVerify(mPrime, em.subarray(0, em.length - 1), emBits)).toBe(false);
        expect(await emsaPssVerify(mPrime, new Uint8Array(10), 80)).toBe(false);

        // verifyPartiallyBlind negative paths: bad length, representative >= modulus, wrong info
        expect(
            await verifyPartiallyBlind(modulus, signature.subarray(0, 10), blinded.prepared, info),
        ).toBe(false);
        expect(
            await verifyPartiallyBlind(modulus, i2osp(modulus, 256), blinded.prepared, info),
        ).toBe(false);
        const wrongInfo = encodeInfo({ exp: 1_800_000_000, kid: '2', tier: 'free_16m', v: 2 });
        expect(await verifyPartiallyBlind(modulus, signature, blinded.prepared, wrongInfo)).toBe(
            false,
        );
    }, 30_000);

    test('unblind validates input sizes and multiplies modulo n', () => {
        const mod = 77n; // 7 bits -> k = 1 byte
        expect(unblind(mod, new Uint8Array([10]), new Uint8Array([9]))).toEqual(
            new Uint8Array([(10 * 9) % 77]),
        );
        expect(() => unblind(mod, new Uint8Array([1, 2]), new Uint8Array([3]))).toThrow(
            'unexpected input size',
        );
        expect(() => unblind(mod, new Uint8Array([1]), new Uint8Array([3, 4]))).toThrow(
            'unexpected input size',
        );
    });
});
