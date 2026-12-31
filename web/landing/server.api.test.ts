// SPDX-License-Identifier: AGPL-3.0-only
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { DELETION_REQUESTS_COLLECTION, extractClientIp } from './server.ts';
import {
    createMockApiFetch,
    ensureLandingAssetsBuilt,
    type StartedTestServer,
    startTestLandingServer,
    withTestLandingServer,
} from './test/helpers.ts';

describe('@vpn/landing API endpoints & SEO resources', () => {
    let ctx: StartedTestServer;

    beforeAll(async () => {
        await ensureLandingAssetsBuilt();
        ctx = startTestLandingServer();
    });

    afterAll(async () => {
        await ctx?.stop();
    });

    test('extractClientIp resolves rightmost forwarded hop or defaults to 127.0.0.1', () => {
        expect(extractClientIp(new Headers())).toBe('127.0.0.1');
        expect(
            extractClientIp(new Headers({ 'x-forwarded-for': '203.0.113.1, 198.51.100.2' })),
        ).toBe('198.51.100.2');
        expect(extractClientIp(new Headers({ 'x-real-ip': '192.0.2.44' }))).toBe('192.0.2.44');
    });

    test('GET /healthz reports Bun runtime and React 19 SSR status', async () => {
        const response = await fetch(`${ctx.baseUrl}/healthz`);
        expect(response.status).toBe(200);
        const body = (await response.json()) as Record<string, unknown>;
        expect(body.ok).toBe(true);
        expect(body.service).toBe('shuriko-landing');
        expect(body.runtime).toBe('bun');
        expect(body.ssr).toBe('react-19');
    });

    test('GET /api/status returns 15 exit nodes and 5 client platforms', async () => {
        const response = await fetch(`${ctx.baseUrl}/api/status`);
        expect(response.status).toBe(200);
        const body = (await response.json()) as {
            nodes: unknown[];
            platforms: unknown[];
            freeAllowance: string;
        };
        expect(body.nodes).toHaveLength(15);
        expect(body.platforms).toHaveLength(5);
        expect(body.freeAllowance).toBe('5 GB / month');
    });

    test('GET /download/:platform handles cookieless 302 redirects, pending releases, unsafe URLs, and unknown platforms', async () => {
        await withTestLandingServer(
            {
                downloadUrls: {
                    android: 'https://downloads.shurikovpn.example/android/shuriko-1.4.2.apk',
                    linux: 'javascript:alert(1)',
                },
            },
            async ({ baseUrl, handle }) => {
                const redirectRes = await fetch(`${baseUrl}/download/android`, {
                    redirect: 'manual',
                });
                expect(redirectRes.status).toBe(302);
                expect(redirectRes.headers.get('location')).toBe(
                    'https://downloads.shurikovpn.example/android/shuriko-1.4.2.apk',
                );
                expect(redirectRes.headers.get('cache-control')).toBe('no-store');
                expect(redirectRes.headers.get('referrer-policy')).toBe('no-referrer');
                expect(redirectRes.headers.get('set-cookie')).toBeNull();
                expect(handle.getDownloadCounts().android).toBe(1);

                const headRes = await fetch(`${baseUrl}/download/android`, {
                    method: 'HEAD',
                    redirect: 'manual',
                });
                expect(headRes.status).toBe(302);
                expect(handle.getDownloadCounts().android).toBe(1);

                const pendingRes = await fetch(`${baseUrl}/download/macos`, {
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

                const unsafeRes = await fetch(`${baseUrl}/download/linux`, {
                    redirect: 'manual',
                });
                expect(unsafeRes.status).toBe(503);

                const unknownRes = await fetch(`${baseUrl}/download/solaris`, {
                    redirect: 'manual',
                });
                expect(unknownRes.status).toBe(404);

                const unknownJsonRes = await fetch(`${baseUrl}/download/solaris`, {
                    headers: { accept: 'application/json' },
                });
                expect(unknownJsonRes.status).toBe(404);
                expect(await unknownJsonRes.json()).toEqual({
                    ok: false,
                    error: 'Unknown platform',
                });
            },
        );
    });

    test('GET / and /download list every published package and leave a null iOS URL unavailable', async () => {
        const index = {
            version: '2.1.1-exp.1',
            channel: 'beta',
            downloads: {
                android: [
                    {
                        label: 'Android APK',
                        primary_url:
                            'https://play.google.com/store/apps/details?id=dev.shuriko.vpn',
                        direct_url:
                            'https://dl.shuriko.cc/v2.1.1-exp.1/android/shuriko-2.1.1-exp.1.apk',
                        sha256: '299fabc090319f24a66be48ca92c4c4fde78c41dca46860a971e6cfa6fff0d8c',
                        bytes: 115670904,
                    },
                    {
                        label: 'Android App Bundle',
                        primary_url:
                            'https://dl.shuriko.cc/v2.1.1-exp.1/android/shuriko-2.1.1-exp.1.aab',
                        sha256: '7b67aad3e5dff09da7adf4f5c506b1b8c1a4249280c6808ac4b8e667144842d8',
                        bytes: 70264279,
                    },
                ],
                ios: [
                    {
                        label: 'App Store',
                        primary_url: null,
                        direct_url: null,
                        sha256: null,
                        bytes: null,
                    },
                ],
                macos: [
                    {
                        label: 'macOS (Apple Silicon)',
                        primary_url:
                            'https://dl.shuriko.cc/v2.1.1-exp.1/macos/shuriko-2.1.1-exp.1-arm64.dmg',
                        sha256: 'a53efbb8068c32e072226aaa73d9800649d97ed46e566b8386af2872e6a5487e',
                        bytes: 138801960,
                    },
                ],
            },
        };

        await withTestLandingServer({ releaseCatalog: index }, async ({ baseUrl }) => {
            const home = await fetch(`${baseUrl}/`);
            const homeHtml = await home.text();
            expect(homeHtml).toContain('href="/download/android/apk"');
            expect(homeHtml).not.toContain('href="/download/android/play"');
            expect(homeHtml).not.toContain('href="/download/android/aab"');
            expect(homeHtml).not.toContain('Android App Bundle');
            expect(homeHtml).not.toContain('Google Play');
            expect(homeHtml).not.toContain('https://dl.shuriko.cc/');
            expect(homeHtml).not.toContain('href="/download/ios"');

            const macPage = await fetch(`${baseUrl}/vpn-for-macos`);
            expect(await macPage.text()).toContain('macOS (Apple Silicon)');

            const iosPage = await fetch(`${baseUrl}/vpn-for-ios`);
            const iosHtml = await iosPage.text();
            expect(iosHtml).toContain('Not available yet');
            expect(iosHtml).not.toContain('href="/download/ios"');

            const apk = await fetch(`${baseUrl}/download/android/apk`, { redirect: 'manual' });
            expect(apk.status).toBe(302);
            expect(apk.headers.get('location')).toBe(
                'https://dl.shuriko.cc/v2.1.1-exp.1/android/shuriko-2.1.1-exp.1.apk',
            );
            expect(apk.headers.get('referrer-policy')).toBe('no-referrer');

            const play = await fetch(`${baseUrl}/download/android/play`, {
                headers: { accept: 'application/json' },
            });
            expect(play.status).toBe(404);

            const bundle = await fetch(`${baseUrl}/download/android/aab`, {
                headers: { accept: 'application/json' },
            });
            expect(bundle.status).toBe(404);

            const playPage = await fetch(`${baseUrl}/download/android/play`, {
                redirect: 'manual',
            });
            expect(playPage.status).toBe(404);

            const mac = await fetch(`${baseUrl}/download/macos/arm64`, { redirect: 'manual' });
            expect(mac.status).toBe(302);
            expect(mac.headers.get('location')).toContain('-arm64.dmg');

            const iphone = await fetch(`${baseUrl}/download/ios`, { redirect: 'manual' });
            expect(iphone.status).toBe(503);
            const pending = (await iphone.json()) as { status: string; platform: string };
            expect(pending.status).toBe('pending');
            expect(pending.platform).toBe('ios');

            const missing = await fetch(`${baseUrl}/download/android/nope`, {
                headers: { accept: 'application/json' },
            });
            expect(missing.status).toBe(404);
        });
    });

    test('SHURIKO_GOOGLE_PLAY_ENABLED restores the Play listing link once the app is listed', async () => {
        const index = {
            version: '2.1.1-exp.1',
            channel: 'beta',
            downloads: {
                android: [
                    {
                        label: 'Android APK',
                        primary_url:
                            'https://play.google.com/store/apps/details?id=dev.shuriko.vpn',
                        direct_url:
                            'https://dl.shuriko.cc/v2.1.1-exp.1/android/shuriko-2.1.1-exp.1.apk',
                        sha256: '299fabc090319f24a66be48ca92c4c4fde78c41dca46860a971e6cfa6fff0d8c',
                        bytes: 115670904,
                    },
                ],
            },
        };

        await withTestLandingServer(
            { releaseCatalog: index, env: { SHURIKO_GOOGLE_PLAY_ENABLED: 'true' } },
            async ({ baseUrl }) => {
                const home = await fetch(`${baseUrl}/`);
                const homeHtml = await home.text();
                expect(homeHtml).toContain('href="/download/android/apk"');
                expect(homeHtml).toContain('href="/download/android/play"');

                const direct = await fetch(`${baseUrl}/download/android`, { redirect: 'manual' });
                expect(direct.headers.get('location')).toBe(
                    'https://dl.shuriko.cc/v2.1.1-exp.1/android/shuriko-2.1.1-exp.1.apk',
                );

                const play = await fetch(`${baseUrl}/download/android/play`, {
                    redirect: 'manual',
                });
                expect(play.status).toBe(302);
                expect(play.headers.get('location')).toContain('play.google.com');
            },
        );
    });

    test('POST /api/account-deletion logs tickets, refuses fake password verification without API_BASE_URL, enforces honeypot/rate-limit, and proxies to API_BASE_URL', async () => {
        expect(DELETION_REQUESTS_COLLECTION).toBe('deletion_requests');

        await withTestLandingServer({ rateLimitMax: 4, env: {} }, async ({ baseUrl }) => {
            const badJsonRes = await fetch(`${baseUrl}/api/account-deletion`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: '{invalid-json',
            });
            expect(badJsonRes.status).toBe(400);

            const ticketRes = await fetch(`${baseUrl}/api/account-deletion`, {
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

            const fakePassRes = await fetch(`${baseUrl}/api/account-deletion`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                    email: 'instant@example.com',
                    password: 'correct-horse-battery',
                    scope: 'account',
                }),
            });
            expect(fakePassRes.status).toBe(501);

            const botRes = await fetch(`${baseUrl}/api/account-deletion`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                    email: 'bot@example.com',
                    website: 'https://spam.example',
                }),
            });
            expect(botRes.status).toBe(400);

            const fourthRes = await fetch(`${baseUrl}/api/account-deletion`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ email: 'fourth@example.com' }),
            });
            expect(fourthRes.status).toBe(201);

            const limitedRes = await fetch(`${baseUrl}/api/account-deletion`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ email: 'fifth@example.com' }),
            });
            expect(limitedRes.status).toBe(429);
        });

        const proxyMock = createMockApiFetch(() =>
            Response.json(
                {
                    ok: true,
                    ticketId: 'DEL-UPSTREAM1',
                    status: 'deleted_immediately',
                    accountDeleted: true,
                },
                { status: 200 },
            ),
        );
        await withTestLandingServer(
            {
                env: { API_BASE_URL: 'https://api.shuriko.test/' },
                fetch: proxyMock.fetch,
            },
            async ({ baseUrl }) => {
                const proxyRes = await fetch(`${baseUrl}/api/account-deletion`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({
                        email: 'user@example.com',
                        password: 'correct-horse-battery',
                        scope: 'account',
                    }),
                });
                expect(proxyRes.status).toBe(200);
                expect(proxyMock.calls[0]?.url).toBe(
                    'https://api.shuriko.test/v1/accounts/deletion-request',
                );
                expect(proxyMock.calls[0]?.body).toContain('"password":"correct-horse-battery"');
                const proxyJson = (await proxyRes.json()) as { ok: boolean; status: string };
                expect(proxyJson.ok).toBe(true);
                expect(proxyJson.status).toBe('deleted_immediately');
            },
        );
    });

    test('GET /api/billing/plans caches live pricing and returns unavailable offline', async () => {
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
                const firstRes = await fetch(`${baseUrl}/api/billing/plans`);
                expect(firstRes.status).toBe(200);
                const plansBody = (await firstRes.json()) as {
                    available: boolean;
                    plans: Array<{ introFormattedPrice?: string }>;
                };
                expect(plansBody.available).toBe(true);
                expect(plansBody.plans.map((plan) => plan.introFormattedPrice)).toEqual([
                    '$1.00',
                    '$39.99',
                ]);
                await fetch(`${baseUrl}/api/billing/plans`);
                expect(mockApi.calls).toHaveLength(1);
            },
        );

        const offline = await fetch(`${ctx.baseUrl}/api/billing/plans`);
        expect(offline.status).toBe(200);
        expect(await offline.json()).toEqual({
            available: false,
            plans: [],
            discountPercent: null,
        });
    });

    test('GET /api/checkout/session & POST /api/checkout/complete validate tokens and proxy to API_BASE_URL', async () => {
        const token = 'tok_abcdefghijklmnopqrstuvwxyz_123456';
        const checkoutMock = createMockApiFetch((url) => {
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
        });

        await withTestLandingServer(
            {
                env: { API_BASE_URL: 'https://api.shuriko.test/' },
                fetch: checkoutMock.fetch,
            },
            async ({ baseUrl }) => {
                const sessionRes = await fetch(
                    `${baseUrl}/api/checkout/session?token=${encodeURIComponent(token)}`,
                );
                expect(sessionRes.status).toBe(200);
                const sessionJson = (await sessionRes.json()) as {
                    billingAccountToken: string;
                    revenueCatWebApiKey: string;
                };
                expect(sessionJson.billingAccountToken).toBe(
                    '11111111-1111-4111-8111-111111111111',
                );
                expect(sessionJson.revenueCatWebApiKey).toBe('rcb_test_key');

                const completeRes = await fetch(`${baseUrl}/api/checkout/complete`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ token }),
                });
                expect(completeRes.status).toBe(200);
                const completeJson = (await completeRes.json()) as { plan: string };
                expect(completeJson.plan).toBe('paid');

                expect(checkoutMock.calls.map((c) => `${c.method} ${c.url}`)).toEqual([
                    `GET https://api.shuriko.test/v1/billing/web/session/${token}`,
                    `POST https://api.shuriko.test/v1/billing/web/session/${token}/complete`,
                ]);

                const badSessionRes = await fetch(`${baseUrl}/api/checkout/session?token=short`);
                expect(badSessionRes.status).toBe(400);

                const badCompleteRes = await fetch(`${baseUrl}/api/checkout/complete`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ token: 'short' }),
                });
                expect(badCompleteRes.status).toBe(400);
            },
        );

        const unconfiguredSession = await fetch(
            `${ctx.baseUrl}/api/checkout/session?token=${encodeURIComponent(token)}`,
        );
        expect(unconfiguredSession.status).toBe(501);
    });

    test('serves robots.txt and sitemap.xml with AI crawler allowances and canonical URLs', async () => {
        await withTestLandingServer(
            {
                env: {
                    PUBLIC_SITE_URL: 'https://shuriko.cc',
                    OPERATOR_LEGAL_NAME: 'Shuriko VPN',
                    EFFECTIVE_DATE: '2026-11-28',
                },
            },
            async ({ baseUrl }) => {
                const robotsRes = await fetch(`${baseUrl}/robots.txt`);
                expect(robotsRes.status).toBe(200);
                expect(robotsRes.headers.get('content-type')).toContain('text/plain');
                const robots = await robotsRes.text();
                expect(robots).toContain('User-agent: *');
                expect(robots).toContain('Allow: /');
                expect(robots).toContain('Disallow: /checkout');
                expect(robots).toContain('Disallow: /api/');
                expect(robots).toContain('Content-Signal: search=yes,ai-input=yes,ai-train=yes');
                expect(robots).toContain('User-agent: Googlebot');
                expect(robots).toContain('User-agent: Bingbot');
                expect(robots).toContain('User-agent: GPTBot');
                expect(robots).toContain('User-agent: ClaudeBot');
                expect(robots).toContain('User-agent: PerplexityBot');
                expect(robots).toContain('User-agent: Google-Extended');
                expect(robots).toContain('https://shuriko.cc/llms-full.txt');
                expect(robots).toContain('Sitemap: https://shuriko.cc/sitemap.xml');

                const sitemapRes = await fetch(`${baseUrl}/sitemap.xml`);
                expect(sitemapRes.status).toBe(200);
                expect(sitemapRes.headers.get('content-type')).toContain('application/xml');
                const sitemap = await sitemapRes.text();
                expect(sitemap.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
                expect(sitemap).toContain('<loc>https://shuriko.cc/</loc>');
                expect(sitemap).toContain('<loc>https://shuriko.cc/vpn-for-android</loc>');
                expect(sitemap).toContain('<loc>https://shuriko.cc/vpn-for-ios</loc>');
                expect(sitemap).toContain('<loc>https://shuriko.cc/vpn-for-macos</loc>');
                expect(sitemap).toContain('<loc>https://shuriko.cc/vpn-for-windows</loc>');
                expect(sitemap).toContain('<loc>https://shuriko.cc/vpn-for-linux</loc>');
                expect(sitemap).toContain('<loc>https://shuriko.cc/protocols</loc>');
                expect(sitemap).toContain('<loc>https://shuriko.cc/blind-tokens</loc>');
                expect(sitemap).toContain('<loc>https://shuriko.cc/locations</loc>');
                expect(sitemap).toContain('<loc>https://shuriko.cc/locations/frankfurt</loc>');
                expect(sitemap).toContain('<loc>https://shuriko.cc/locations/sao-paulo</loc>');
                expect(sitemap).toContain('<loc>https://shuriko.cc/locations/zurich</loc>');
                expect(sitemap).toContain('<loc>https://shuriko.cc/locations/bucharest</loc>');
                expect(sitemap).toContain('<loc>https://shuriko.cc/free-vpn</loc>');
                expect(sitemap).toContain('<loc>https://shuriko.cc/privacy</loc>');
                expect(sitemap).toContain('<loc>https://shuriko.cc/terms</loc>');
                expect(sitemap).toContain('<loc>https://shuriko.cc/data-safety</loc>');
                expect(sitemap).toContain('<loc>https://shuriko.cc/delete-account</loc>');
                expect(sitemap).not.toContain('/checkout');
                expect(sitemap).not.toContain('/privacy.html');
                expect(sitemap).toContain('<lastmod>2026-11-28</lastmod>');

                const llmsRes = await fetch(`${baseUrl}/llms.txt`);
                expect(llmsRes.status).toBe(200);
                expect(llmsRes.headers.get('content-type')).toContain('text/plain');
                const llms = await llmsRes.text();
                expect(llms).toContain('# Shuriko VPN');
                expect(llms).toContain(
                    'Small team. Independent. Built to be honest and affordable.',
                );
                expect(llms).toContain('https://shuriko.cc/vpn-for-linux');
                expect(llms).toContain('https://shuriko.cc/protocols');

                const fullRes = await fetch(`${baseUrl}/llms-full.txt`);
                expect(fullRes.status).toBe(200);
                expect(fullRes.headers.get('content-type')).toContain('text/plain');
                const full = await fullRes.text();
                expect(full).toContain('Free VPN with no ads and no account');
                expect(full).toContain('https://shuriko.cc/locations/zurich');
                expect(full).toContain('https://shuriko.cc/locations/bucharest');
                expect(full).toContain('no finished independent audit');
            },
        );
    });
});
