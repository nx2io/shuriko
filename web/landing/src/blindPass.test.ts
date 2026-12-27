// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test';
import { createBlindPass, INITIAL_BLIND_PASS, randomBlindPass } from './blindPass.ts';

describe('blind pass demonstration', () => {
    test('signs a sealed number and verifies the unsealed one', () => {
        expect(INITIAL_BLIND_PASS).toEqual({
            sealed: '983 793 389 837',
            pass: '482 913 077 215',
            valid: true,
        });
    });

    test('seals the same pass differently for each blinding factor', () => {
        const first = createBlindPass(640_275_918_362n, 205_871_463_929n);
        const second = createBlindPass(640_275_918_362n, 583_019_274_631n);
        expect(first.pass).toBe(second.pass);
        expect(first.sealed).not.toBe(second.sealed);
        expect(first.valid && second.valid).toBe(true);
    });

    test('random passes are 12 digits, valid, and never match their sealed number', () => {
        for (let index = 0; index < 200; index += 1) {
            const { pass, sealed, valid } = randomBlindPass();
            expect(pass).toMatch(/^[1-9]\d{2}( \d{3}){3}$/);
            expect(sealed).toMatch(/^\d{3}( \d{3}){3}$/);
            expect(sealed).not.toBe(pass);
            expect(valid).toBe(true);
        }
    });
});
