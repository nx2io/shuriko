import { describe, expect, spyOn, test } from 'bun:test';
import * as nodeCrypto from 'node:crypto';

import {
    exportPrivateKeyPem,
    exportPublicKeyPem,
    generateSigningKeyPair,
    importPrivateKeyPem,
    importPublicKeyPem,
    keyPairFromPrivatePem,
    normalizePem,
    publicModulus,
    publicModulusFingerprint,
    TEST_SIGNING_KEY_MODULUS_SHA256,
} from './keys';
import { loadTestSigningKey } from './test-key';

function decodeBase64UrlBigInt(value: string): bigint {
    const padded = value.replace(/-/g, '+').replace(/_/g, '/');
    const pad = padded.length % 4 === 0 ? '' : '='.repeat(4 - (padded.length % 4));
    const bytes = Buffer.from(padded + pad, 'base64');
    return BigInt(`0x${bytes.toString('hex')}`);
}

describe('RSA-PSS key helpers', () => {
    test('normalizePem trims whitespace, strips wrapping quotes, and unescapes newlines', () => {
        expect(
            normalizePem('  "-----BEGIN PUBLIC KEY-----\\r\\nABC\\n-----END PUBLIC KEY-----"  '),
        ).toBe('-----BEGIN PUBLIC KEY-----\nABC\n-----END PUBLIC KEY-----');
        expect(
            normalizePem(" '-----BEGIN PRIVATE KEY-----\\nXYZ\\n-----END PRIVATE KEY-----' "),
        ).toBe('-----BEGIN PRIVATE KEY-----\nXYZ\n-----END PRIVATE KEY-----');
    });

    test('exports, imports, and derives key pairs and fingerprints matching the test fixture', async () => {
        const { privateKey, publicKey } = await loadTestSigningKey();

        const privatePem = await exportPrivateKeyPem(privateKey);
        const publicPem = await exportPublicKeyPem(publicKey);
        expect(privatePem.startsWith('-----BEGIN PRIVATE KEY-----\n')).toBe(true);
        expect(privatePem.trimEnd().endsWith('\n-----END PRIVATE KEY-----')).toBe(true);
        expect(publicPem.startsWith('-----BEGIN PUBLIC KEY-----\n')).toBe(true);
        expect(publicPem.trimEnd().endsWith('\n-----END PUBLIC KEY-----')).toBe(true);

        const bodyLines = publicPem.trim().split('\n').slice(1, -1);
        expect(bodyLines.slice(0, -1).every((line) => line.length === 64)).toBe(true);

        const escapedPrivatePem = `"${privatePem.replace(/\n/g, '\\n')}"`;
        const reimportedPriv = await importPrivateKeyPem(escapedPrivatePem);
        const reimportedPub = await importPublicKeyPem(publicPem);
        const pairFromPem = await keyPairFromPrivatePem(privatePem);

        const modPriv = await publicModulus(reimportedPriv);
        const modPub = await publicModulus(reimportedPub);
        expect(modPriv).toBe(modPub);
        expect(modPriv.toString(2).length).toBe(2048);

        expect(await publicModulusFingerprint(reimportedPriv)).toBe(
            TEST_SIGNING_KEY_MODULUS_SHA256,
        );
        expect(await publicModulusFingerprint(reimportedPub)).toBe(TEST_SIGNING_KEY_MODULUS_SHA256);
        expect(await publicModulusFingerprint(pairFromPem.publicKey)).toBe(
            TEST_SIGNING_KEY_MODULUS_SHA256,
        );
    });

    test('publicModulus rejects non-RSA keys without modulus', async () => {
        const hmacKey = await crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256' }, true, [
            'sign',
        ]);
        await expect(publicModulus(hmacKey)).rejects.toThrow('public key has no modulus');
    });

    test('generateSigningKeyPair retries duplicate/short primes and builds a valid keypair', async () => {
        const { privateKey } = await loadTestSigningKey();
        const jwk = await crypto.subtle.exportKey('jwk', privateKey);
        if (!jwk.p || !jwk.q) {
            throw new Error('expected RSA JWK primes');
        }
        const p = decodeBase64UrlBigInt(jwk.p);
        const q = decodeBase64UrlBigInt(jwk.q);

        const sequence = [p, p, 3n, 5n, q, p];
        let idx = 0;
        const primeSpy = spyOn(nodeCrypto, 'generatePrimeSync').mockImplementation((() => {
            const next = sequence[idx++] ?? p;
            return next;
        }) as unknown as typeof nodeCrypto.generatePrimeSync);

        try {
            const generated = await generateSigningKeyPair();
            expect(idx).toBe(6);
            expect(await publicModulusFingerprint(generated.publicKey)).toBe(
                TEST_SIGNING_KEY_MODULUS_SHA256,
            );
        } finally {
            primeSpy.mockRestore();
        }
    });

    test('generateSigningKeyPair fails after 12 unsuccessful 2048-bit modulus attempts', async () => {
        const primeSpy = spyOn(nodeCrypto, 'generatePrimeSync').mockImplementation(
            (() => 7n) as unknown as typeof nodeCrypto.generatePrimeSync,
        );
        try {
            await expect(generateSigningKeyPair()).rejects.toThrow(
                'could not generate a 2048-bit safe-prime modulus',
            );
            expect(primeSpy).toHaveBeenCalledTimes(24);
        } finally {
            primeSpy.mockRestore();
        }
    });
});
