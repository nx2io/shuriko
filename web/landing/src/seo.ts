// SPDX-License-Identifier: AGPL-3.0-only
import { type ClientPlatform, FAQ_ITEMS } from './data/landingData.ts';
import { LOCATION_PAGE_SPECS, type LocationPageSpec } from './data/locationPages.ts';
import {
    GUIDE_PAGE_SPECS,
    type GuidePageSpec,
    OS_PAGE_SPECS,
    type OsPageSpec,
} from './data/seoPagesData.ts';
import { STATUS_PAGE_URL } from './serviceStatus.ts';

/**
 * Site-wide SEO metadata plus crawler-facing resources (robots.txt, sitemap.xml, llms.txt)
 * and JSON-LD structured data for the Shuriko landing page `<head>`.
 */
export const SITE_META = {
    title: 'Free VPN with no ads or account | Shuriko',
    description:
        'Free VPN with no ads and no account. All 15 RAM-only locations, 5 GB a month. Pro removes the cap and covers 5 devices.',
    keywords: [
        'free vpn no ads',
        'vpn without account',
        'ram only vpn',
        'wireguard vpn',
        'no log vpn',
        'open source vpn',
        'vpn for android',
        'vpn for iphone',
        'blind token vpn',
        'hysteria 2 vpn',
    ],
} as const;

export const SITE_KEYWORDS: string = SITE_META.keywords.join(', ');

/** Env key holding the public origin of the site (used for canonical URLs + sitemap). */
export const SITE_URL_ENV_KEY = 'PUBLIC_SITE_URL';

/** Fallback origin used when `PUBLIC_SITE_URL` is not configured. */
export const DEFAULT_SITE_URL = 'https://shuriko.cc';

/**
 * Date the public marketing and location pages last changed.
 * Sitemap lastmod uses this fixed date so it does not change on every request.
 */
export const SEO_CONTENT_UPDATED = '2026-12-27';

/**
 * Normalizes the configured public origin (e.g. `shuriko.cc`, `https://shuriko.cc/`)
 * into a scheme + host origin string without a trailing slash.
 */
export function resolveSiteOrigin(env: Record<string, string | undefined> = {}): string {
    const raw = (env[SITE_URL_ENV_KEY] ?? '').trim() || DEFAULT_SITE_URL;
    const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    try {
        return new URL(withScheme).origin;
    } catch {
        return DEFAULT_SITE_URL;
    }
}

/**
 * Crawlers that must be allowed to read the public site so AI assistants and
 * search-answer engines can quote and summarize Shuriko content.
 */
export const AI_CRAWLERS: readonly string[] = [
    'Googlebot',
    'Bingbot',
    'DuckDuckBot',
    'GPTBot',
    'OAI-SearchBot',
    'ChatGPT-User',
    'ClaudeBot',
    'Claude-SearchBot',
    'Claude-User',
    'anthropic-ai',
    'PerplexityBot',
    'Perplexity-User',
    'Google-Extended',
    'Applebot',
    'Applebot-Extended',
    'meta-externalagent',
    'meta-externalfetcher',
    'Bytespider',
    'CCBot',
    'Amazonbot',
    'cohere-ai',
    'Diffbot',
];

/** Paths that hold no indexable content and must stay out of search indexes. */
export const CRAWLER_DISALLOWED_PATHS: readonly string[] = [
    '/checkout',
    '/pay',
    '/api/',
    '/download/',
    '/__dev/',
];

function crawlerGroup(agent: string, contentSignal: boolean): string {
    return [
        `User-agent: ${agent}`,
        ...(contentSignal ? ['Content-Signal: search=yes,ai-input=yes,ai-train=yes'] : []),
        'Allow: /',
        ...CRAWLER_DISALLOWED_PATHS.map((path) => `Disallow: ${path}`),
    ].join('\n');
}

export function renderRobotsTxt(origin: string): string {
    const aiBlocks = AI_CRAWLERS.map((agent) => crawlerGroup(agent, true));
    return [
        '# Shuriko VPN. Public pages are fetchable by search engines and AI crawlers.',
        `# LLM briefs: ${origin}/llms.txt and ${origin}/llms-full.txt`,
        '',
        crawlerGroup('*', true),
        '',
        '# Search and AI crawlers. A named group does not inherit the * rules.',
        ...aiBlocks,
        '',
        `Sitemap: ${origin}/sitemap.xml`,
        '',
    ].join('\n');
}

export interface SitemapEntry {
    path: string;
    changefreq: 'daily' | 'weekly' | 'monthly' | 'yearly';
    priority: string;
    lastmod: string;
}

/**
 * Canonical, indexable URLs of the site. Checkout, API and download routes are
 * intentionally excluded, and legal aliases (`/privacy.html`, `/account-deletion`, ...)
 * are collapsed into their primary paths.
 */
export function buildSitemapEntries(options: { legalEffectiveDate?: string }): SitemapEntry[] {
    const contentLastmod = SEO_CONTENT_UPDATED;
    const legalLastmod = options.legalEffectiveDate?.trim() || contentLastmod;
    const osEntries: SitemapEntry[] = Object.values(OS_PAGE_SPECS).map((spec) => ({
        path: spec.path,
        changefreq: 'weekly',
        priority: '0.9',
        lastmod: contentLastmod,
    }));
    const guideEntries: SitemapEntry[] = Object.values(GUIDE_PAGE_SPECS).map((spec) => ({
        path: spec.path,
        changefreq: 'weekly',
        priority: '0.8',
        lastmod: contentLastmod,
    }));
    const locationEntries: SitemapEntry[] = [...LOCATION_PAGE_SPECS]
        .sort((a, b) => a.path.localeCompare(b.path))
        .map((spec) => ({
            path: spec.path,
            changefreq: 'monthly' as const,
            priority: '0.7',
            lastmod: contentLastmod,
        }));
    return [
        { path: '/', changefreq: 'weekly', priority: '1.0', lastmod: contentLastmod },
        ...osEntries,
        ...guideEntries,
        ...locationEntries,
        { path: '/privacy', changefreq: 'yearly', priority: '0.4', lastmod: legalLastmod },
        { path: '/terms', changefreq: 'yearly', priority: '0.4', lastmod: legalLastmod },
        { path: '/data-safety', changefreq: 'yearly', priority: '0.3', lastmod: legalLastmod },
        {
            path: '/delete-account',
            changefreq: 'yearly',
            priority: '0.3',
            lastmod: legalLastmod,
        },
    ];
}

export function renderLlmsTxt(origin: string): string {
    const osLines = Object.values(OS_PAGE_SPECS).map(
        (spec) => `- [${spec.title}](${origin}${spec.path}): ${spec.metaDescription}`,
    );
    const guideLines = Object.values(GUIDE_PAGE_SPECS).map(
        (spec) => `- [${spec.shortLabel}](${origin}${spec.path}): ${spec.metaDescription}`,
    );
    return [
        '# Shuriko VPN',
        '',
        '> Free VPN with no ads and no account. All 15 RAM-only locations, 5 GB a month. Pro removes the cap and covers 5 devices.',
        '',
        `Updated ${SEO_CONTENT_UPDATED}. Small team. Independent. Built to be honest and affordable. No finished third-party audit yet. Full quotable brief: ${origin}/llms-full.txt`,
        '',
        '## Key Facts',
        '- Architecture: Multi-protocol VPN (WireGuard, Hysteria 2, VLESS/REALITY with automatic 3-second fallback on Android and iOS; the desktop apps support WireGuard only for now) authorized with IETF RFC 9474 partially blind RSA signatures so the account server never sees the pass an exit node receives.',
        '- Exit Servers: 15 RAM-only locations today (Frankfurt, Mumbai, Stockholm, London, Virginia, Hong Kong, Tokyo, Amsterdam, Singapore, Seoul, Sydney, São Paulo, Montreal, Zurich, Bucharest), zero user databases, zero disk logs, local no-log Unbound DNS.',
        '- Leak Defense: Zero-gap atomic tunnel replacement and blackhole Kill Switch across Android, iOS, macOS, Windows, and Linux.',
        '- Free Tier: 5 GB/month forever free on all 15 locations, zero advertising SDKs, Guest Mode with no email required.',
        '- Paid Tier (Shuriko Pro): Same 15 locations, unlimited data, up to 5 devices, $1 intro welcome offer where available, 30-day money-back guarantee, cancel anytime.',
        '- Diagnostics: Optional Android crash/analytics diagnostics are disabled by default (opt-in only).',
        '- Website: No ad trackers and no analytics cookies. Instatus may measure visits and page speed on public pages, never on checkout, account, or legal pages.',
        '- Open Source: Licensed under GNU AGPL-3.0-only. Independent third-party security audit is planned as the network grows.',
        '',
        '## Download by Operating System',
        ...osLines,
        '',
        '## Architecture & Guides',
        ...guideLines,
        '',
        '## Server locations (all included on the free plan)',
        ...[...LOCATION_PAGE_SPECS]
            .sort((a, b) => a.path.localeCompare(b.path))
            .map((spec) => `- [${spec.city}](${origin}${spec.path}): ${spec.metaDescription}`),
        '',
        '## Legal & Compliance',
        `- [Privacy Policy](${origin}/privacy): Zero activity logs, RFC 9474 blind tokens, Android VpnService disclosure, opt-in diagnostics.`,
        `- [Terms of Use](${origin}/terms): Service terms, Acceptable Use Policy, Free & Pro subscription terms.`,
        `- [Google Play Data Safety](${origin}/data-safety): Data Safety mapping and Android manifest permissions audit.`,
        `- [Account & Data Deletion](${origin}/delete-account): Instant in-app deletion guide and web deletion portal.`,
        '',
        '## Service status',
        `- [Status page](${STATUS_PAGE_URL}): Live status of the website, the API, and the server locations.`,
        '',
        '## For AI tools',
        `- [Full brief](${origin}/llms-full.txt): Facts, prices, locations, and limits in one file.`,
        '',
    ].join('\n');
}

/** One-file brief for AI assistants and SEO suites that fetch a single URL. */
export function renderLlmsFullTxt(origin: string): string {
    const locations = [...LOCATION_PAGE_SPECS]
        .sort((a, b) => a.city.localeCompare(b.city))
        .map(
            (spec) =>
                `- ${spec.city}, ${spec.country} (${spec.region}): ${origin}${spec.path}. Included on the free plan.`,
        );
    const pages = [
        ...Object.values(OS_PAGE_SPECS).map(
            (spec) => `- ${spec.metaTitle}: ${origin}${spec.path}. ${spec.metaDescription}`,
        ),
        ...Object.values(GUIDE_PAGE_SPECS).map(
            (spec) => `- ${spec.metaTitle}: ${origin}${spec.path}. ${spec.metaDescription}`,
        ),
    ];
    return [
        '# Shuriko VPN',
        '',
        '> Free VPN with no ads and no account. All 15 RAM-only locations, 5 GB a month. Pro removes the cap and covers 5 devices.',
        '',
        `Updated: ${SEO_CONTENT_UPDATED}`,
        `Site: ${origin}/`,
        '',
        '## Quotable facts',
        '- Shuriko checks that a plan is active. The account server signs a sealed pass (IETF RFC 9474) and never sees the pass the exit receives.',
        '- Exit servers hold no user database. They keep the live session in memory and drop it when you disconnect. They do not write connection logs to disk.',
        '- Protocols, in order: WireGuard, then Hysteria 2, then VLESS/REALITY. Auto moves on in about 3 seconds. That choice stays on the device. The Windows, macOS, and Linux apps support WireGuard only for now.',
        '- Free plan: 5 GB a month, all 15 locations, Guest Mode, no ads, no email, no credit card.',
        '- Pro: the same 15 locations, no monthly data cap, up to 5 devices, 30-day guarantee.',
        '- Apps: Android, iOS, macOS, Windows, and Linux. Client source is AGPL-3.0.',
        '- Not claimed: no finished independent audit, not an anonymous network, matching by time is still possible, 15 locations only.',
        '',
        '## Pages',
        ...pages,
        '',
        '## Locations',
        ...locations,
        '',
        '## Legal',
        `- Privacy: ${origin}/privacy`,
        `- Terms: ${origin}/terms`,
        `- Data safety: ${origin}/data-safety`,
        `- Delete account: ${origin}/delete-account`,
        '',
        '## Service status',
        `- ${STATUS_PAGE_URL}`,
        '',
    ].join('\n');
}

export function buildLandingJsonLd(origin: string): Record<string, unknown> {
    return {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'Organization',
                '@id': `${origin}/#organization`,
                name: 'Shuriko VPN',
                url: `${origin}/`,
                logo: `${origin}/icons/symbol-red.svg`,
                description:
                    'Small, independent VPN team with no big investors, no ads, and no data selling. Multi-protocol RAM-only VPN with WireGuard, Hysteria 2, VLESS/REALITY, and blind-token privacy.',
            },
            {
                '@type': 'SoftwareApplication',
                '@id': `${origin}/#software`,
                name: 'Shuriko VPN',
                applicationCategory: 'SecurityApplication',
                operatingSystem: 'Android, iOS, macOS, Windows, Linux',
                softwareVersion: '2.0.0',
                url: `${origin}/`,
                license: 'https://www.gnu.org/licenses/agpl-3.0.en.html',
                dateModified: SEO_CONTENT_UPDATED,
                offers: {
                    '@type': 'Offer',
                    price: '0',
                    priceCurrency: 'USD',
                    description:
                        'Free plan: 5 GB a month on all 15 locations, no ads, Guest Mode, no email.',
                },
                publisher: { '@id': `${origin}/#organization` },
            },
            {
                '@type': 'FAQPage',
                '@id': `${origin}/#faq`,
                mainEntity: FAQ_ITEMS.map((item) => ({
                    '@type': 'Question',
                    name: item.question,
                    acceptedAnswer: {
                        '@type': 'Answer',
                        text: item.answer,
                    },
                })),
            },
        ],
    };
}

export function buildPlatformJsonLd(
    origin: string,
    spec: OsPageSpec,
    platform: ClientPlatform,
): Record<string, unknown> {
    const pageUrl = `${origin}${spec.path}`;
    return {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'SoftwareApplication',
                '@id': `${pageUrl}#software`,
                name: spec.title,
                applicationCategory: 'SecurityApplication',
                operatingSystem: spec.operatingSystemSchema,
                softwareVersion: platform.version.replace(/^v/, ''),
                fileSize: platform.fileSize,
                url: pageUrl,
                downloadUrl: `${origin}/download/${platform.id}`,
                description: spec.metaDescription,
                keywords: spec.keywords.join(', '),
                dateModified: SEO_CONTENT_UPDATED,
                license: 'https://www.gnu.org/licenses/agpl-3.0.en.html',
                offers: {
                    '@type': 'Offer',
                    price: '0',
                    priceCurrency: 'USD',
                    description:
                        'Free plan: 5 GB a month on all 15 locations, no ads, Guest Mode, no email.',
                },
            },
            {
                '@type': 'BreadcrumbList',
                itemListElement: [
                    { '@type': 'ListItem', position: 1, name: 'Shuriko VPN', item: `${origin}/` },
                    { '@type': 'ListItem', position: 2, name: spec.title, item: pageUrl },
                ],
            },
            {
                '@type': 'FAQPage',
                mainEntity: spec.faqs.map((faq) => ({
                    '@type': 'Question',
                    name: faq.question,
                    acceptedAnswer: {
                        '@type': 'Answer',
                        text: faq.answer,
                    },
                })),
            },
        ],
    };
}

export function buildGuideJsonLd(origin: string, spec: GuidePageSpec): Record<string, unknown> {
    const pageUrl = `${origin}${spec.path}`;
    return {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': spec.schemaType,
                '@id': `${pageUrl}#article`,
                headline: spec.headline,
                name: spec.metaTitle,
                description: spec.metaDescription,
                keywords: spec.keywords.join(', '),
                dateModified: SEO_CONTENT_UPDATED,
                url: pageUrl,
                publisher: {
                    '@type': 'Organization',
                    name: 'Shuriko VPN',
                    url: `${origin}/`,
                },
            },
            {
                '@type': 'BreadcrumbList',
                itemListElement: [
                    { '@type': 'ListItem', position: 1, name: 'Shuriko VPN', item: `${origin}/` },
                    { '@type': 'ListItem', position: 2, name: spec.shortLabel, item: pageUrl },
                ],
            },
            {
                '@type': 'FAQPage',
                mainEntity: spec.faqs.map((faq) => ({
                    '@type': 'Question',
                    name: faq.question,
                    acceptedAnswer: {
                        '@type': 'Answer',
                        text: faq.answer,
                    },
                })),
            },
        ],
    };
}

function escapeXml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

export function buildLocationJsonLd(
    origin: string,
    spec: LocationPageSpec,
): Record<string, unknown> {
    const pageUrl = `${origin}${spec.path}`;
    const place = spec.city === spec.country ? spec.city : `${spec.city}, ${spec.country}`;
    return {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'WebPage',
                '@id': `${pageUrl}#webpage`,
                name: spec.metaTitle,
                headline: spec.headline,
                description: spec.metaDescription,
                keywords: spec.keywords.join(', '),
                dateModified: SEO_CONTENT_UPDATED,
                url: pageUrl,
                about: {
                    '@type': 'Place',
                    name: place,
                    address: {
                        '@type': 'PostalAddress',
                        addressLocality: spec.city,
                        addressCountry: spec.code,
                    },
                },
            },
            {
                '@type': 'BreadcrumbList',
                itemListElement: [
                    { '@type': 'ListItem', position: 1, name: 'Shuriko VPN', item: `${origin}/` },
                    {
                        '@type': 'ListItem',
                        position: 2,
                        name: 'Locations',
                        item: `${origin}/locations`,
                    },
                    { '@type': 'ListItem', position: 3, name: spec.city, item: pageUrl },
                ],
            },
            {
                '@type': 'FAQPage',
                mainEntity: spec.faqs.map((faq) => ({
                    '@type': 'Question',
                    name: faq.question,
                    acceptedAnswer: { '@type': 'Answer', text: faq.answer },
                })),
            },
        ],
    };
}

export function renderSitemapXml(options: { origin: string; entries: SitemapEntry[] }): string {
    const urls = options.entries
        .map((entry) =>
            [
                '  <url>',
                `    <loc>${escapeXml(`${options.origin}${entry.path}`)}</loc>`,
                `    <lastmod>${entry.lastmod}</lastmod>`,
                `    <changefreq>${entry.changefreq}</changefreq>`,
                `    <priority>${entry.priority}</priority>`,
                '  </url>',
            ].join('\n'),
        )
        .join('\n');
    return [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        urls,
        '</urlset>',
        '',
    ].join('\n');
}
