// SPDX-License-Identifier: AGPL-3.0-only
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { buildClientBundle, buildTailwindCss } from '../scripts/build.ts';
import { createLandingServer, type LandingServerHandle } from '../server.ts';

const publicDir = join(import.meta.dir, '..', 'public');

describe('@vpn/landing Bun SSR, Tailwind v4, Code-Split 3D & WebP/AVIF', () => {
    let handle: LandingServerHandle;
    let baseUrl = '';

    beforeAll(async () => {
        if (
            !existsSync(join(publicDir, 'styles.css')) ||
            !existsSync(join(publicDir, 'dist', 'client.js'))
        ) {
            await buildTailwindCss({ minify: false });
            await buildClientBundle({ dev: false });
        }
        handle = createLandingServer({ port: 0, hostname: '127.0.0.1', dev: false });
        baseUrl = `http://127.0.0.1:${handle.port}`;
    });

    afterAll(async () => {
        if (handle) {
            await handle.stop(true);
        }
    });

    test('GET / streams server-rendered React 19 HTML with Natural Earth TopoJSON map and AVIF/WebP pictures', async () => {
        const response = await fetch(`${baseUrl}/`);
        expect(response.status).toBe(200);
        expect(response.headers.get('content-type')).toContain('text/html');

        const html = await response.text();
        expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
        expect(html).toContain('aria-label="Privacy that doesn’t ask for trust."');
        expect(html).toContain('RSAPBSSA-SHA384-PSS');
        expect(html).toContain('World map showing 10 Shuriko VPN RAM-only exit relays');
        expect(html).toContain('type="image/avif"');
        expect(html).toContain('type="image/webp"');
        expect(html).toContain('Known Protections');
        expect(html).toContain('window.__SHURIKO_INITIAL_STATE__=');
        expect(html).toContain('/styles.css');
        expect(html).toContain('/dist/client.js');

        const rootMatch = html.match(
            /<div id="root">([\s\S]*?)<\/div>\s*<script>window\.__SHURIKO_INITIAL_STATE__/,
        );
        expect(rootMatch).not.toBeNull();
        expect((rootMatch?.[1] ?? '').length).toBeGreaterThan(5000);
    });

    test('GET /healthz reports Bun runtime and React 19 SSR status', async () => {
        const response = await fetch(`${baseUrl}/healthz`);
        expect(response.status).toBe(200);
        const body = (await response.json()) as Record<string, unknown>;
        expect(body.ok).toBe(true);
        expect(body.runtime).toBe('bun');
        expect(body.ssr).toBe('react-19');
    });

    test('GET /api/status returns 10 exit nodes and 5 client platforms', async () => {
        const response = await fetch(`${baseUrl}/api/status`);
        expect(response.status).toBe(200);
        const body = (await response.json()) as {
            nodes: unknown[];
            platforms: unknown[];
            freeAllowance: string;
        };
        expect(body.nodes).toHaveLength(10);
        expect(body.platforms).toHaveLength(5);
        expect(body.freeAllowance).toBe('2 GB / month');
    });

    test('serves Tailwind CSS, code-split lazy Three.js chunk, AVIF/WebP mockups, flags, and fonts', async () => {
        const cssRes = await fetch(`${baseUrl}/styles.css`);
        expect(cssRes.status).toBe(200);
        expect(cssRes.headers.get('content-type')).toContain('text/css');
        const cssText = await cssRes.text();
        expect(cssText).toContain('--crimson');
        expect(cssText).toContain('#0e0d0c');

        const jsRes = await fetch(`${baseUrl}/dist/client.js`);
        expect(jsRes.status).toBe(200);
        expect(jsRes.headers.get('content-type')).toContain('application/javascript');

        // Verify lazy-loaded Three.js chunk was emitted separately
        const distFiles = readdirSync(join(publicDir, 'dist'));
        expect(distFiles.some((f) => f.startsWith('chunk-') && f.endsWith('.js'))).toBe(true);

        const avifRes = await fetch(`${baseUrl}/images/screen-home.avif`);
        expect(avifRes.status).toBe(200);
        expect(avifRes.headers.get('content-type')).toContain('image/avif');

        const webpRes = await fetch(`${baseUrl}/images/screen-home.webp`);
        expect(webpRes.status).toBe(200);
        expect(webpRes.headers.get('content-type')).toContain('image/webp');

        const flagRes = await fetch(`${baseUrl}/icons/flags/ch.svg`);
        expect(flagRes.status).toBe(200);
        expect(flagRes.headers.get('content-type')).toContain('image/svg+xml');

        const fontRes = await fetch(`${baseUrl}/fonts/space_grotesk.ttf`);
        expect(fontRes.status).toBe(200);
        expect(fontRes.headers.get('content-type')).toContain('font/ttf');
    });

    test('rejects path traversal and renders 404 HTML for unknown routes', async () => {
        const traversalRaw = await fetch(`${baseUrl}/../../package.json`);
        expect(traversalRaw.status).toBe(404);

        const traversalEncoded = await fetch(`${baseUrl}/%2e%2e/package.json`);
        expect(traversalEncoded.status).toBe(404);

        const missingRes = await fetch(`${baseUrl}/nonexistent-route`);
        expect(missingRes.status).toBe(404);
        expect(missingRes.headers.get('content-type')).toContain('text/html');
        expect(await missingRes.text()).toContain('Route not found');
    });
});
