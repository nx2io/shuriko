// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LANDING_PUBLIC_DIR } from '../test/helpers.ts';
import { buildClientBundle, buildTailwindCss } from './build.ts';

describe('@vpn/landing build scripts', () => {
    test('buildTailwindCss generates valid compiled CSS with design tokens', async () => {
        const cssPath = join(LANDING_PUBLIC_DIR, 'styles.css');
        const originalCss = existsSync(cssPath) ? readFileSync(cssPath, 'utf8') : null;
        try {
            await buildTailwindCss({ minify: true });
            expect(existsSync(cssPath)).toBe(true);
            const compiled = readFileSync(cssPath, 'utf8');
            expect(compiled.length).toBeGreaterThan(1000);
            expect(compiled).toContain('--crimson');
            expect(compiled).toContain('--space-lg');
            expect(compiled).toContain('.btn-lg');
        } finally {
            if (originalCss !== null) {
                writeFileSync(cssPath, originalCss, 'utf8');
            }
        }
    }, 30_000);

    test('buildClientBundle emits browser ESM bundles and backward-compatible client.js shim', async () => {
        await buildClientBundle({ dev: false });

        const clientBundle = join(LANDING_PUBLIC_DIR, 'dist', 'client.js');
        const checkoutBundle = join(LANDING_PUBLIC_DIR, 'dist', 'checkout.js');
        const shim = join(LANDING_PUBLIC_DIR, 'client.js');

        expect(existsSync(clientBundle)).toBe(true);
        expect(existsSync(checkoutBundle)).toBe(true);
        expect(existsSync(shim)).toBe(true);
        expect(readFileSync(shim, 'utf8')).toBe("import './dist/client.js';\n");
        expect(readFileSync(clientBundle, 'utf8').length).toBeGreaterThan(1000);
        expect(readFileSync(checkoutBundle, 'utf8').length).toBeGreaterThan(1000);
    }, 30_000);
});
