// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Site-wide SEO metadata plus crawler-facing resources (robots.txt, sitemap.xml)
 * for the Shuriko landing page `<head>`.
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
    return [
        { path: '/', changefreq: 'daily', priority: '1.0', lastmod: today },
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
