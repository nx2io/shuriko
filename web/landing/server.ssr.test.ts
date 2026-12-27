// SPDX-License-Identifier: AGPL-3.0-only
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
    createMockApiFetch,
    ensureLandingAssetsBuilt,
    LANDING_PUBLIC_DIR,
    LANDING_ROOT,
    type StartedTestServer,
    startTestLandingServer,
    withTestLandingServer,
} from './test/helpers.ts';

const landingDataPath = join(LANDING_ROOT, 'src', 'data', 'landingData.ts');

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

describe('@vpn/landing SSR, spacing system & asset integrity', () => {
    let ctx: StartedTestServer;

    beforeAll(async () => {
        await ensureLandingAssetsBuilt();
        ctx = startTestLandingServer();
    });

    afterAll(async () => {
        await ctx?.stop();
    });

    test('GET / streams consumer SSR HTML with d3-geo vector map, zero raster/canvas elements, and zero developer jargon', async () => {
        const [response, statusRes] = await Promise.all([
            fetch(`${ctx.baseUrl}/`),
            fetch(`${ctx.baseUrl}/api/status`),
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
        expect(html).toContain('<title>Free VPN with no ads or account | Shuriko</title>');
        expect(html).toContain(
            '<meta name="description" content="Free VPN with no ads and no account. All 15 RAM-only locations, 5 GB a month. Pro removes the cap and covers 5 devices." />',
        );
        expect(html).toContain('name="keywords"');
        expect(html).toContain('free vpn no ads');
        expect(html).toContain('rel="alternate"');
        expect(html).toContain('/llms-full.txt');
        expect(
            html.includes('Privacy that doesn’t ask for trust.') ||
                html.includes("Privacy that doesn't ask for trust."),
        ).toBe(true);
        expect(html).toContain('Download Shuriko Free');
        expect(html).toContain('How Blind Privacy Works');
        expect(html).toMatch(/how blind privacy works/i);
        expect(html).toContain('Small team. Independent. Built to be honest and affordable.');
        expect(html).toContain('We have 15 server locations today');
        expect(html).toContain('Hysteria 2');
        expect(html).toContain('VLESS');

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
        expect(html).toContain('World map showing 15 Shuriko VPN RAM-only server locations');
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
            'about',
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
        expect(networkHtml).toContain('aria-label="Server locations"');

        const mapSvgMatch = networkHtml.match(
            /<svg\b[^>]*aria-label="World map showing 15 Shuriko VPN RAM-only server locations"[^>]*>([\s\S]*?)<\/svg>/,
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
        expect(htmlWithoutScripts).not.toContain('ch-zur-01');
        expect(htmlWithoutScripts).not.toContain('au-syd-01');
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

    test('serves spacing-system CSS, Three.js-free client bundle, SVG flags, fonts, and returns 404 for removed raster images', async () => {
        const cssRes = await fetch(`${ctx.baseUrl}/styles.css`);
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

        const jsRes = await fetch(`${ctx.baseUrl}/dist/client.js`);
        expect(jsRes.status).toBe(200);
        expect(jsRes.headers.get('content-type')).toContain('application/javascript');
        const jsText = await jsRes.text();

        const distDir = join(LANDING_PUBLIC_DIR, 'dist');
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

        const avifRes = await fetch(`${ctx.baseUrl}/images/screen-home.avif`);
        expect(avifRes.status).toBe(404);

        const webpRes = await fetch(`${ctx.baseUrl}/images/screen-home.webp`);
        expect(webpRes.status).toBe(404);

        const flagRes = await fetch(`${ctx.baseUrl}/icons/flags/ch.svg`);
        expect(flagRes.status).toBe(200);
        expect(flagRes.headers.get('content-type')).toContain('image/svg+xml');

        const fontRes = await fetch(`${ctx.baseUrl}/fonts/space_grotesk.ttf`);
        expect(fontRes.status).toBe(200);
        expect(fontRes.headers.get('content-type')).toContain('font/ttf');

        const gscRes = await fetch(`${ctx.baseUrl}/google12b409d2a854f984.html`);
        expect(gscRes.status).toBe(200);
        expect(gscRes.headers.get('content-type')).toContain('text/html');
        expect(await gscRes.text()).toBe('google-site-verification: google12b409d2a854f984.html');

        const landingDockerfile = readFileSync(
            join(LANDING_ROOT, '..', '..', 'infra', 'docker', 'dockerfiles', 'landing.Dockerfile'),
            'utf8',
        );
        expect(landingDockerfile).toContain('bun run build');
        expect(landingDockerfile).toContain('COPY --from=builder /app/web/landing/public public');
    });

    test('rejects path traversal and renders 404 HTML with spacing-system CTA for unknown routes', async () => {
        const traversalRaw = await fetch(`${ctx.baseUrl}/../../package.json`);
        expect(traversalRaw.status).toBe(404);

        const traversalEncoded = await fetch(`${ctx.baseUrl}/%2e%2e/package.json`);
        expect(traversalEncoded.status).toBe(404);

        const missingRes = await fetch(`${ctx.baseUrl}/nonexistent-route`);
        expect(missingRes.status).toBe(404);
        expect(missingRes.headers.get('content-type')).toContain('text/html');
        const missingHtml = await missingRes.text();
        expect(missingHtml).toContain('Page not found');
        expect(missingHtml).toContain('btn-md');
        expect(missingHtml).toContain('Return Home');
    });

    test('GET / reflects availableDownloads cleanly without exposing unsafe download URLs', async () => {
        await withTestLandingServer(
            {
                downloadUrls: {
                    android: 'https://downloads.shurikovpn.example/android/shuriko-1.4.2.apk',
                    linux: 'javascript:alert(1)',
                },
            },
            async ({ baseUrl }) => {
                const ssrRes = await fetch(`${baseUrl}/`);
                const ssrHtml = await ssrRes.text();
                expect(ssrHtml).toContain('href="/download/android"');
                expect(ssrHtml).not.toContain('javascript:alert');
            },
        );
    });

    test('serves legal compliance pages (/privacy, /terms, /delete-account, /data-safety) with env-driven operator metadata', async () => {
        await withTestLandingServer(
            {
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
            },
            async ({ baseUrl }) => {
                const privacyRes = await fetch(`${baseUrl}/privacy`);
                expect(privacyRes.status).toBe(200);
                const privacyHtml = await privacyRes.text();
                expect(privacyHtml).toContain('android.permission.BIND_VPN_SERVICE');
                expect(privacyHtml).toContain('Shuriko Privacy Labs AG');
                expect(privacyHtml).toContain('dpo@shuriko.cc');
                expect(privacyHtml).toContain('help@shuriko.cc');
                expect(privacyHtml).toContain('Zurich, Switzerland');
                expect(privacyHtml).toContain('2026-12-01');
                expect(privacyHtml).toContain('Hysteria 2');
                expect(privacyHtml).toContain('VLESS/REALITY');
                expect(privacyHtml).toContain('disabled by default');
                expect(privacyHtml).toContain('Device Record Kept After Guest Deletion');
                expect(privacyHtml).toContain('Unused Guest Accounts');
                expect(privacyHtml).toContain('window.__SHURIKO_LEGAL_STATE__=');

                const privacyAliasRes = await fetch(`${baseUrl}/privacy.html`);
                expect(privacyAliasRes.status).toBe(200);

                const termsRes = await fetch(`${baseUrl}/terms`);
                expect(termsRes.status).toBe(200);
                const termsHtml = await termsRes.text();
                expect(termsHtml).toContain('Terms of Use &amp; Acceptable Use Policy');
                expect(termsHtml).toContain('5 GB Monthly Allowance');
                expect(termsHtml).toContain('netsec@shuriko.cc');

                const delRes = await fetch(`${baseUrl}/delete-account`);
                expect(delRes.status).toBe(200);
                const delHtml = await delRes.text();
                expect(delHtml).toContain('Account &amp; Data Deletion Portal');
                expect(delHtml).toContain('id="account-deletion-form"');
                expect(delHtml).toContain('id="deletion-email"');
                expect(delHtml).toContain('id="deletion-password"');
                expect(delHtml).toContain('Delete Account Permanently');
                expect(delHtml).toContain('Guest Device Usage Record');
                expect(delHtml).toContain('After 3 months without use');

                const safetyRes = await fetch(`${baseUrl}/data-safety`);
                expect(safetyRes.status).toBe(200);
                const safetyHtml = await safetyRes.text();
                expect(safetyHtml).toContain(
                    'Google Play Data Safety &amp; Android Permission Audit',
                );
                expect(safetyHtml).toContain('android.permission.QUERY_ALL_PACKAGES');
                expect(safetyHtml).toContain('FOREGROUND_SERVICE_SYSTEM_EXEMPTED');
                expect(safetyHtml).toContain('FOREGROUND_SERVICE_SPECIAL_USE');
                expect(safetyHtml).toContain('Off by Default (Opt-In Only)');
            },
        );
    });

    test('GET / renders live billing prices and the welcome offer, with no hardcoded Pro amounts', async () => {
        const catalog = {
            available: true,
            discountPercent: 40,
            freeMonthlyQuotaBytes: 5 * 1024 * 1024 * 1024,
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
        const mockApi = createMockApiFetch((url) => {
            if (url.endsWith('/v1/billing/plans')) {
                return Response.json(catalog);
            }
            return Response.json({ error: 'not_found' }, { status: 404 });
        });

        await withTestLandingServer(
            {
                env: { API_BASE_URL: 'https://api.shuriko.test' },
                fetch: mockApi.fetch,
            },
            async ({ baseUrl }) => {
                const pageRes = await fetch(`${baseUrl}/`);
                expect(pageRes.status).toBe(200);
                const html = await pageRes.text();
                const pricingHtml =
                    html.match(/<section id="pricing"[\s\S]*?<\/section>/)?.[0] ?? '';
                expect(pricingHtml).toContain('data-pricing="live"');
                expect(pricingHtml).toContain('$39.99');
                expect(pricingHtml).toContain('$1.00');
                expect(pricingHtml).toContain('-40%');
                expect(pricingHtml).toContain('Save 40% yearly');
                expect(pricingHtml).toContain('Then $47.99 / year');
                expect(pricingHtml).toContain('/ year');
                expect(pricingHtml).toContain(
                    'Welcome offer: $1.00 for the first month, then $5.00 per month, or $39.99 for the first year, then $47.99 per year.',
                );
                expect(pricingHtml).not.toContain('$3.33');
                expect(pricingHtml).not.toContain('$4.00');
                expect(pricingHtml).not.toContain('$36.00');
            },
        );

        const offlinePage = await fetch(`${ctx.baseUrl}/`);
        const offlineHtml = await offlinePage.text();
        expect(offlineHtml).toContain('data-pricing="unavailable"');
        expect(offlineHtml).toContain('Welcome price at checkout');
        expect(offlineHtml).not.toContain('$5.00');
        expect(offlineHtml).not.toContain('$36.00');
    });

    test('links the status page from every page and shows live health from the server', async () => {
        const paths = [
            '/',
            '/locations',
            '/locations/zurich',
            '/vpn-for-linux',
            '/privacy',
            '/checkout',
        ];
        for (const path of paths) {
            const html = await (await fetch(`${ctx.baseUrl}${path}`)).text();
            expect(html).toContain('href="https://status.shuriko.cc"');
            expect(html).toContain('Service status');
            expect(html).not.toContain('All systems operational');
        }

        const statusMock = createMockApiFetch((url) =>
            url.endsWith('/summary.json')
                ? Response.json({ page: { status: 'HASISSUES' } })
                : Response.json({
                      components: [
                          { name: 'Germany Nodes', status: 'OPERATIONAL' },
                          { name: 'Japan Nodes', status: 'MAJOROUTAGE' },
                      ],
                  }),
        );
        await withTestLandingServer(
            { statusPageUrl: 'https://status.shuriko.cc', fetch: statusMock.fetch },
            async ({ baseUrl }) => {
                const homeHtml = await (await fetch(`${baseUrl}/`)).text();
                expect(homeHtml).toContain('Some systems have issues');
                expect(homeHtml).toContain('window.__SHURIKO_SERVICE_STATUS__=');

                const tokyoHtml = await (await fetch(`${baseUrl}/locations/tokyo`)).text();
                expect(tokyoHtml).toContain('data-health="down"');
                const zurichHtml = await (await fetch(`${baseUrl}/locations/zurich`)).text();
                expect(zurichHtml).toContain('Status not reported');
                expect(statusMock.calls).toHaveLength(2);
            },
        );
    });

    test('footer links on sub-pages lead back to the home page sections', async () => {
        for (const path of ['/locations/zurich', '/checkout', '/protocols', '/privacy']) {
            const html = await (await fetch(`${ctx.baseUrl}${path}`)).text();
            expect(html).toContain('href="/#pricing"');
            expect(html).not.toContain('href="#pricing"');
            expect(html).not.toContain('href="#download"');
        }
    });

    test('says the desktop apps support WireGuard only', async () => {
        const laterVersion = 'VLESS + REALITY and Hysteria 2 come in a later version.';
        for (const id of ['macos', 'windows', 'linux']) {
            const html = await (await fetch(`${ctx.baseUrl}/vpn-for-${id}`)).text();
            const page = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
            expect(page).toContain(`WireGuard® only for now. ${laterVersion}`);
            expect(page).not.toContain('VLESS/REALITY (Auto)');
            expect(page).not.toMatch(/fall(s)? ?back/i);
        }
        for (const id of ['android', 'ios']) {
            const html = await (await fetch(`${ctx.baseUrl}/vpn-for-${id}`)).text();
            expect(html).toContain('WireGuard®, Hysteria 2, and VLESS/REALITY');
            expect(html).not.toContain(laterVersion);
        }
        for (const path of ['/', '/protocols', '/terms', '/locations/bucharest']) {
            const html = await (await fetch(`${ctx.baseUrl}${path}`)).text();
            expect(html).toMatch(/WireGuard®? only/);
        }
    });

    test('GET /checkout renders custom Shuriko paywall and embeds sanitized checkout state', async () => {
        const token = 'tok_abcdefghijklmnopqrstuvwxyz_123456';
        await withTestLandingServer({}, async ({ baseUrl }) => {
            const pageRes = await fetch(
                `${baseUrl}/checkout?session=${encodeURIComponent(token)}&interval=yearly`,
            );
            expect(pageRes.status).toBe(200);
            const html = await pageRes.text();
            expect(html).toContain('Shuriko Pro Checkout');
            expect(html).toContain('/dist/checkout.js');
            expect(html).toContain('window.__SHURIKO_CHECKOUT_STATE__=');
            expect(html).toContain(token);
        });
    });

    test('renders canonical link tags on / and /privacy using PUBLIC_SITE_URL', async () => {
        await withTestLandingServer(
            {
                env: {
                    PUBLIC_SITE_URL: 'https://shuriko.cc',
                    OPERATOR_LEGAL_NAME: 'Shuriko VPN',
                    EFFECTIVE_DATE: '2026-11-28',
                },
            },
            async ({ baseUrl }) => {
                const homeRes = await fetch(`${baseUrl}/`);
                const homeHtml = await homeRes.text();
                expect(homeHtml).toContain('<link rel="canonical" href="https://shuriko.cc/" />');

                const privacyRes = await fetch(`${baseUrl}/privacy`);
                const privacyHtml = await privacyRes.text();
                expect(privacyHtml).toContain(
                    '<link rel="canonical" href="https://shuriko.cc/privacy" />',
                );

                // Dedicated OS pages & JSON-LD structured data
                for (const osPath of [
                    '/vpn-for-android',
                    '/vpn-for-ios',
                    '/vpn-for-macos',
                    '/vpn-for-windows',
                    '/vpn-for-linux',
                ]) {
                    const res = await fetch(`${baseUrl}${osPath}`);
                    expect(res.status).toBe(200);
                    const html = await res.text();
                    expect(html).toContain(
                        `<link rel="canonical" href="https://shuriko.cc${osPath}" />`,
                    );
                    expect(html).toContain('application/ld+json');
                    expect(html).toContain('SoftwareApplication');
                    expect(html).toContain('window.__SHURIKO_PLATFORM_STATE__=');
                }

                // Alias resolves cleanly with canonical URL
                const aliasRes = await fetch(`${baseUrl}/linux`);
                expect(aliasRes.status).toBe(200);
                expect(await aliasRes.text()).toContain(
                    '<link rel="canonical" href="https://shuriko.cc/vpn-for-linux" />',
                );

                // Dedicated SEO & GEO topical pages
                for (const guidePath of [
                    '/protocols',
                    '/blind-tokens',
                    '/locations',
                    '/free-vpn',
                ]) {
                    const res = await fetch(`${baseUrl}${guidePath}`);
                    expect(res.status).toBe(200);
                    const html = await res.text();
                    expect(html).toContain(
                        `<link rel="canonical" href="https://shuriko.cc${guidePath}" />`,
                    );
                    expect(html).toContain('application/ld+json');
                    expect(html).toContain('FAQPage');
                    expect(html).toContain('window.__SHURIKO_GUIDE_STATE__=');
                }

                for (const locationPath of [
                    '/locations/frankfurt',
                    '/locations/sao-paulo',
                    '/locations/zurich',
                    '/locations/bucharest',
                ]) {
                    const res = await fetch(`${baseUrl}${locationPath}`);
                    expect(res.status).toBe(200);
                    const html = await res.text();
                    expect(html).toContain(
                        `<link rel="canonical" href="https://shuriko.cc${locationPath}" />`,
                    );
                    expect(html).toContain('included on the free plan');
                    expect(html).toContain('FAQPage');
                    expect(html).toContain('window.__SHURIKO_LOCATION_STATE__=');
                }
            },
        );
    });
});
