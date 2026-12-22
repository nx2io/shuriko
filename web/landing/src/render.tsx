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
import {
    buildGuideJsonLd,
    buildLandingJsonLd,
    buildLocationJsonLd,
    buildPlatformJsonLd,
    resolveSiteOrigin,
    SITE_KEYWORDS,
    SITE_META,
} from './seo.ts';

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
    dev?: boolean;
    siteOrigin?: string;
}): Promise<ReadableStream<Uint8Array>> {
    const { initialState, dev = false } = options;
    const siteOrigin = options.siteOrigin ?? resolveSiteOrigin();
    const reactStream = await renderToReadableStream(<LandingApp initialState={initialState} />);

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
</head>
<body class="bg-canvas text-text-primary antialiased overflow-x-clip">
<div id="root">`;

    const tailHtml = `</div>
<script>window.__SHURIKO_INITIAL_STATE__=${serializeJsonScript(initialState)};</script>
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
    dev?: boolean;
    siteOrigin?: string;
}): Promise<ReadableStream<Uint8Array>> {
    const { docType, operatorConfig, dev = false } = options;
    const siteOrigin = options.siteOrigin ?? resolveSiteOrigin();
    const meta = LEGAL_DOCUMENTS[docType] ?? LEGAL_DOCUMENTS.privacy;
    const reactStream = await renderToReadableStream(
        <LegalApp docType={meta.docType} operatorConfig={operatorConfig} />,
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
<script>window.__SHURIKO_LEGAL_STATE__=${serializeJsonScript(legalState)};</script>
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
    dev?: boolean;
    siteOrigin?: string;
}): Promise<ReadableStream<Uint8Array>> {
    const { platformId, availableDownloads, releases, dev = false } = options;
    const siteOrigin = options.siteOrigin ?? resolveSiteOrigin();
    const spec = OS_PAGE_SPECS[platformId] ?? OS_PAGE_SPECS.android;
    const platform = CLIENT_PLATFORMS.find((p) => p.id === spec.id) ?? CLIENT_PLATFORMS[0];
    const reactStream = await renderToReadableStream(
        <PlatformPageApp
            platformId={spec.id}
            availableDownloads={availableDownloads}
            releases={releases}
        />,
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
</head>
<body class="bg-canvas text-text-primary antialiased overflow-x-clip">
<div id="root">`;

    const tailHtml = `</div>
<script>window.__SHURIKO_PLATFORM_STATE__=${serializeJsonScript(platformState)};</script>
<script type="module" src="/dist/client.js"></script>
${dev ? DEV_RELOAD_SCRIPT : ''}
</body>
</html>`;

    return wrapReactStream(reactStream, headHtml, tailHtml);
}

export async function renderGuideStream(options: {
    slug: SeoGuideSlug;
    dev?: boolean;
    siteOrigin?: string;
}): Promise<ReadableStream<Uint8Array>> {
    const { slug, dev = false } = options;
    const siteOrigin = options.siteOrigin ?? resolveSiteOrigin();
    const spec = GUIDE_PAGE_SPECS[slug] ?? GUIDE_PAGE_SPECS.protocols;
    const reactStream = await renderToReadableStream(<GuidePageApp slug={spec.slug} />);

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
</head>
<body class="bg-canvas text-text-primary antialiased overflow-x-clip">
<div id="root">`;

    const tailHtml = `</div>
<script>window.__SHURIKO_GUIDE_STATE__=${serializeJsonScript(guideState)};</script>
<script type="module" src="/dist/client.js"></script>
${dev ? DEV_RELOAD_SCRIPT : ''}
</body>
</html>`;

    return wrapReactStream(reactStream, headHtml, tailHtml);
}

export async function renderLocationStream(options: {
    slug: string;
    dev?: boolean;
    siteOrigin?: string;
}): Promise<ReadableStream<Uint8Array>> {
    const { slug, dev = false } = options;
    const spec = locationPageBySlug(slug);
    if (!spec) {
        throw new Error(`Unknown location page: ${slug}`);
    }
    const siteOrigin = options.siteOrigin ?? resolveSiteOrigin();
    const reactStream = await renderToReadableStream(<LocationPageApp slug={spec.slug} />);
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
</head>
<body class="bg-canvas text-text-primary antialiased overflow-x-clip">
<div id="root">`;

    const tailHtml = `</div>
<script>window.__SHURIKO_LOCATION_STATE__=${serializeJsonScript(locationState)};</script>
<script type="module" src="/dist/client.js"></script>
${dev ? DEV_RELOAD_SCRIPT : ''}
</body>
</html>`;

    return wrapReactStream(reactStream, headHtml, tailHtml);
}

export async function renderCheckoutStream(options: {
    initialState: CheckoutInitialState;
    dev?: boolean;
}): Promise<ReadableStream<Uint8Array>> {
    const { initialState, dev = false } = options;
    const reactStream = await renderToReadableStream(<CheckoutApp initialState={initialState} />);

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
<script>window.__SHURIKO_CHECKOUT_STATE__=${serializeJsonScript(initialState)};</script>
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
<main class="max-w-md w-full bg-surface border border-border rounded-section text-center flex flex-col" style="padding: var(--space-xl); gap: var(--space-md);">
<div class="font-display text-xs font-bold tracking-[0.12em] uppercase text-crimson-text">404 · NOT FOUND</div>
<h1 class="font-display text-2xl font-bold m-0">Page not found</h1>
<p class="text-sm text-text-secondary m-0">No Shuriko VPN page matches <code class="font-mono">${safePath}</code>.</p>
<a href="/" class="btn-md w-full rounded-inner bg-crimson hover:bg-crimson-bright text-[#fcfbf7] text-sm font-semibold no-underline">Return Home</a>
</main>
</body>
</html>`;
}
