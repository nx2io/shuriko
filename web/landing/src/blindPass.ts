// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Textbook RSA blind signature over 12-digit numbers, for the hero demonstration only.
 * The apps use RFC 9474 with 2048-bit keys (see `packages/token`).
 */
const P = 999_983n;
const Q = 999_979n;
const MODULUS = P * Q;
const TOTIENT = (P - 1n) * (Q - 1n);
const PUBLIC_EXPONENT = 65_537n;
const PRIVATE_EXPONENT = 839_354_861_861n;
const SMALLEST_PASS = 100_000_000_000n;

export interface BlindPass {
    /** The number the account server signs. */
    sealed: string;
    /** The number the exit server checks. */
    pass: string;
    valid: boolean;
}

function modPow(base: bigint, exponent: bigint): bigint {
    let result = 1n;
    let square = base % MODULUS;
    for (let rest = exponent; rest > 0n; rest >>= 1n) {
        if (rest & 1n) result = (result * square) % MODULUS;
        square = (square * square) % MODULUS;
    }
    return result;
}

function formatDigits(value: bigint): string {
    return value
        .toString()
        .padStart(12, '0')
        .replace(/(\d{3})(?=\d)/g, '$1 ');
}

export function createBlindPass(pass: bigint, blinding: bigint): BlindPass {
    const sealed = (pass * modPow(blinding, PUBLIC_EXPONENT)) % MODULUS;
    const signedSealed = modPow(sealed, PRIVATE_EXPONENT);
    const signature = (signedSealed * modPow(blinding, TOTIENT - 1n)) % MODULUS;
    return {
        sealed: formatDigits(sealed),
        pass: formatDigits(pass),
        valid: modPow(signature, PUBLIC_EXPONENT) === pass,
    };
}

function randomBelow(limit: bigint): bigint {
    const [high = 0, low = 0] = crypto.getRandomValues(new Uint32Array(2));
    return ((BigInt(high) << 32n) | BigInt(low)) % limit;
}

export function randomBlindPass(): BlindPass {
    const pass = SMALLEST_PASS + randomBelow(MODULUS - SMALLEST_PASS);
    let blinding = 0n;
    while (blinding < 2n || blinding % P === 0n || blinding % Q === 0n) {
        blinding = randomBelow(MODULUS);
    }
    return createBlindPass(pass, blinding);
}

/** Fixed so the server render and the first client render match. */
export const INITIAL_BLIND_PASS = createBlindPass(482_913_077_215n, 317_264_908_153n);
