// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 KYRAZO LLC and contributors
// Additional terms under AGPL section 7 apply. See ADDITIONAL_TERMS.md.
import { extname, join, resolve, sep } from 'node:path';
import {
    CLIENT_PLATFORMS,
    type ClientPlatform,
    EXIT_NODES,
    INITIAL_LANDING_STATE,
    type LandingPricingData,
} from './src/data/landingData.ts';
import { LOCATION_PAGE_ROUTE_MAP } from './src/data/locationPages.ts';
import { GUIDE_PAGE_ROUTE_MAP, OS_PAGE_ROUTE_MAP } from './src/data/seoPagesData.ts';
import {
    createDeletionStore,
    DELETION_REQUESTS_COLLECTION,
    type DeletionStore,
    FirestoreDeletionStore,
    MemoryDeletionStore,
} from './src/legal/deletionStore.ts';
import {
    LEGAL_ROUTE_MAP,
    type LegalOperatorConfig,
    resolveLegalOperatorConfig,
} from './src/legal/legalConfig.ts';
import { createIpRateLimiter } from './src/legal/rateLimit.ts';
import { parseLandingPricing } from './src/pricingCatalog.ts';
import { resolveRealUsersKey } from './src/realUsers.ts';
import {
    EMPTY_RELEASE_CATALOG,
    parseReleaseCatalog,
    type ResolvedReleaseCatalog,
    sanitizeDownloadUrl,
} from './src/releaseCatalog.ts';
import {
    renderCheckoutStream,
    renderGuideStream,
    renderLandingStream,
    renderLegalStream,
    renderLocationStream,
    renderNotFoundHtml,
    renderPlatformStream,
} from './src/render.tsx';
import {
    buildSitemapEntries,
    renderLlmsFullTxt,
    renderLlmsTxt,
    renderRobotsTxt,
    renderSitemapXml,
    resolveSiteOrigin,
} from './src/seo.ts';
import { createServiceStatusLoader, STATUS_PAGE_URL } from './src/serviceStatus.ts';

export {
    createDeletionStore,
    DELETION_REQUESTS_COLLECTION,
    FirestoreDeletionStore,
    LEGAL_ROUTE_MAP,
    MemoryDeletionStore,
    resolveLegalOperatorConfig,
};

const PLATFORM_IDS = new Set<ClientPlatform['id']>(CLIENT_PLATFORMS.map((p) => p.id));

const PLATFORM_DOWNLOAD_ENV_KEYS: Record<ClientPlatform['id'], string> = {
    android: 'SHURIKO_DOWNLOAD_ANDROID_URL',
    ios: 'SHURIKO_DOWNLOAD_IOS_URL',
    macos: 'SHURIKO_DOWNLOAD_MACOS_URL',
    windows: 'SHURIKO_DOWNLOAD_WINDOWS_URL',
    linux: 'SHURIKO_DOWNLOAD_LINUX_URL',
};

const DEFAULT_RELEASE_INDEX_URL = 'https://dl.shuriko.cc/releases.json';

const TRUTHY_ENV_VALUES = new Set(['1', 'true', 'yes', 'on']);

function resolveGooglePlayEnabled(
    env: Record<string, string | undefined>,
    override: boolean | undefined,
): boolean {
    if (override !== undefined) return override;
    const enabled = env.SHURIKO_GOOGLE_PLAY_ENABLED?.trim().toLowerCase();
    if (enabled !== undefined) return enabled === '' ? false : TRUTHY_ENV_VALUES.has(enabled);
    return Boolean(env.SHURIKO_GOOGLE_PLAY_URL?.trim());
}

function resolveReleaseIndexUrl(
    env: Record<string, string | undefined>,
    override: string | null | undefined,
): string | null {
    if (override !== undefined) return override;
    const fromEnv = env.SHURIKO_RELEASE_INDEX_URL;
    if (fromEnv !== undefined) {
        const trimmed = fromEnv.trim();
        return trimmed ? trimmed : null;
    }
    return DEFAULT_RELEASE_INDEX_URL;
}

function resolveStatusPageUrl(
    env: Record<string, string | undefined>,
    override: string | null | undefined,
): string | null {
    if (override !== undefined) return override;
    const fromEnv = env.SHURIKO_STATUS_PAGE_URL;
    if (fromEnv === undefined) return STATUS_PAGE_URL;
    return sanitizeDownloadUrl(fromEnv)?.replace(/\/+$/, '') ?? null;
}

function resolveDownloadUrls(
    env: Record<string, string | undefined>,
    overrides?: Partial<Record<ClientPlatform['id'], string>>,
): Record<ClientPlatform['id'], string | null> {
    const resolved = {} as Record<ClientPlatform['id'], string | null>;
    for (const platform of CLIENT_PLATFORMS) {
        const overrideVal = overrides?.[platform.id];
        const envVal = env[PLATFORM_DOWNLOAD_ENV_KEYS[platform.id]];
        resolved[platform.id] = sanitizeDownloadUrl(overrideVal ?? envVal);
    }
    return resolved;
}

export function extractClientIp(headers: Headers): string {
    const forwarded = headers.get('x-forwarded-for') || headers.get('x-real-ip');
    if (!forwarded) return '127.0.0.1';
    const hops = String(forwarded)
        .split(',')
        .map((part) => part.trim())
        .filter((part) => part.length > 0);
    return hops.length > 0 ? hops[hops.length - 1] : '127.0.0.1';
}

const publicDir = resolve(join(import.meta.dir, 'public'));

const MIME_TYPES: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.avif': 'image/avif',
    '.ttf': 'font/ttf',
    '.woff2': 'font/woff2',
    '.txt': 'text/plain; charset=utf-8',
    '.xml': 'application/xml; charset=utf-8',
};

function resolvePublicFile(rawPathname: string): string | null {
    if (rawPathname.includes('..') || rawPathname.includes('\\')) {
        return null;
    }
    let decoded: string;
    try {
        decoded = decodeURIComponent(rawPathname);
    } catch {
        return null;
    }
    if (decoded.includes('..') || decoded.includes('\\') || decoded.includes('\0')) {
        return null;
    }
    const rel = decoded.replace(/^\/+/, '');
    if (!rel) return null;
    const candidate = resolve(publicDir, rel);
    if (!candidate.startsWith(publicDir + sep)) {
        return null;
    }
    return candidate;
}

export interface LandingServerHandle {
    server: ReturnType<typeof Bun.serve>;
    port: number;
    notifyReload: () => void;
    getDownloadCounts: () => Record<ClientPlatform['id'], number>;
    stop: (closeActiveConnections?: boolean) => Promise<void>;
}

export interface CreateLandingServerOptions {
    port?: number;
    hostname?: string;
    dev?: boolean;
    env?: Record<string, string | undefined>;
    downloadUrls?: Partial<Record<ClientPlatform['id'], string>>;
    releaseIndexUrl?: string | null;
    releaseCatalog?: unknown;
    /** `null` turns off live status lookups. */
    statusPageUrl?: string | null;
    /** Shows Google Play download entries once the listing is live. Defaults to the env vars. */
    googlePlayEnabled?: boolean;
    operatorConfig?: Partial<LegalOperatorConfig>;
    apiBaseUrl?: string;
    fetch?: typeof globalThis.fetch;
    deletionStore?: DeletionStore;
    rateLimitWindowMs?: number;
    rateLimitMax?: number;
}

export function createLandingServer(options?: CreateLandingServerOptions): LandingServerHandle {
    const env = options?.env ?? process.env;
    const port = options?.port ?? Number(env.PORT || 4100);
    const hostname = options?.hostname ?? '0.0.0.0';
    const dev = options?.dev ?? false;

    const operatorConfig = resolveLegalOperatorConfig(env, options?.operatorConfig);
    const siteOrigin = resolveSiteOrigin(env);
    const realUsersKey = resolveRealUsersKey(env);
    const apiBaseUrl = String(
        options?.apiBaseUrl ?? env.API_BASE_URL ?? env.CONTROL_API_BASE_URL ?? '',
    )
        .trim()
        .replace(/\/+$/, '');
    const fetchImpl = options?.fetch ?? globalThis.fetch;
    const deletionStore = createDeletionStore({
        store: options?.deletionStore,
        env,
    });
    const rateLimiter = createIpRateLimiter({
        windowMs: options?.rateLimitWindowMs ?? 60_000,
        maxRequests: options?.rateLimitMax ?? 10,
    });

    const loadServiceStatus = createServiceStatusLoader({
        pageUrl: resolveStatusPageUrl(env, options?.statusPageUrl),
        fetch: fetchImpl,
    });

    const downloadUrls = resolveDownloadUrls(env, options?.downloadUrls);
    const googlePlayEnabled = resolveGooglePlayEnabled(env, options?.googlePlayEnabled);
    const releaseIndexUrl = resolveReleaseIndexUrl(env, options?.releaseIndexUrl);
    const pinnedRelease =
        options?.releaseCatalog !== undefined
            ? parseReleaseCatalog(options.releaseCatalog, { googlePlayEnabled })
            : null;
    let releaseCache: { expiresAt: number; value: ResolvedReleaseCatalog } | null = pinnedRelease
        ? { expiresAt: Number.POSITIVE_INFINITY, value: pinnedRelease }
        : null;

    async function loadReleaseCatalog(): Promise<ResolvedReleaseCatalog> {
        if (pinnedRelease) return pinnedRelease;
        if (!releaseIndexUrl) return EMPTY_RELEASE_CATALOG;
        const now = Date.now();
        if (releaseCache && releaseCache.expiresAt > now) return releaseCache.value;
        try {
            const upstream = await fetchImpl(releaseIndexUrl, {
                method: 'GET',
                headers: { accept: 'application/json' },
                signal: AbortSignal.timeout(2000),
            });
            if (!upstream.ok) return releaseCache?.value ?? EMPTY_RELEASE_CATALOG;
            const parsed = parseReleaseCatalog(await upstream.json(), { googlePlayEnabled });
            releaseCache = { expiresAt: now + 60_000, value: parsed };
            return parsed;
        } catch {
            return releaseCache?.value ?? EMPTY_RELEASE_CATALOG;
        }
    }

    function availabilityFor(
        catalog: ResolvedReleaseCatalog,
    ): Record<ClientPlatform['id'], boolean> {
        return {
            android: Boolean(downloadUrls.android || catalog.primaryTarget.android),
            ios: Boolean(downloadUrls.ios || catalog.primaryTarget.ios),
            macos: Boolean(downloadUrls.macos || catalog.primaryTarget.macos),
            windows: Boolean(downloadUrls.windows || catalog.primaryTarget.windows),
            linux: Boolean(downloadUrls.linux || catalog.primaryTarget.linux),
        };
    }
    const downloadCounts: Record<ClientPlatform['id'], number> = {
        android: 0,
        ios: 0,
        macos: 0,
        windows: 0,
        linux: 0,
    };

    const reloadClients = new Set<ReadableStreamDefaultController<Uint8Array>>();
    const encoder = new TextEncoder();
    let pricingCache: { expiresAt: number; value: LandingPricingData } | null = null;

    async function loadLandingPricing(): Promise<LandingPricingData> {
        const unavailable: LandingPricingData = {
            available: false,
            plans: [],
            discountPercent: null,
        };
        const now = Date.now();
        if (pricingCache && pricingCache.expiresAt > now) {
            return pricingCache.value;
        }
        if (!apiBaseUrl) return unavailable;
        try {
            const upstream = await fetchImpl(`${apiBaseUrl}/v1/billing/plans`, {
                method: 'GET',
                headers: { accept: 'application/json' },
                signal: AbortSignal.timeout(1500),
            });
            if (!upstream.ok) return unavailable;
            const parsed = parseLandingPricing(await upstream.json());
            if (parsed.available) {
                pricingCache = { expiresAt: now + 60_000, value: parsed };
            }
            return parsed;
        } catch {
            return unavailable;
        }
    }

    async function handleAccountDeletionPost(
        payload: Record<string, unknown>,
        clientIp: string,
    ): Promise<Response> {
        const jsonHeaders = {
            'content-type': 'application/json; charset=utf-8',
            'cache-control': 'no-store',
        };

        if (!rateLimiter.check(clientIp)) {
            return new Response(
                JSON.stringify({
                    ok: false,
                    error: 'Too many deletion requests from this IP. Please wait a minute and try again.',
                }),
                { status: 429, headers: jsonHeaders },
            );
        }

        if (typeof payload.website === 'string' && payload.website.trim().length > 0) {
            return new Response(
                JSON.stringify({ ok: false, error: 'Automated submission rejected.' }),
                { status: 400, headers: jsonHeaders },
            );
        }

        const rawPassword = typeof payload.password === 'string' ? payload.password : '';

        if (apiBaseUrl) {
            try {
                const upstream = await fetchImpl(`${apiBaseUrl}/v1/accounts/deletion-request`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({
                        email: payload.email,
                        password: rawPassword || undefined,
                        scope: payload.scope,
                        reason: payload.reason,
                    }),
                });
                const upstreamText = await upstream.text();
                let upstreamJson: unknown = {};
                try {
                    upstreamJson = upstreamText ? JSON.parse(upstreamText) : {};
                } catch {
                    upstreamJson = { ok: false, error: 'Invalid response from control API.' };
                }
                return new Response(JSON.stringify(upstreamJson), {
                    status: upstream.status,
                    headers: jsonHeaders,
                });
            } catch {
                return new Response(
                    JSON.stringify({
                        ok: false,
                        error: 'Control API is unavailable for account deletion.',
                    }),
                    { status: 502, headers: jsonHeaders },
                );
            }
        }

        if (rawPassword.length > 0) {
            return new Response(
                JSON.stringify({
                    ok: false,
                    error: 'Password-verified immediate account deletion requires API_BASE_URL to be configured.',
                }),
                { status: 501, headers: jsonHeaders },
            );
        }

        try {
            const result = await deletionStore.requestDeletion(payload);
            return new Response(JSON.stringify(result), { status: 201, headers: jsonHeaders });
        } catch (err) {
            const status =
                typeof err === 'object' &&
                err !== null &&
                'statusCode' in err &&
                typeof (err as { statusCode?: unknown }).statusCode === 'number'
                    ? (err as { statusCode: number }).statusCode
                    : 400;
            return new Response(
                JSON.stringify({
                    ok: false,
                    error: err instanceof Error ? err.message : 'Invalid account deletion request.',
                }),
                { status, headers: jsonHeaders },
            );
        }
    }

    const server = Bun.serve({
        port,
        hostname,
        async fetch(request) {
            const url = new URL(request.url);
            const { pathname } = url;

            if (request.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
                const [pricing, catalog, serviceStatus] = await Promise.all([
                    loadLandingPricing(),
                    loadReleaseCatalog(),
                    loadServiceStatus(),
                ]);
                const stream = await renderLandingStream({
                    initialState: {
                        ...INITIAL_LANDING_STATE,
                        availableDownloads: availabilityFor(catalog),
                        releases: catalog.view,
                        pricing,
                    },
                    serviceStatus,
                    realUsersKey,
                    dev,
                    siteOrigin,
                });
                return new Response(stream, {
                    status: 200,
                    headers: {
                        'content-type': 'text/html; charset=utf-8',
                        'cache-control': 'no-cache',
                    },
                });
            }

            if (request.method === 'GET' && (pathname === '/checkout' || pathname === '/pay')) {
                const rawToken = url.searchParams.get('session')?.trim() ?? '';
                const sessionToken = /^[A-Za-z0-9_-]{24,128}$/.test(rawToken) ? rawToken : null;
                const rawInterval = url.searchParams.get('interval')?.trim().toLowerCase();
                const interval = rawInterval === 'monthly' ? 'monthly' : 'yearly';
                const rawPkg = url.searchParams.get('package_id')?.trim() ?? '';
                const packageId = /^[a-zA-Z0-9_$.-]{1,128}$/.test(rawPkg) ? rawPkg : null;
                const stream = await renderCheckoutStream({
                    initialState: {
                        sessionToken,
                        interval,
                        packageId,
                    },
                    serviceStatus: await loadServiceStatus(),
                    dev,
                });
                return new Response(stream, {
                    status: 200,
                    headers: {
                        'content-type': 'text/html; charset=utf-8',
                        'cache-control': 'no-store',
                    },
                });
            }

            if (request.method === 'GET' && pathname === '/api/checkout/session') {
                const jsonHeaders = {
                    'content-type': 'application/json; charset=utf-8',
                    'cache-control': 'no-store',
                };
                const rawToken = url.searchParams.get('token')?.trim() ?? '';
                if (!/^[A-Za-z0-9_-]{24,128}$/.test(rawToken)) {
                    return Response.json(
                        { error: 'Invalid checkout session token.' },
                        { status: 400, headers: jsonHeaders },
                    );
                }
                if (!apiBaseUrl) {
                    return Response.json(
                        { error: 'Control API is not configured on this landing server.' },
                        { status: 501, headers: jsonHeaders },
                    );
                }
                try {
                    const upstream = await fetchImpl(
                        `${apiBaseUrl}/v1/billing/web/session/${encodeURIComponent(rawToken)}`,
                        { method: 'GET', headers: { accept: 'application/json' } },
                    );
                    const text = await upstream.text();
                    return new Response(text || '{}', {
                        status: upstream.status,
                        headers: jsonHeaders,
                    });
                } catch {
                    return Response.json(
                        { error: 'Control API is unavailable for web checkout.' },
                        { status: 502, headers: jsonHeaders },
                    );
                }
            }

            if (request.method === 'POST' && pathname === '/api/checkout/complete') {
                const jsonHeaders = {
                    'content-type': 'application/json; charset=utf-8',
                    'cache-control': 'no-store',
                };
                let payload: Record<string, unknown> = {};
                try {
                    const parsed = await request.json();
                    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                        payload = parsed as Record<string, unknown>;
                    }
                } catch {
                    return Response.json(
                        { error: 'Invalid JSON body.' },
                        { status: 400, headers: jsonHeaders },
                    );
                }
                const rawToken = typeof payload.token === 'string' ? payload.token.trim() : '';
                if (!/^[A-Za-z0-9_-]{24,128}$/.test(rawToken)) {
                    return Response.json(
                        { error: 'Invalid checkout session token.' },
                        { status: 400, headers: jsonHeaders },
                    );
                }
                if (!apiBaseUrl) {
                    return Response.json(
                        { error: 'Control API is not configured on this landing server.' },
                        { status: 501, headers: jsonHeaders },
                    );
                }
                try {
                    const upstream = await fetchImpl(
                        `${apiBaseUrl}/v1/billing/web/session/${encodeURIComponent(rawToken)}/complete`,
                        {
                            method: 'POST',
                            headers: { 'content-type': 'application/json' },
                            body: '{}',
                        },
                    );
                    const text = await upstream.text();
                    return new Response(text || '{}', {
                        status: upstream.status,
                        headers: jsonHeaders,
                    });
                } catch {
                    return Response.json(
                        { error: 'Control API is unavailable to verify checkout.' },
                        { status: 502, headers: jsonHeaders },
                    );
                }
            }

            const matchedLegalDoc = LEGAL_ROUTE_MAP[pathname];
            if (request.method === 'GET' && matchedLegalDoc) {
                const stream = await renderLegalStream({
                    docType: matchedLegalDoc,
                    operatorConfig,
                    serviceStatus: await loadServiceStatus(),
                    dev,
                    siteOrigin,
                });
                return new Response(stream, {
                    status: 200,
                    headers: {
                        'content-type': 'text/html; charset=utf-8',
                        'cache-control': dev ? 'no-store' : 'no-cache',
                    },
                });
            }

            const matchedPlatformId = OS_PAGE_ROUTE_MAP[pathname];
            if (request.method === 'GET' && matchedPlatformId) {
                const [catalog, serviceStatus] = await Promise.all([
                    loadReleaseCatalog(),
                    loadServiceStatus(),
                ]);
                const stream = await renderPlatformStream({
                    platformId: matchedPlatformId,
                    availableDownloads: availabilityFor(catalog),
                    releases: catalog.view,
                    serviceStatus,
                    realUsersKey,
                    dev,
                    siteOrigin,
                });
                return new Response(stream, {
                    status: 200,
                    headers: {
                        'content-type': 'text/html; charset=utf-8',
                        'cache-control': dev ? 'no-store' : 'no-cache',
                    },
                });
            }

            const matchedGuideSlug = GUIDE_PAGE_ROUTE_MAP[pathname];
            if (request.method === 'GET' && matchedGuideSlug) {
                const stream = await renderGuideStream({
                    slug: matchedGuideSlug,
                    serviceStatus: await loadServiceStatus(),
                    realUsersKey,
                    dev,
                    siteOrigin,
                });
                return new Response(stream, {
                    status: 200,
                    headers: {
                        'content-type': 'text/html; charset=utf-8',
                        'cache-control': dev ? 'no-store' : 'no-cache',
                    },
                });
            }

            const matchedLocationSlug = LOCATION_PAGE_ROUTE_MAP[pathname];
            if (request.method === 'GET' && matchedLocationSlug) {
                const stream = await renderLocationStream({
                    slug: matchedLocationSlug,
                    serviceStatus: await loadServiceStatus(),
                    realUsersKey,
                    dev,
                    siteOrigin,
                });
                return new Response(stream, {
                    status: 200,
                    headers: {
                        'content-type': 'text/html; charset=utf-8',
                        'cache-control': dev ? 'no-store' : 'no-cache',
                    },
                });
            }

            if (request.method === 'POST' && pathname === '/api/account-deletion') {
                let payload: Record<string, unknown> = {};
                try {
                    const parsed = await request.json();
                    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                        payload = parsed as Record<string, unknown>;
                    }
                } catch {
                    return Response.json(
                        { ok: false, error: 'Invalid JSON body.' },
                        { status: 400, headers: { 'cache-control': 'no-store' } },
                    );
                }
                const clientIp = extractClientIp(request.headers);
                return handleAccountDeletionPost(payload, clientIp);
            }

            if (
                (request.method === 'GET' || request.method === 'HEAD') &&
                pathname.startsWith('/download/')
            ) {
                const platformParts = pathname
                    .slice('/download/'.length)
                    .toLowerCase()
                    .split('/')
                    .filter((part) => part.length > 0);
                const platformParam = platformParts[0] ?? '';
                const packageParam = platformParts[1] ?? '';
                if (
                    platformParts.length === 0 ||
                    platformParts.length > 2 ||
                    !PLATFORM_IDS.has(platformParam as ClientPlatform['id'])
                ) {
                    const acceptsJson = (request.headers.get('accept') ?? '').includes(
                        'application/json',
                    );
                    if (acceptsJson) {
                        return Response.json(
                            { ok: false, error: 'Unknown platform' },
                            { status: 404, headers: { 'cache-control': 'no-store' } },
                        );
                    }
                    return new Response(renderNotFoundHtml(pathname), {
                        status: 404,
                        headers: {
                            'content-type': 'text/html; charset=utf-8',
                            'cache-control': 'no-store',
                        },
                    });
                }

                const platformId = platformParam as ClientPlatform['id'];
                const catalog = await loadReleaseCatalog();
                const packageTarget = packageParam
                    ? (catalog.targets[platformId]?.[packageParam] ?? null)
                    : null;
                if (packageParam && !packageTarget) {
                    const acceptsJson = (request.headers.get('accept') ?? '').includes(
                        'application/json',
                    );
                    if (acceptsJson) {
                        return Response.json(
                            { ok: false, error: 'Unknown package' },
                            { status: 404, headers: { 'cache-control': 'no-store' } },
                        );
                    }
                    return new Response(renderNotFoundHtml(pathname), {
                        status: 404,
                        headers: {
                            'content-type': 'text/html; charset=utf-8',
                            'cache-control': 'no-store',
                        },
                    });
                }
                const targetUrl = packageParam
                    ? packageTarget
                    : (downloadUrls[platformId] ?? catalog.primaryTarget[platformId] ?? null);
                if (!targetUrl) {
                    return Response.json(
                        {
                            ok: false,
                            status: 'pending',
                            platform: platformId,
                            message:
                                'Signed release package is pending publication for this platform.',
                        },
                        {
                            status: 503,
                            headers: { 'cache-control': 'no-store' },
                        },
                    );
                }

                if (request.method === 'GET') {
                    downloadCounts[platformId] += 1;
                }

                return new Response(null, {
                    status: 302,
                    headers: {
                        location: targetUrl,
                        'cache-control': 'no-store',
                        'referrer-policy': 'no-referrer',
                    },
                });
            }

            if (
                ((request.method === 'GET' || request.method === 'HEAD') &&
                    pathname === '/llms.txt') ||
                pathname === '/llms-full.txt'
            ) {
                const body =
                    pathname === '/llms-full.txt'
                        ? renderLlmsFullTxt(siteOrigin)
                        : renderLlmsTxt(siteOrigin);
                return new Response(request.method === 'HEAD' ? null : body, {
                    status: 200,
                    headers: {
                        'content-type': 'text/plain; charset=utf-8',
                        'cache-control': 'public, max-age=3600',
                    },
                });
            }

            if (
                (request.method === 'GET' || request.method === 'HEAD') &&
                pathname === '/robots.txt'
            ) {
                const body = renderRobotsTxt(siteOrigin);
                return new Response(request.method === 'HEAD' ? null : body, {
                    status: 200,
                    headers: {
                        'content-type': 'text/plain; charset=utf-8',
                        'cache-control': 'public, max-age=3600',
                    },
                });
            }

            if (
                (request.method === 'GET' || request.method === 'HEAD') &&
                pathname === '/sitemap.xml'
            ) {
                const body = renderSitemapXml({
                    origin: siteOrigin,
                    entries: buildSitemapEntries({
                        legalEffectiveDate: operatorConfig.effectiveDate,
                    }),
                });
                return new Response(request.method === 'HEAD' ? null : body, {
                    status: 200,
                    headers: {
                        'content-type': 'application/xml; charset=utf-8',
                        'cache-control': 'public, max-age=3600',
                    },
                });
            }

            if (request.method === 'GET' && pathname === '/api/billing/plans') {
                const pricing = await loadLandingPricing();
                return Response.json(pricing, {
                    headers: { 'cache-control': 'no-store' },
                });
            }

            if (request.method === 'GET' && pathname === '/healthz') {
                return Response.json(
                    {
                        ok: true,
                        service: 'shuriko-landing',
                        runtime: 'bun',
                        bunVersion: Bun.version,
                        ssr: 'react-19',
                    },
                    {
                        headers: { 'cache-control': 'no-store' },
                    },
                );
            }

            if (request.method === 'GET' && pathname === '/api/status') {
                const catalog = await loadReleaseCatalog();
                return Response.json(
                    {
                        protocol: INITIAL_LANDING_STATE.protocol,
                        freeAllowance: INITIAL_LANDING_STATE.freeAllowance,
                        nodes: EXIT_NODES.map((node) => ({
                            id: node.id,
                            country: node.country,
                            city: node.city,
                            freeTier: node.freeTier,
                            pingMs: node.pingMs,
                            load: node.load,
                        })),
                        platforms: CLIENT_PLATFORMS.map((platform) => platform.id),
                        availableDownloads: availabilityFor(catalog),
                        release: catalog.view.version
                            ? { version: catalog.view.version, channel: catalog.view.channel }
                            : null,
                    },
                    {
                        headers: { 'cache-control': 'no-store' },
                    },
                );
            }

            if (dev && request.method === 'GET' && pathname === '/__dev/reload') {
                let clientController: ReadableStreamDefaultController<Uint8Array> | null = null;
                const sseStream = new ReadableStream<Uint8Array>({
                    start(controller) {
                        clientController = controller;
                        reloadClients.add(controller);
                        controller.enqueue(encoder.encode(': connected\n\n'));
                    },
                    cancel() {
                        if (clientController) {
                            reloadClients.delete(clientController);
                        }
                    },
                });
                return new Response(sseStream, {
                    headers: {
                        'content-type': 'text/event-stream; charset=utf-8',
                        'cache-control': 'no-cache',
                        connection: 'keep-alive',
                    },
                });
            }

            if (request.method === 'GET' || request.method === 'HEAD') {
                const assetPath = resolvePublicFile(pathname);
                if (assetPath) {
                    const file = Bun.file(assetPath);
                    if (await file.exists()) {
                        const ext = extname(assetPath).toLowerCase();
                        const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
                        const isImmutable =
                            ext === '.ttf' ||
                            ext === '.woff2' ||
                            pathname.startsWith('/dist/chunk-');
                        return new Response(request.method === 'HEAD' ? null : file, {
                            status: 200,
                            headers: {
                                'content-type': contentType,
                                'cache-control': dev
                                    ? 'no-store'
                                    : isImmutable
                                      ? 'public, max-age=31536000, immutable'
                                      : 'public, max-age=3600',
                            },
                        });
                    }
                }
            }

            return new Response(renderNotFoundHtml(pathname), {
                status: 404,
                headers: {
                    'content-type': 'text/html; charset=utf-8',
                    'cache-control': 'no-store',
                },
            });
        },
    });

    const notifyReload = () => {
        const payload = encoder.encode('data: reload\n\n');
        for (const controller of reloadClients) {
            try {
                controller.enqueue(payload);
            } catch {
                reloadClients.delete(controller);
            }
        }
    };

    return {
        server,
        port: server.port ?? port,
        notifyReload,
        getDownloadCounts: () => ({ ...downloadCounts }),
        stop: async (closeActiveConnections = false) => {
            for (const controller of reloadClients) {
                try {
                    controller.close();
                } catch {
                    // Ignore already closed SSE streams.
                }
            }
            reloadClients.clear();
            await server.stop(closeActiveConnections);
        },
    };
}

if (import.meta.main) {
    const clientBundlePath = join(publicDir, 'dist', 'client.js');
    if (!(await Bun.file(clientBundlePath).exists())) {
        const { buildClientBundle } = await import('./scripts/build.ts');
        await buildClientBundle({ dev: false });
    }
    const handle = createLandingServer({
        port: Number(process.env.PORT || 4100),
        hostname: process.env.HOST || '0.0.0.0',
        dev: false,
    });
    console.log(`[Shuriko Landing] Bun SSR serving at http://127.0.0.1:${handle.port}`);
}
