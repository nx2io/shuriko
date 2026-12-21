// SPDX-License-Identifier: AGPL-3.0-only
import { type ClientPlatform, FAQ_ITEMS } from './data/landingData.ts';
import {
    GUIDE_PAGE_SPECS,
    type GuidePageSpec,
    OS_PAGE_SPECS,
    type OsPageSpec,
} from './data/seoPagesData.ts';

/**
 * Site-wide SEO metadata plus crawler-facing resources (robots.txt, sitemap.xml, llms.txt)
 * and JSON-LD structured data for the Shuriko landing page `<head>`.
 */
export const SITE_META = {
    title: 'Shuriko VPN: free vpn, private vpn and secure vpn for everyday privacy',
    description:
        'Shuriko: vpn, free vpn, private vpn, secure vpn, wireguard vpn, no log vpn, free vpn no ads, open source vpn, vpn no email, vpn for public wi-fi, 2 GB/mo, ad-free.',
    keywords: [
        'vpn',
        'free vpn',
        'private vpn',
        'secure vpn',
        'wireguard vpn',
        'no log vpn',
        'free vpn no ads',
        'open source vpn',
        'vpn no email',
        'vpn for public wi-fi',
        'vpn android ios windows linux',
        'privacy vpn switzerland',
        'ram-only vpn',
        'vpn without signup',
        'kill switch vpn',
    ],
} as const;

export const SITE_KEYWORDS: string = SITE_META.keywords.join(', ');

/** Env key holding the public origin of the site (used for canonical URLs + sitemap). */
export const SITE_URL_ENV_KEY = 'PUBLIC_SITE_URL';

/** Fallback origin used when `PUBLIC_SITE_URL` is not configured. */
export const DEFAULT_SITE_URL = 'https://shuriko.cc';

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
    'YouBot',
    'Timpibot',
    'Omgilibot',
    'Webzio-Extended',
];

/** Paths that hold no indexable content and must stay out of search indexes. */
export const CRAWLER_DISALLOWED_PATHS: readonly string[] = [
    '/checkout',
    '/pay',
    '/api/',
    '/download/',
    '/__dev/',
];

export function renderRobotsTxt(origin: string): string {
    const general = [
        'User-agent: *',
        'Allow: /',
        ...CRAWLER_DISALLOWED_PATHS.map((path) => `Disallow: ${path}`),
    ];
    const aiBlocks = AI_CRAWLERS.map((agent) => `User-agent: ${agent}\nAllow: /`);
    return [
        '# Shuriko VPN — public marketing site and legal compliance portal.',
        '# Every public page is crawlable, including AI/LLM crawlers.',
        '',
        ...general,
        '',
        '# --- AI / LLM crawlers: explicitly allowed ---',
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
export function buildSitemapEntries(options: {
    legalEffectiveDate?: string;
    now?: Date;
}): SitemapEntry[] {
    const today = (options.now ?? new Date()).toISOString().slice(0, 10);
    const legalLastmod = options.legalEffectiveDate?.trim() || today;
    const osEntries: SitemapEntry[] = Object.values(OS_PAGE_SPECS).map((spec) => ({
        path: spec.path,
        changefreq: 'weekly',
        priority: '0.9',
        lastmod: today,
    }));
    const guideEntries: SitemapEntry[] = Object.values(GUIDE_PAGE_SPECS).map((spec) => ({
        path: spec.path,
        changefreq: 'weekly',
        priority: '0.8',
        lastmod: today,
    }));
    return [
        { path: '/', changefreq: 'daily', priority: '1.0', lastmod: today },
        ...osEntries,
        ...guideEntries,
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
        '> Small team. Independent. Built to be honest and affordable.',
        '',
        "We're a small, independent team. No big investors, no ads, and no selling your data. We keep our prices low because we're growing, and we're honest about where we are. We have 14 server locations today, and we're adding more. Try it for one dollar, and if it's not for you, cancel anytime.",
        '',
        '## Key Facts',
        '- Architecture: Multi-protocol VPN (WireGuard, Hysteria 2, VLESS/REALITY with automatic 3-second fallback) authorized with IETF RFC 9474 partially blind RSA signatures so the control plane cannot link account identity to exit-node tunnels.',
        '- Exit Servers: 14 RAM-only locations today (Frankfurt, Mumbai, Stockholm, London, Virginia, Hong Kong, Tokyo, Amsterdam, Singapore, Seoul, Sydney, São Paulo, Montreal, Zurich), zero user databases, zero disk logs, local no-log Unbound DNS.',
        '- Leak Defense: Zero-gap atomic tunnel replacement and blackhole Kill Switch across Android, iOS, macOS, Windows, and Linux.',
        '- Free Tier: 2 GB/month forever free, zero advertising SDKs, Guest Mode with no email required, 14 core locations.',
        '- Paid Tier (Shuriko Pro): Unlimited data across all 14 locations, up to 5 devices, $1 intro welcome offer where available, 30-day money-back guarantee, cancel anytime.',
        '- Diagnostics: Optional Android crash/analytics diagnostics are disabled by default (opt-in only).',
        '- Open Source: Licensed under GNU AGPL-3.0-only. Independent third-party security audit is planned as the network grows.',
        '',
        '## Download by Operating System',
        ...osLines,
        '',
        '## Architecture & Guides',
        ...guideLines,
        '',
        '## Legal & Compliance',
        `- [Privacy Policy](${origin}/privacy): Zero activity logs, RFC 9474 blind tokens, Android VpnService disclosure, opt-in diagnostics.`,
        `- [Terms of Use](${origin}/terms): Service terms, Acceptable Use Policy, Free & Pro subscription terms.`,
        `- [Google Play Data Safety](${origin}/data-safety): Data Safety mapping and Android manifest permissions audit.`,
        `- [Account & Data Deletion](${origin}/delete-account): Instant in-app deletion guide and web deletion portal.`,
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
                    'Small, independent VPN team with no big investors, no ads, and no data selling. Multi-protocol RAM-only VPN with WireGuard, Hysteria 2, VLESS/REALITY, and unlinkable blind-token privacy.',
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
                offers: {
                    '@type': 'Offer',
                    price: '0',
                    priceCurrency: 'USD',
                    description:
                        '2 GB/month ad-free Free tier in Guest Mode, no credit card required.',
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
                license: 'https://www.gnu.org/licenses/agpl-3.0.en.html',
                offers: {
                    '@type': 'Offer',
                    price: '0',
                    priceCurrency: 'USD',
                    description: '2 GB/month ad-free Free plan; optional Pro upgrade available.',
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
