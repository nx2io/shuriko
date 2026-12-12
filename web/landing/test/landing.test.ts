// SPDX-License-Identifier: AGPL-3.0-only
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildClientBundle, buildTailwindCss } from '../scripts/build.ts';
import {
    createLandingServer,
    DELETION_REQUESTS_COLLECTION,
    type LandingServerHandle,
    MemoryDeletionStore,
} from '../server.ts';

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
            '<meta name="google-site-verification" content="xGP-4hok6spRyH_gv472wpgJ4CpvBgNJYINNeeDAXZY" />',
        );
        expect(html).toContain(
            '<title>Shuriko VPN: free vpn, private vpn and secure vpn for everyday privacy</title>',
        );
        expect(html).toContain(
            '<meta name="description" content="Shuriko: vpn, free vpn, private vpn, secure vpn, wireguard vpn, no log vpn, free vpn no ads, open source vpn, vpn no email, vpn for public wi-fi, 2 GB/mo, ad-free." />',
        );
        expect(html).toContain(
            '<meta name="keywords" content="vpn, free vpn, private vpn, secure vpn, wireguard vpn, no log vpn, free vpn no ads, open source vpn, vpn no email, vpn for public wi-fi, vpn android ios windows linux, privacy vpn switzerland, ram-only vpn, vpn without signup, kill switch vpn" />',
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
        for (const hrefTarget of [
            '#privacy',
            '#download',
            '#pricing',
            '#faq',
            '/privacy',
            '/terms',
            '/delete-account',
            '/data-safety',
        ]) {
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

        // Verify public/dist contains client.js & checkout.js and NO Three.js bundle or removed components
        const distDir = join(publicDir, 'dist');
        const distFiles = readdirSync(distDir);
        expect(distFiles).toContain('client.js');
        expect(distFiles).toContain('checkout.js');
        expect(distFiles.some((f) => f.startsWith('chunk-') && f.endsWith('.js'))).toBe(false);

        for (const distFile of distFiles) {
            if (distFile !== 'client.js') continue;
            const bundleContent = jsText;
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

        const gscRes = await fetch(`${baseUrl}/google12b409d2a854f984.html`);
        expect(gscRes.status).toBe(200);
        expect(gscRes.headers.get('content-type')).toContain('text/html');
        expect(await gscRes.text()).toBe('google-site-verification: google12b409d2a854f984.html');

        // Ensure Docker production image builds public/dist/client.js since dist/ is gitignored
        const landingDockerfile = readFileSync(
            join(
                import.meta.dir,
                '..',
                '..',
                '..',
                'infra',
                'docker',
                'dockerfiles',
                'landing.Dockerfile',
            ),
            'utf8',
        );
        expect(landingDockerfile).toContain('bun run build');
        expect(landingDockerfile).toContain('COPY --from=builder /app/web/landing/public public');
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

    test('serves legal compliance pages (/privacy, /terms, /delete-account, /data-safety) with env-driven operator metadata', async () => {
        const legalServer = createLandingServer({
            port: 0,
            hostname: '127.0.0.1',
            dev: false,
            deletionStore: new MemoryDeletionStore(),
            env: {
                OPERATOR_LEGAL_NAME: 'Shuriko Privacy Labs AG',
                OPERATOR_CONTACT_EMAIL: 'dpo@shuriko.cc',
                OPERATOR_SUPPORT_EMAIL: 'help@shuriko.cc',
                OPERATOR_ABUSE_EMAIL: 'netsec@shuriko.cc',
                OPERATOR_JURISDICTION: 'Zurich, Switzerland',
                EFFECTIVE_DATE: '2026-12-01',
                APP_NAME: 'Shuriko VPN',
                ANDROID_PACKAGE_NAME: 'dev.shuriko.vpn',
            },
        });
        const legalUrl = `http://127.0.0.1:${legalServer.port}`;
        try {
            const privacyRes = await fetch(`${legalUrl}/privacy`);
            expect(privacyRes.status).toBe(200);
            const privacyHtml = await privacyRes.text();
            expect(privacyHtml).toContain('android.permission.BIND_VPN_SERVICE');
            expect(privacyHtml).toContain('Shuriko Privacy Labs AG');
            expect(privacyHtml).toContain('dpo@shuriko.cc');
            expect(privacyHtml).toContain('help@shuriko.cc');
            expect(privacyHtml).toContain('Zurich, Switzerland');
            expect(privacyHtml).toContain('2026-12-01');
            expect(privacyHtml).toContain('window.__SHURIKO_LEGAL_STATE__=');

            const privacyAliasRes = await fetch(`${legalUrl}/privacy.html`);
            expect(privacyAliasRes.status).toBe(200);

            const termsRes = await fetch(`${legalUrl}/terms`);
            expect(termsRes.status).toBe(200);
            const termsHtml = await termsRes.text();
            expect(termsHtml).toContain('Terms of Use &amp; Acceptable Use Policy');
            expect(termsHtml).toContain('2 GB Monthly Allowance');
            expect(termsHtml).toContain('netsec@shuriko.cc');

            const delRes = await fetch(`${legalUrl}/delete-account`);
            expect(delRes.status).toBe(200);
            const delHtml = await delRes.text();
            expect(delHtml).toContain('Account &amp; Data Deletion Portal');
            expect(delHtml).toContain('id="account-deletion-form"');
            expect(delHtml).toContain('id="deletion-email"');
            expect(delHtml).toContain('id="deletion-password"');
            expect(delHtml).toContain('Delete Account Permanently');

            const safetyRes = await fetch(`${legalUrl}/data-safety`);
            expect(safetyRes.status).toBe(200);
            const safetyHtml = await safetyRes.text();
            expect(safetyHtml).toContain('Google Play Data Safety &amp; Android Permission Audit');
            expect(safetyHtml).toContain('android.permission.QUERY_ALL_PACKAGES');
            expect(safetyHtml).toContain('FOREGROUND_SERVICE_SYSTEM_EXEMPTED');
            expect(safetyHtml).toContain('FOREGROUND_SERVICE_SPECIAL_USE');
        } finally {
            await legalServer.stop(true);
        }
    });

    test('POST /api/account-deletion logs tickets, refuses fake password verification without API_BASE_URL, enforces honeypot/rate-limit, and proxies to API_BASE_URL', async () => {
        expect(DELETION_REQUESTS_COLLECTION).toBe('deletion_requests');
        const store = new MemoryDeletionStore();
        const delServer = createLandingServer({
            port: 0,
            hostname: '127.0.0.1',
            dev: false,
            deletionStore: store,
            rateLimitMax: 4,
            env: {},
        });
        const delUrl = `http://127.0.0.1:${delServer.port}`;
        try {
            const ticketRes = await fetch(`${delUrl}/api/account-deletion`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                    email: 'DeleteMe@Example.com',
                    scope: 'account',
                    reason: 'Uninstalled app',
                }),
            });
            expect(ticketRes.status).toBe(201);
            const ticketBody = (await ticketRes.json()) as {
                ok: boolean;
                ticketId: string;
                status: string;
                accountDeleted: boolean;
                record: { email: string; scope: string };
            };
            expect(ticketBody.ok).toBe(true);
            expect(ticketBody.ticketId).toMatch(/^DEL-[0-9A-F]{8}$/);
            expect(ticketBody.status).toBe('received');
            expect(ticketBody.accountDeleted).toBe(false);
            expect(ticketBody.record.email).toBe('deleteme@example.com');

            const fakePassRes = await fetch(`${delUrl}/api/account-deletion`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                    email: 'instant@example.com',
                    password: 'correct-horse-battery',
                    scope: 'account',
                }),
            });
            expect(fakePassRes.status).toBe(501);

            const botRes = await fetch(`${delUrl}/api/account-deletion`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                    email: 'bot@example.com',
                    website: 'https://spam.example',
                }),
            });
            expect(botRes.status).toBe(400);

            const fourthRes = await fetch(`${delUrl}/api/account-deletion`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ email: 'fourth@example.com' }),
            });
            expect(fourthRes.status).toBe(201);

            const limitedRes = await fetch(`${delUrl}/api/account-deletion`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ email: 'fifth@example.com' }),
            });
            expect(limitedRes.status).toBe(429);
        } finally {
            await delServer.stop(true);
        }

        // Upstream Control API proxy verification
        let capturedUrl = '';
        let capturedPayload = '';
        const proxyServer = createLandingServer({
            port: 0,
            hostname: '127.0.0.1',
            dev: false,
            env: { API_BASE_URL: 'https://api.shuriko.test/' },
            fetch: (async (input, init) => {
                capturedUrl = String(input);
                capturedPayload = String(init?.body ?? '');
                return Response.json(
                    {
                        ok: true,
                        ticketId: 'DEL-UPSTREAM1',
                        status: 'deleted_immediately',
                        accountDeleted: true,
                    },
                    { status: 200 },
                );
            }) as typeof globalThis.fetch,
        });
        try {
            const proxyRes = await fetch(
                `http://127.0.0.1:${proxyServer.port}/api/account-deletion`,
                {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({
                        email: 'user@example.com',
                        password: 'correct-horse-battery',
                        scope: 'account',
                    }),
                },
            );
            expect(proxyRes.status).toBe(200);
            expect(capturedUrl).toBe('https://api.shuriko.test/v1/accounts/deletion-request');
            expect(capturedPayload).toContain('"password":"correct-horse-battery"');
            const proxyJson = (await proxyRes.json()) as { ok: boolean; status: string };
            expect(proxyJson.ok).toBe(true);
            expect(proxyJson.status).toBe('deleted_immediately');
        } finally {
            await proxyServer.stop(true);
        }
    });

    test('GET / renders live billing prices and the welcome offer, with no hardcoded Pro amounts', async () => {
        const catalog = {
            available: true,
            discountPercent: 40,
            freeMonthlyQuotaBytes: 2 * 1024 * 1024 * 1024,
            plans: [
                {
                    id: 'price_monthly_live',
                    interval: 'month',
                    unitAmount: 500,
                    currency: 'usd',
                    formattedPrice: '$5.00',
                    introUnitAmount: 100,
                    introFormattedPrice: '$1.00',
                    introPeriodDuration: 'P1M',
                    introCycleCount: 1,
                },
                {
                    id: 'price_yearly_live',
                    interval: 'year',
                    unitAmount: 4799,
                    currency: 'usd',
                    formattedPrice: '$47.99',
                    equivalentMonthlyFormatted: '$4.00',
                    introUnitAmount: 3999,
                    introFormattedPrice: '$39.99',
                    introPeriodDuration: 'P1Y',
                    introCycleCount: 1,
                },
            ],
        };
        let planFetches = 0;
        const priceServer = createLandingServer({
            port: 0,
            hostname: '127.0.0.1',
            dev: false,
            env: { API_BASE_URL: 'https://api.shuriko.test' },
            fetch: (async (input) => {
                const url = String(input);
                if (url.endsWith('/v1/billing/plans')) {
                    planFetches += 1;
                    return Response.json(catalog);
                }
                return Response.json({ error: 'not_found' }, { status: 404 });
            }) as typeof globalThis.fetch,
        });
        const priceBase = `http://127.0.0.1:${priceServer.port}`;
        try {
            const pageRes = await fetch(`${priceBase}/`);
            expect(pageRes.status).toBe(200);
            const html = await pageRes.text();
            const pricingHtml = html.match(/<section id="pricing"[\s\S]*?<\/section>/)?.[0] ?? '';
            expect(pricingHtml).toContain('data-pricing="live"');
            expect(pricingHtml).toContain('$39.99');
            expect(pricingHtml).toContain('$1.00');
            expect(pricingHtml).toContain('-40%');
            expect(pricingHtml).toContain('SAVE 40% YEARLY');
            expect(pricingHtml).toContain('Then $47.99 / year');
            expect(pricingHtml).toContain('/ year');
            expect(pricingHtml).toContain(
                'Welcome offer: $1.00 for the first month, then $5.00 per month, or $39.99 for the first year, then $47.99 per year.',
            );
            expect(pricingHtml).not.toContain('$3.33');
            expect(pricingHtml).not.toContain('$4.00');
            expect(pricingHtml).not.toContain('$36.00');

            const plansRes = await fetch(`${priceBase}/api/billing/plans`);
            expect(plansRes.status).toBe(200);
            const plansBody = (await plansRes.json()) as {
                available: boolean;
                plans: Array<{ introFormattedPrice?: string }>;
            };
            expect(plansBody.available).toBe(true);
            expect(plansBody.plans.map((plan) => plan.introFormattedPrice)).toEqual([
                '$1.00',
                '$39.99',
            ]);
            expect(planFetches).toBe(1);

            const offline = await fetch(`${baseUrl}/api/billing/plans`);
            expect(offline.status).toBe(200);
            expect(await offline.json()).toEqual({
                available: false,
                plans: [],
                discountPercent: null,
            });
            const offlinePage = await fetch(`${baseUrl}/`);
            const offlineHtml = await offlinePage.text();
            expect(offlineHtml).toContain('data-pricing="unavailable"');
            expect(offlineHtml).toContain('Welcome price at checkout');
            expect(offlineHtml).not.toContain('$5.00');
            expect(offlineHtml).not.toContain('$36.00');
        } finally {
            await priceServer.stop(true);
        }
    });

    test('GET /checkout renders custom Shuriko paywall and proxies checkout session & completion to API_BASE_URL without web login', async () => {
        const fetchedUrls: string[] = [];
        const token = 'tok_abcdefghijklmnopqrstuvwxyz_123456';
        const checkoutServer = createLandingServer({
            port: 0,
            hostname: '127.0.0.1',
            dev: false,
            env: { API_BASE_URL: 'https://api.shuriko.test/' },
            fetch: (async (input, init) => {
                const url = String(input);
                fetchedUrls.push(`${init?.method ?? 'GET'} ${url}`);
                if (url.endsWith(`/v1/billing/web/session/${token}`)) {
                    return Response.json({
                        sessionId: 'rcw_123',
                        billingAccountToken: '11111111-1111-4111-8111-111111111111',
                        interval: 'yearly',
                        packageId: '$rc_annual',
                        plan: 'free',
                        accessExpiresAt: null,
                        revenueCatWebApiKey: 'rcb_test_key',
                        entitlementId: 'shuriko_pro',
                    });
                }
                if (url.endsWith(`/v1/billing/web/session/${token}/complete`)) {
                    return Response.json({
                        plan: 'paid',
                        accessExpiresAt: 1900000000000,
                        managementUrl: 'https://billing.revenuecat.com/portal/tx_999',
                    });
                }
                return Response.json({ error: 'not_found' }, { status: 404 });
            }) as typeof globalThis.fetch,
        });
        const checkoutBase = `http://127.0.0.1:${checkoutServer.port}`;
        try {
            const pageRes = await fetch(
                `${checkoutBase}/checkout?session=${encodeURIComponent(token)}&interval=yearly`,
            );
            expect(pageRes.status).toBe(200);
            const html = await pageRes.text();
            expect(html).toContain('Shuriko Pro Checkout');
            expect(html).toContain('/dist/checkout.js');
            expect(html).toContain('window.__SHURIKO_CHECKOUT_STATE__=');
            expect(html).toContain(token);

            const sessionRes = await fetch(
                `${checkoutBase}/api/checkout/session?token=${encodeURIComponent(token)}`,
            );
            expect(sessionRes.status).toBe(200);
            const sessionJson = (await sessionRes.json()) as {
                billingAccountToken: string;
                revenueCatWebApiKey: string;
            };
            expect(sessionJson.billingAccountToken).toBe('11111111-1111-4111-8111-111111111111');
            expect(sessionJson.revenueCatWebApiKey).toBe('rcb_test_key');

            const completeRes = await fetch(`${checkoutBase}/api/checkout/complete`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ token }),
            });
            expect(completeRes.status).toBe(200);
            const completeJson = (await completeRes.json()) as { plan: string };
            expect(completeJson.plan).toBe('paid');

            expect(fetchedUrls).toEqual([
                `GET https://api.shuriko.test/v1/billing/web/session/${token}`,
                `POST https://api.shuriko.test/v1/billing/web/session/${token}/complete`,
            ]);

            const badSessionRes = await fetch(`${checkoutBase}/api/checkout/session?token=short`);
            expect(badSessionRes.status).toBe(400);
        } finally {
            await checkoutServer.stop(true);
        }
    });

    test('serves robots.txt and sitemap.xml with AI crawler allowances and canonical URLs', async () => {
        const seoServer = createLandingServer({
            port: 0,
            hostname: '127.0.0.1',
            dev: false,
            deletionStore: new MemoryDeletionStore(),
            env: {
                PUBLIC_SITE_URL: 'https://shuriko.cc',
                OPERATOR_LEGAL_NAME: 'Shuriko VPN',
                EFFECTIVE_DATE: '2026-11-28',
            },
        });
        const seoUrl = `http://127.0.0.1:${seoServer.port}`;
        try {
            const robotsRes = await fetch(`${seoUrl}/robots.txt`);
            expect(robotsRes.status).toBe(200);
            expect(robotsRes.headers.get('content-type')).toContain('text/plain');
            const robots = await robotsRes.text();
            expect(robots).toContain('User-agent: *');
            expect(robots).toContain('Allow: /');
            expect(robots).toContain('Disallow: /checkout');
            expect(robots).toContain('Disallow: /api/');
            expect(robots).toContain('User-agent: GPTBot');
            expect(robots).toContain('User-agent: ClaudeBot');
            expect(robots).toContain('User-agent: PerplexityBot');
            expect(robots).toContain('User-agent: Google-Extended');
            expect(robots).toContain('Sitemap: https://shuriko.cc/sitemap.xml');

            const sitemapRes = await fetch(`${seoUrl}/sitemap.xml`);
            expect(sitemapRes.status).toBe(200);
            expect(sitemapRes.headers.get('content-type')).toContain('application/xml');
            const sitemap = await sitemapRes.text();
            expect(sitemap.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
            expect(sitemap).toContain('<loc>https://shuriko.cc/</loc>');
            expect(sitemap).toContain('<loc>https://shuriko.cc/privacy</loc>');
            expect(sitemap).toContain('<loc>https://shuriko.cc/terms</loc>');
            expect(sitemap).toContain('<loc>https://shuriko.cc/data-safety</loc>');
            expect(sitemap).toContain('<loc>https://shuriko.cc/delete-account</loc>');
            expect(sitemap).not.toContain('/checkout');
            expect(sitemap).not.toContain('/privacy.html');
            expect(sitemap).toContain('<lastmod>2026-11-28</lastmod>');

            const homeRes = await fetch(`${seoUrl}/`);
            const homeHtml = await homeRes.text();
            expect(homeHtml).toContain('<link rel="canonical" href="https://shuriko.cc/" />');

            const privacyRes = await fetch(`${seoUrl}/privacy`);
            const privacyHtml = await privacyRes.text();
            expect(privacyHtml).toContain(
                '<link rel="canonical" href="https://shuriko.cc/privacy" />',
            );
        } finally {
            await seoServer.stop(true);
        }
    });
});
