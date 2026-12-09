// SPDX-License-Identifier: AGPL-3.0-only
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildClientBundle, buildTailwindCss } from '../scripts/build.ts';
import { createLandingServer, type LandingServerHandle } from '../server.ts';

const landingDataPath = join(import.meta.dir, '..', 'src', 'data', 'landingData.ts');
const publicDir = join(import.meta.dir, '..', 'public');

const BANNED_DEV_STRINGS = [
    'ADS_ENABLED',
    'bun run',
    'app:bundle:prod',
    'desktop:package',
    'backend/node-agent',
    'packages/token',
    'TOKEN_PUBLIC_KEY_PEM',
    'Firestore',
    'Redis',
    'Crashlytics',
    'RevenueCat',
    'docs/THREAT_MODEL.md',
    'SELF-HOST EVERYTHING',
    'wg-quick',
    'pkexec',
    'osascript',
    'VpnService',
    'NEPacketTunnelProvider',
    'Unbound 10.66.0.1',
    '/v1/tokens/sign',
    'RSAPBSSA-SHA384-PSS',
];

const SPACING_TOKENS = [
    '--space-2xs',
    '--space-xs',
    '--space-sm',
    '--space-md',
    '--space-lg',
    '--space-xl',
    '--space-2xl',
    '--space-3xl',
];

const SPACING_COMPONENT_CLASSES = [
    '.btn-lg',
    '.btn-md',
    '.btn-tab',
    '.btn-sm',
    '.btn-icon',
    '.segmented-track',
    '.badge-pill',
];

describe('@vpn/landing Commercial VPN SSR, Spacing System & Asset Integrity', () => {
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

    test('GET / streams consumer SSR HTML with d3-geo vector map, zero raster/canvas elements, and zero developer jargon', async () => {
        const [response, statusRes] = await Promise.all([
            fetch(`${baseUrl}/`),
            fetch(`${baseUrl}/api/status`),
        ]);
        expect(response.status).toBe(200);
        expect(response.headers.get('content-type')).toContain('text/html');
        expect(statusRes.status).toBe(200);

        const html = await response.text();
        const statusBody = (await statusRes.json()) as {
            nodes: Array<{ id: string }>;
        };

        expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
        expect(html).toContain(
            '<title>Shuriko VPN — Fast, Private WireGuard® VPN with Unlinkable Sessions</title>',
        );
        expect(
            html.includes('Privacy that doesn’t ask for trust.') ||
                html.includes("Privacy that doesn't ask for trust."),
        ).toBe(true);
        expect(html).toContain('Download Shuriko Free');
        expect(html).toContain('How Blind Privacy Works');
        expect(html).toMatch(/how blind privacy works/i);

        // Funnel order: #compare precedes #download, which precedes #pricing (zero scroll-hijack pins)
        const comparePos = html.indexOf('id="compare"');
        const downloadPos = html.indexOf('id="download"');
        const pricingPos = html.indexOf('id="pricing"');
        expect(comparePos).toBeGreaterThan(0);
        expect(downloadPos).toBeGreaterThan(comparePos);
        expect(pricingPos).toBeGreaterThan(downloadPos);
        expect(html).not.toContain('data-scroll-pinned');
        expect(html).not.toContain('hero-spotlight');
        expect(html).not.toContain('hero-cursor-glow');
        expect(html).not.toContain('bg-dot-grid');
        expect(html).toContain('World map showing 10 Shuriko VPN RAM-only server locations');
        expect(html).toContain('fill-map-land');

        expect(html).toContain('href="#main-content"');
        expect(html).toContain('<main id="main-content"');

        // Rendered body HTML (outside <head>/<title> and <script>) must be clean of em-dashes, status-pulse, and ASCII arrows
        const bodyMatch = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
        expect(bodyMatch).not.toBeNull();
        const bodyWithoutScripts = (bodyMatch?.[1] ?? '').replace(
            /<script\b[^>]*>[\s\S]*?<\/script>/gi,
            '',
        );
        expect(bodyWithoutScripts).not.toContain('—');
        expect(bodyWithoutScripts).not.toContain('status-pulse');
        expect(bodyWithoutScripts).not.toContain('──►');

        // Canonical section anchors and navigation links
        for (const anchorId of [
            'top',
            'privacy',
            'features',
            'network',
            'compare',
            'download',
            'pricing',
            'security',
            'faq',
        ]) {
            expect(html).toContain(`id="${anchorId}"`);
        }
        for (const hrefTarget of ['#privacy', '#download', '#pricing', '#faq']) {
            expect(html).toContain(`href="${hrefTarget}"`);
        }

        // GlobalNetworkMap (#network) invariants: aspect-[2/1] SVG stage inside pb-40 sm:pb-0 container,
        // zero shadows, zero lat/lon grid or curved arcs, and border on map container only
        const networkMatch = bodyWithoutScripts.match(/<section id="network"[\s\S]*?<\/section>/);
        expect(networkMatch).not.toBeNull();
        const networkHtml = networkMatch?.[0] ?? '';
        expect(networkHtml).toContain('pb-40 sm:pb-0');
        expect(networkHtml).toContain('aspect-[2/1]');
        expect(networkHtml).toContain('preserveAspectRatio="xMidYMid meet"');
        expect(networkHtml).toContain('border border-border rounded-section');
        expect(networkHtml).not.toMatch(/\bshadow(?:-[a-z0-9-]+)?\b/);

        const networkOpenTag = networkHtml.match(/^<section\b[^>]*>/)?.[0] ?? '';
        expect(networkOpenTag).not.toMatch(/\bborder\b/);
        const stripTag =
            networkHtml.match(
                /<(?:div|nav)\b[^>]*aria-label="Scrollable server locations"[^>]*>/,
            )?.[0] ?? '';
        expect(stripTag).not.toBe('');
        expect(stripTag).not.toMatch(/\bborder\b/);

        const mapSvgMatch = networkHtml.match(
            /<svg\b[^>]*aria-label="World map showing 10 Shuriko VPN RAM-only server locations"[^>]*>([\s\S]*?)<\/svg>/,
        );
        expect(mapSvgMatch).not.toBeNull();
        const mapSvgInner = mapSvgMatch?.[1] ?? '';
        expect(mapSvgInner).not.toMatch(/<line\b/i);
        expect(mapSvgInner).not.toMatch(/graticule|stroke-dasharray/i);
        expect(mapSvgInner).not.toMatch(/<path\b[^>]*\bd="[^"]*[QqCcTtSsAa]/);

        // Strict removals: no canvas, no raster images, no pushy fear-banner / old copy
        expect(html).not.toMatch(/<canvas\b/i);
        expect(html).not.toMatch(/<img\b/i);
        expect(html).not.toMatch(/<picture\b/i);
        expect(html).not.toContain('UNPROTECTED');
        expect(html).not.toContain('Known Protections');
        expect(html).not.toContain('Switch to Blind Tunnel');
        expect(html).not.toContain('Compare Blind Token Modes');

        // Zero developer jargon or internal flags/commands/SDKs in rendered HTML and landingData.ts
        const landingDataSource = readFileSync(landingDataPath, 'utf8');
        expect(landingDataSource).not.toContain('—');
        expect(landingDataSource).not.toContain('status-pulse');
        expect(landingDataSource).not.toContain('──►');
        for (const banned of BANNED_DEV_STRINGS) {
            expect(html).not.toContain(banned);
            expect(landingDataSource).not.toContain(banned);
        }

        // Raw node.id values must not appear in visible rendered markup outside <script> state
        const htmlWithoutScripts = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
        expect(htmlWithoutScripts).not.toContain('ch-zrh-01');
        expect(htmlWithoutScripts).not.toContain('is-rek-01');
        for (const node of statusBody.nodes) {
            expect(htmlWithoutScripts).not.toContain(node.id);
        }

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
        expect(body.service).toBe('shuriko-landing');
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

    test('serves spacing-system CSS, Three.js-free client bundle, SVG flags, fonts, and returns 404 for removed raster images', async () => {
        const cssRes = await fetch(`${baseUrl}/styles.css`);
        expect(cssRes.status).toBe(200);
        expect(cssRes.headers.get('content-type')).toContain('text/css');
        const cssText = await cssRes.text();
        expect(cssText).toContain('--crimson');
        expect(cssText).toContain('#0e0d0c');
        expect(cssText).toContain('@layer components');
        for (const token of SPACING_TOKENS) {
            expect(cssText).toContain(token);
        }
        for (const cls of SPACING_COMPONENT_CLASSES) {
            expect(cssText).toContain(cls);
        }
        expect(cssText).toMatch(/--ease-out:\s*cubic-bezier\(\s*0?\.23,\s*1,\s*0?\.32,\s*1\s*\)/);
        expect(cssText).toContain('--crimson-text');
        expect(cssText).toContain('#f06354');
        expect(cssText).toContain('#b3261a');
        expect(cssText).toMatch(
            /:active:not\(:disabled\)[\s\S]*?transform:\s*scale\(\s*0?\.97\s*\)/,
        );
        expect(cssText).toMatch(
            /@media\s*\(\s*hover:\s*hover\s*\)\s*and\s*\(\s*pointer:\s*fine\s*\)/,
        );
        expect(cssText).not.toContain('status-pulse');
        expect(cssText).not.toContain('statusPulse');
        expect(cssText).not.toContain('hero-spotlight');
        expect(cssText).not.toContain('hero-cursor-glow');
        expect(cssText).not.toContain('bg-dot-grid');
        expect(cssText).not.toContain('navbar-glass');

        const jsRes = await fetch(`${baseUrl}/dist/client.js`);
        expect(jsRes.status).toBe(200);
        expect(jsRes.headers.get('content-type')).toContain('application/javascript');
        const jsText = await jsRes.text();

        // Verify public/dist contains client.js and NO Three.js bundle or removed components
        const distDir = join(publicDir, 'dist');
        const distFiles = readdirSync(distDir);
        expect(distFiles).toContain('client.js');
        expect(distFiles.some((f) => f.startsWith('chunk-') && f.endsWith('.js'))).toBe(false);

        for (const distFile of distFiles) {
            if (!distFile.endsWith('.js')) continue;
            const bundleContent =
                distFile === 'client.js' ? jsText : readFileSync(join(distDir, distFile), 'utf8');
            expect(bundleContent).not.toContain('three');
            expect(bundleContent).not.toContain('THREE');
            expect(bundleContent).not.toContain('RelayGlobe3D');
            expect(bundleContent).not.toContain('MagneticButton');
            expect(bundleContent).not.toContain('@react-three/fiber');
            expect(bundleContent).not.toContain('WebGLRenderer');
            expect(bundleContent).not.toContain('ScrollTrigger');
            expect(bundleContent).not.toContain('lenis-smooth');
            expect(bundleContent).not.toContain('framer-motion');
            expect(bundleContent).not.toContain('geoNaturalEarth1');
        }

        // Deleted raster assets must return 404
        const avifRes = await fetch(`${baseUrl}/images/screen-home.avif`);
        expect(avifRes.status).toBe(404);

        const webpRes = await fetch(`${baseUrl}/images/screen-home.webp`);
        expect(webpRes.status).toBe(404);

        const flagRes = await fetch(`${baseUrl}/icons/flags/ch.svg`);
        expect(flagRes.status).toBe(200);
        expect(flagRes.headers.get('content-type')).toContain('image/svg+xml');

        const fontRes = await fetch(`${baseUrl}/fonts/space_grotesk.ttf`);
        expect(fontRes.status).toBe(200);
        expect(fontRes.headers.get('content-type')).toContain('font/ttf');
    });

    test('rejects path traversal and renders 404 HTML with spacing-system CTA for unknown routes', async () => {
        const traversalRaw = await fetch(`${baseUrl}/../../package.json`);
        expect(traversalRaw.status).toBe(404);

        const traversalEncoded = await fetch(`${baseUrl}/%2e%2e/package.json`);
        expect(traversalEncoded.status).toBe(404);

        const missingRes = await fetch(`${baseUrl}/nonexistent-route`);
        expect(missingRes.status).toBe(404);
        expect(missingRes.headers.get('content-type')).toContain('text/html');
        const missingHtml = await missingRes.text();
        expect(missingHtml).toContain('Page not found');
        expect(missingHtml).toContain('btn-md');
        expect(missingHtml).toContain('Return Home');
    });

    test('GET /download/:platform handles cookieless 302 redirects, pending releases, unsafe URLs, and unknown platforms', async () => {
        const dlServer = createLandingServer({
            port: 0,
            hostname: '127.0.0.1',
            dev: false,
            downloadUrls: {
                android: 'https://downloads.shurikovpn.example/android/shuriko-1.4.2.apk',
                linux: 'javascript:alert(1)',
            },
        });
        const dlBaseUrl = `http://127.0.0.1:${dlServer.port}`;
        try {
            // Valid configured platform returns cookieless 302 and increments counter
            const redirectRes = await fetch(`${dlBaseUrl}/download/android`, {
                redirect: 'manual',
            });
            expect(redirectRes.status).toBe(302);
            expect(redirectRes.headers.get('location')).toBe(
                'https://downloads.shurikovpn.example/android/shuriko-1.4.2.apk',
            );
            expect(redirectRes.headers.get('cache-control')).toBe('no-store');
            expect(redirectRes.headers.get('referrer-policy')).toBe('no-referrer');
            expect(redirectRes.headers.get('set-cookie')).toBeNull();
            expect(dlServer.getDownloadCounts().android).toBe(1);

            // HEAD does not double-increment the counter
            const headRes = await fetch(`${dlBaseUrl}/download/android`, {
                method: 'HEAD',
                redirect: 'manual',
            });
            expect(headRes.status).toBe(302);
            expect(dlServer.getDownloadCounts().android).toBe(1);

            // Unpublished platform returns honest 503 pending state without cookies
            const pendingRes = await fetch(`${dlBaseUrl}/download/macos`, {
                redirect: 'manual',
            });
            expect(pendingRes.status).toBe(503);
            expect(pendingRes.headers.get('set-cookie')).toBeNull();
            const pendingJson = (await pendingRes.json()) as {
                ok: boolean;
                status: string;
                platform: string;
            };
            expect(pendingJson.ok).toBe(false);
            expect(pendingJson.status).toBe('pending');
            expect(pendingJson.platform).toBe('macos');

            // Unsafe URL scheme is rejected as pending (never redirected)
            const unsafeRes = await fetch(`${dlBaseUrl}/download/linux`, {
                redirect: 'manual',
            });
            expect(unsafeRes.status).toBe(503);

            // Unknown platform returns 404
            const unknownRes = await fetch(`${dlBaseUrl}/download/solaris`, {
                redirect: 'manual',
            });
            expect(unknownRes.status).toBe(404);

            // SSR reflects availableDownloads accurately (android active, macos pending)
            const ssrRes = await fetch(`${dlBaseUrl}/`);
            const ssrHtml = await ssrRes.text();
            expect(ssrHtml).toContain('href="/download/android"');
            expect(ssrHtml).not.toContain('javascript:alert');
        } finally {
            await dlServer.stop(true);
        }
    });
});
