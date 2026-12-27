// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { renderToReadableStream } from 'react-dom/server';
import CheckoutApp, { type CheckoutInitialState } from './components/checkout/CheckoutApp.tsx';
import LegalApp from './components/legal/LegalApp.tsx';
import GuidePageApp, { type GuidePageInitialState } from './components/pages/GuidePageApp.tsx';
import {
    LocationPageApp,
    type LocationPageInitialState,
} from './components/pages/LocationPageApp.tsx';
import PlatformPageApp, {
    type PlatformPageInitialState,
} from './components/pages/PlatformPageApp.tsx';
import { ServiceStatusProvider } from './components/ServiceStatus.tsx';
import {
    CLIENT_PLATFORMS,
    type ClientPlatform,
    type LandingInitialState,
} from './data/landingData.ts';
import {
    GUIDE_PAGE_SPECS,
    OS_PAGE_SPECS,
    type SeoGuideSlug,
    type SeoPlatformId,
} from './data/seoPagesData.ts';
import LandingApp from './LandingApp.tsx';
import {
    LEGAL_DOCUMENTS,
    type LegalDocType,
    type LegalOperatorConfig,
} from './legal/legalConfig.ts';
import { locationPageBySlug } from './data/locationPages.ts';
import { realUsersTag } from './realUsers.ts';
import {
    buildGuideJsonLd,
    buildLandingJsonLd,
    buildLocationJsonLd,
    buildPlatformJsonLd,
    resolveSiteOrigin,
    SITE_KEYWORDS,
    SITE_META,
} from './seo.ts';
import type { ServiceStatusView } from './serviceStatus.ts';

const DEV_RELOAD_SCRIPT = `<script>
(() => {
    const connect = () => {
        const stream = new EventSource('/__dev/reload');
        stream.onmessage = (event) => {
            if (event.data === 'reload') location.reload();
        };
        stream.onerror = () => {
            stream.close();
            const wait = () => {
                fetch('/healthz', { cache: 'no-store' })
                    .then((response) => {
                        if (response.ok) location.reload();
                        else setTimeout(wait, 250);
                    })
                    .catch(() => setTimeout(wait, 250));
            };
            setTimeout(wait, 250);
        };
    };
    connect();
})();
</script>`;

const PRE_PAINT_THEME_SCRIPT = `<script>
(() => {
    try {
        const saved = localStorage.getItem('shuriko_landing_theme');
        if (saved === 'light' || saved === 'dark') {
            document.documentElement.dataset.theme = saved;
            return;
        }
        const prefersLight = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
        document.documentElement.dataset.theme = prefersLight ? 'light' : 'dark';
    } catch {}
})();
</script>`;

function serializeJsonScript(value: unknown): string {
    return JSON.stringify(value).replace(/</g, '\\u003c');
}

function hydrationScript(
    stateKey: string,
    state: unknown,
    serviceStatus: ServiceStatusView | undefined,
): string {
    const status = serviceStatus
        ? `window.__SHURIKO_SERVICE_STATUS__=${serializeJsonScript(serviceStatus)};`
        : '';
    return `<script>window.${stateKey}=${serializeJsonScript(state)};${status}</script>`;
}

function escapeHtmlAttr(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function wrapReactStream(
    reactStream: ReadableStream<Uint8Array>,
    headHtml: string,
    tailHtml: string,
): ReadableStream<Uint8Array> {
    const encoder = new TextEncoder();
    return new ReadableStream<Uint8Array>({
        async start(controller) {
            const reader = reactStream.getReader();
            try {
                controller.enqueue(encoder.encode(headHtml));
                while (true) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    if (value) controller.enqueue(value);
                }
                controller.enqueue(encoder.encode(tailHtml));
                controller.close();
            } catch (error) {
                controller.error(error);
            } finally {
                reader.releaseLock();
            }
        },
    });
}

export async function renderLandingStream(options: {
    initialState: LandingInitialState;
    serviceStatus?: ServiceStatusView;
    realUsersKey?: string | null;
    dev?: boolean;
    siteOrigin?: string;
}): Promise<ReadableStream<Uint8Array>> {
    const { initialState, serviceStatus, dev = false } = options;
    const siteOrigin = options.siteOrigin ?? resolveSiteOrigin();
    const reactStream = await renderToReadableStream(
        <ServiceStatusProvider status={serviceStatus}>
            <LandingApp initialState={initialState} />
        </ServiceStatusProvider>,
    );

    const canonicalUrl = `${siteOrigin}/`;
    const jsonLd = serializeJsonScript(buildLandingJsonLd(siteOrigin));

    const headHtml = `<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="google-site-verification" content="xGP-4hok6spRyH_gv472wpgJ4CpvBgNJYINNeeDAXZY" />
<title>${escapeHtmlAttr(SITE_META.title)}</title>
<meta name="description" content="${escapeHtmlAttr(SITE_META.description)}" />
<meta name="keywords" content="${escapeHtmlAttr(SITE_KEYWORDS)}" />
<meta name="robots" content="index, follow, max-image-preview:large" />
<link rel="alternate" type="text/plain" href="${escapeHtmlAttr(`${siteOrigin}/llms-full.txt`)}" title="AI site brief" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="Shuriko VPN" />
<meta property="og:title" content="${escapeHtmlAttr(SITE_META.title)}" />
<meta property="og:description" content="${escapeHtmlAttr(SITE_META.description)}" />
<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />
<meta name="twitter:card" content="summary" />
<meta name="twitter:title" content="${escapeHtmlAttr(SITE_META.title)}" />
<meta name="twitter:description" content="${escapeHtmlAttr(SITE_META.description)}" />
<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />
<link rel="icon" type="image/svg+xml" href="/icons/symbol-red.svg" />
<link rel="preload" href="/fonts/space_grotesk_bold.ttf" as="font" type="font/ttf" crossorigin />
<link rel="preload" href="/fonts/plus_jakarta_sans.ttf" as="font" type="font/ttf" crossorigin />
<link rel="stylesheet" href="/styles.css" />
<script type="application/ld+json">${jsonLd}</script>
${PRE_PAINT_THEME_SCRIPT}
${realUsersTag(options.realUsersKey)}
</head>
<body class="bg-canvas text-text-primary antialiased overflow-x-clip">
<div id="root">`;

    const tailHtml = `</div>
${hydrationScript('__SHURIKO_INITIAL_STATE__', initialState, serviceStatus)}
<script type="module" src="/dist/client.js"></script>
${dev ? DEV_RELOAD_SCRIPT : ''}
</body>
</html>`;

    return wrapReactStream(reactStream, headHtml, tailHtml);
}

export interface LegalPageInitialState {
    docType: LegalDocType;
    operatorConfig: LegalOperatorConfig;
}

export async function renderLegalStream(options: {
    docType: LegalDocType;
    operatorConfig: LegalOperatorConfig;
    serviceStatus?: ServiceStatusView;
    dev?: boolean;
    siteOrigin?: string;
}): Promise<ReadableStream<Uint8Array>> {
    const { docType, operatorConfig, serviceStatus, dev = false } = options;
    const siteOrigin = options.siteOrigin ?? resolveSiteOrigin();
    const meta = LEGAL_DOCUMENTS[docType] ?? LEGAL_DOCUMENTS.privacy;
    const reactStream = await renderToReadableStream(
        <ServiceStatusProvider status={serviceStatus}>
            <LegalApp docType={meta.docType} operatorConfig={operatorConfig} />
        </ServiceStatusProvider>,
    );

    const legalState: LegalPageInitialState = {
        docType: meta.docType,
        operatorConfig,
    };

    const headHtml = `<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtmlAttr(meta.metaTitle)}</title>
<meta name="description" content="${escapeHtmlAttr(meta.metaDescription)}" />
<link rel="canonical" href="${escapeHtmlAttr(`${siteOrigin}${meta.path}`)}" />
<link rel="icon" type="image/svg+xml" href="/icons/symbol-red.svg" />
<link rel="preload" href="/fonts/space_grotesk_bold.ttf" as="font" type="font/ttf" crossorigin />
<link rel="preload" href="/fonts/plus_jakarta_sans.ttf" as="font" type="font/ttf" crossorigin />
<link rel="stylesheet" href="/styles.css" />
${PRE_PAINT_THEME_SCRIPT}
</head>
<body class="bg-canvas text-text-primary antialiased overflow-x-clip">
<div id="root">`;

    const tailHtml = `</div>
${hydrationScript('__SHURIKO_LEGAL_STATE__', legalState, serviceStatus)}
<script type="module" src="/dist/client.js"></script>
${dev ? DEV_RELOAD_SCRIPT : ''}
</body>
</html>`;

    return wrapReactStream(reactStream, headHtml, tailHtml);
}

export async function renderPlatformStream(options: {
    platformId: SeoPlatformId;
    availableDownloads?: Partial<Record<ClientPlatform['id'], boolean>>;
    releases?: PlatformPageInitialState['releases'];
    serviceStatus?: ServiceStatusView;
    realUsersKey?: string | null;
    dev?: boolean;
    siteOrigin?: string;
}): Promise<ReadableStream<Uint8Array>> {
    const { platformId, availableDownloads, releases, serviceStatus, dev = false } = options;
    const siteOrigin = options.siteOrigin ?? resolveSiteOrigin();
    const spec = OS_PAGE_SPECS[platformId] ?? OS_PAGE_SPECS.android;
    const platform = CLIENT_PLATFORMS.find((p) => p.id === spec.id) ?? CLIENT_PLATFORMS[0];
    const reactStream = await renderToReadableStream(
        <ServiceStatusProvider status={serviceStatus}>
            <PlatformPageApp
                platformId={spec.id}
                availableDownloads={availableDownloads}
                releases={releases}
            />
        </ServiceStatusProvider>,
    );

    const platformState: PlatformPageInitialState = {
        platformId: spec.id,
        availableDownloads,
        releases,
    };
    const canonicalUrl = `${siteOrigin}${spec.path}`;
    const jsonLd = serializeJsonScript(buildPlatformJsonLd(siteOrigin, spec, platform));

    const headHtml = `<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtmlAttr(spec.metaTitle)}</title>
<meta name="description" content="${escapeHtmlAttr(spec.metaDescription)}" />
<meta name="keywords" content="${escapeHtmlAttr(spec.keywords.join(', '))}" />
<meta name="robots" content="index, follow, max-image-preview:large" />
<link rel="alternate" type="text/plain" href="${escapeHtmlAttr(`${siteOrigin}/llms-full.txt`)}" title="AI site brief" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="Shuriko VPN" />
<meta property="og:title" content="${escapeHtmlAttr(spec.metaTitle)}" />
<meta property="og:description" content="${escapeHtmlAttr(spec.metaDescription)}" />
<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />
<meta name="twitter:card" content="summary" />
<meta name="twitter:title" content="${escapeHtmlAttr(spec.metaTitle)}" />
<meta name="twitter:description" content="${escapeHtmlAttr(spec.metaDescription)}" />
<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />
<link rel="icon" type="image/svg+xml" href="/icons/symbol-red.svg" />
<link rel="preload" href="/fonts/space_grotesk_bold.ttf" as="font" type="font/ttf" crossorigin />
<link rel="preload" href="/fonts/plus_jakarta_sans.ttf" as="font" type="font/ttf" crossorigin />
<link rel="stylesheet" href="/styles.css" />
<script type="application/ld+json">${jsonLd}</script>
${PRE_PAINT_THEME_SCRIPT}
${realUsersTag(options.realUsersKey)}
</head>
<body class="bg-canvas text-text-primary antialiased overflow-x-clip">
<div id="root">`;

    const tailHtml = `</div>
${hydrationScript('__SHURIKO_PLATFORM_STATE__', platformState, serviceStatus)}
<script type="module" src="/dist/client.js"></script>
${dev ? DEV_RELOAD_SCRIPT : ''}
</body>
</html>`;

    return wrapReactStream(reactStream, headHtml, tailHtml);
}

export async function renderGuideStream(options: {
    slug: SeoGuideSlug;
    serviceStatus?: ServiceStatusView;
    realUsersKey?: string | null;
    dev?: boolean;
    siteOrigin?: string;
}): Promise<ReadableStream<Uint8Array>> {
    const { slug, serviceStatus, dev = false } = options;
    const siteOrigin = options.siteOrigin ?? resolveSiteOrigin();
    const spec = GUIDE_PAGE_SPECS[slug] ?? GUIDE_PAGE_SPECS.protocols;
    const reactStream = await renderToReadableStream(
        <ServiceStatusProvider status={serviceStatus}>
            <GuidePageApp slug={spec.slug} />
        </ServiceStatusProvider>,
    );

    const guideState: GuidePageInitialState = { slug: spec.slug };
    const canonicalUrl = `${siteOrigin}${spec.path}`;
    const jsonLd = serializeJsonScript(buildGuideJsonLd(siteOrigin, spec));

    const headHtml = `<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtmlAttr(spec.metaTitle)}</title>
<meta name="description" content="${escapeHtmlAttr(spec.metaDescription)}" />
<meta name="keywords" content="${escapeHtmlAttr(spec.keywords.join(', '))}" />
<meta name="robots" content="index, follow, max-image-preview:large" />
<link rel="alternate" type="text/plain" href="${escapeHtmlAttr(`${siteOrigin}/llms-full.txt`)}" title="AI site brief" />
<meta property="og:type" content="article" />
<meta property="og:site_name" content="Shuriko VPN" />
<meta property="og:title" content="${escapeHtmlAttr(spec.metaTitle)}" />
<meta property="og:description" content="${escapeHtmlAttr(spec.metaDescription)}" />
<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />
<meta name="twitter:card" content="summary" />
<meta name="twitter:title" content="${escapeHtmlAttr(spec.metaTitle)}" />
<meta name="twitter:description" content="${escapeHtmlAttr(spec.metaDescription)}" />
<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />
<link rel="icon" type="image/svg+xml" href="/icons/symbol-red.svg" />
<link rel="preload" href="/fonts/space_grotesk_bold.ttf" as="font" type="font/ttf" crossorigin />
<link rel="preload" href="/fonts/plus_jakarta_sans.ttf" as="font" type="font/ttf" crossorigin />
<link rel="stylesheet" href="/styles.css" />
<script type="application/ld+json">${jsonLd}</script>
${PRE_PAINT_THEME_SCRIPT}
${realUsersTag(options.realUsersKey)}
</head>
<body class="bg-canvas text-text-primary antialiased overflow-x-clip">
<div id="root">`;

    const tailHtml = `</div>
${hydrationScript('__SHURIKO_GUIDE_STATE__', guideState, serviceStatus)}
<script type="module" src="/dist/client.js"></script>
${dev ? DEV_RELOAD_SCRIPT : ''}
</body>
</html>`;

    return wrapReactStream(reactStream, headHtml, tailHtml);
}

export async function renderLocationStream(options: {
    slug: string;
    serviceStatus?: ServiceStatusView;
    realUsersKey?: string | null;
    dev?: boolean;
    siteOrigin?: string;
}): Promise<ReadableStream<Uint8Array>> {
    const { slug, serviceStatus, dev = false } = options;
    const spec = locationPageBySlug(slug);
    if (!spec) {
        throw new Error(`Unknown location page: ${slug}`);
    }
    const siteOrigin = options.siteOrigin ?? resolveSiteOrigin();
    const reactStream = await renderToReadableStream(
        <ServiceStatusProvider status={serviceStatus}>
            <LocationPageApp slug={spec.slug} />
        </ServiceStatusProvider>,
    );
    const locationState: LocationPageInitialState = { slug: spec.slug };
    const canonicalUrl = `${siteOrigin}${spec.path}`;
    const jsonLd = serializeJsonScript(buildLocationJsonLd(siteOrigin, spec));

    const headHtml = `<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtmlAttr(spec.metaTitle)}</title>
<meta name="description" content="${escapeHtmlAttr(spec.metaDescription)}" />
<meta name="keywords" content="${escapeHtmlAttr(spec.keywords.join(', '))}" />
<meta name="robots" content="index, follow, max-image-preview:large" />
<link rel="alternate" type="text/plain" href="${escapeHtmlAttr(`${siteOrigin}/llms-full.txt`)}" title="AI site brief" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="Shuriko VPN" />
<meta property="og:title" content="${escapeHtmlAttr(spec.metaTitle)}" />
<meta property="og:description" content="${escapeHtmlAttr(spec.metaDescription)}" />
<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />
<meta name="twitter:card" content="summary" />
<meta name="twitter:title" content="${escapeHtmlAttr(spec.metaTitle)}" />
<meta name="twitter:description" content="${escapeHtmlAttr(spec.metaDescription)}" />
<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />
<link rel="icon" type="image/svg+xml" href="/icons/symbol-red.svg" />
<link rel="preload" href="/fonts/space_grotesk_bold.ttf" as="font" type="font/ttf" crossorigin />
<link rel="preload" href="/fonts/plus_jakarta_sans.ttf" as="font" type="font/ttf" crossorigin />
<link rel="stylesheet" href="/styles.css" />
<script type="application/ld+json">${jsonLd}</script>
${PRE_PAINT_THEME_SCRIPT}
${realUsersTag(options.realUsersKey)}
</head>
<body class="bg-canvas text-text-primary antialiased overflow-x-clip">
<div id="root">`;

    const tailHtml = `</div>
${hydrationScript('__SHURIKO_LOCATION_STATE__', locationState, serviceStatus)}
<script type="module" src="/dist/client.js"></script>
${dev ? DEV_RELOAD_SCRIPT : ''}
</body>
</html>`;

    return wrapReactStream(reactStream, headHtml, tailHtml);
}

export async function renderCheckoutStream(options: {
    initialState: CheckoutInitialState;
    serviceStatus?: ServiceStatusView;
    dev?: boolean;
}): Promise<ReadableStream<Uint8Array>> {
    const { initialState, serviceStatus, dev = false } = options;
    const reactStream = await renderToReadableStream(
        <ServiceStatusProvider status={serviceStatus}>
            <CheckoutApp initialState={initialState} />
        </ServiceStatusProvider>,
    );

    const headHtml = `<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex, nofollow" />
<title>Shuriko Pro Checkout — Shuriko VPN</title>
<meta name="description" content="Upgrade to Shuriko Pro without a separate web login." />
<link rel="icon" type="image/svg+xml" href="/icons/symbol-red.svg" />
<link rel="preload" href="/fonts/space_grotesk_bold.ttf" as="font" type="font/ttf" crossorigin />
<link rel="preload" href="/fonts/plus_jakarta_sans.ttf" as="font" type="font/ttf" crossorigin />
<link rel="stylesheet" href="/styles.css" />
${PRE_PAINT_THEME_SCRIPT}
</head>
<body class="bg-canvas text-text-primary antialiased overflow-x-clip">
<div id="root">`;

    const tailHtml = `</div>
${hydrationScript('__SHURIKO_CHECKOUT_STATE__', initialState, serviceStatus)}
<script type="module" src="/dist/checkout.js"></script>
${dev ? DEV_RELOAD_SCRIPT : ''}
</body>
</html>`;

    return wrapReactStream(reactStream, headHtml, tailHtml);
}

export function renderNotFoundHtml(pathname: string): string {
    const safePath = pathname.replace(/[<>&"']/g, '');
    return `<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>404 — Shuriko VPN</title>
<link rel="icon" type="image/svg+xml" href="/icons/symbol-red.svg" />
<link rel="stylesheet" href="/styles.css" />
${PRE_PAINT_THEME_SCRIPT}
</head>
<body class="min-h-screen flex items-center justify-center bg-canvas text-text-primary font-sans" style="padding: var(--space-lg);">
<main class="max-w-xl w-full flex flex-col items-start" style="gap: var(--space-lg);">
<h1 class="display-2">Page not found</h1>
<p class="lead">There is no page at <span class="font-semibold text-text-primary break-all">${safePath}</span>.</p>
<a href="/" class="btn-md btn-primary rounded-inner font-semibold no-underline">Return Home</a>
</main>
</body>
</html>`;
}
