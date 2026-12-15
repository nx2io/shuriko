// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test';
import {
    AI_CRAWLERS,
    buildSitemapEntries,
    CRAWLER_DISALLOWED_PATHS,
    DEFAULT_SITE_URL,
    renderLlmsTxt,
    renderRobotsTxt,
    renderSitemapXml,
    resolveSiteOrigin,
    SITE_KEYWORDS,
    SITE_META,
} from './seo.ts';

describe('@vpn/landing SEO helpers', () => {
    test('exposes canonical site metadata and keywords string', () => {
        expect(SITE_META.title).toContain('Shuriko VPN');
        expect(SITE_KEYWORDS).toBe(SITE_META.keywords.join(', '));
        expect(AI_CRAWLERS).toContain('GPTBot');
        expect(AI_CRAWLERS).toContain('ClaudeBot');
        expect(CRAWLER_DISALLOWED_PATHS).toContain('/checkout');
        expect(CRAWLER_DISALLOWED_PATHS).toContain('/api/');
    });

    test('resolveSiteOrigin normalizes domains, schemes, paths, and invalid values', () => {
        expect(resolveSiteOrigin({})).toBe(DEFAULT_SITE_URL);
        expect(resolveSiteOrigin({ PUBLIC_SITE_URL: 'shuriko.cc' })).toBe('https://shuriko.cc');
        expect(resolveSiteOrigin({ PUBLIC_SITE_URL: 'https://shuriko.cc/path/' })).toBe(
            'https://shuriko.cc',
        );
        expect(resolveSiteOrigin({ PUBLIC_SITE_URL: 'http://127.0.0.1:4100/foo' })).toBe(
            'http://127.0.0.1:4100',
        );
        expect(resolveSiteOrigin({ PUBLIC_SITE_URL: 'http://[invalid' })).toBe(DEFAULT_SITE_URL);
    });

    test('renderRobotsTxt includes disallowed paths, AI crawlers, and sitemap URL', () => {
        const robots = renderRobotsTxt('https://shuriko.cc');
        expect(robots).toContain('User-agent: *\nAllow: /');
        for (const disallowed of CRAWLER_DISALLOWED_PATHS) {
            expect(robots).toContain(`Disallow: ${disallowed}`);
        }
        for (const bot of AI_CRAWLERS) {
            expect(robots).toContain(`User-agent: ${bot}\nAllow: /`);
        }
        expect(robots).toContain('Sitemap: https://shuriko.cc/sitemap.xml');
    });

    test('buildSitemapEntries and renderSitemapXml emit escaped canonical URLs', () => {
        const entries = buildSitemapEntries({
            legalEffectiveDate: '2026-11-28',
            now: new Date('2026-12-10T12:00:00Z'),
        });
        expect(entries.map((e) => e.path)).toEqual([
            '/',
            '/vpn-for-android',
            '/vpn-for-ios',
            '/vpn-for-macos',
            '/vpn-for-windows',
            '/vpn-for-linux',
            '/protocols',
            '/blind-tokens',
            '/locations',
            '/free-vpn',
            '/privacy',
            '/terms',
            '/data-safety',
            '/delete-account',
        ]);
        expect(entries[0]?.lastmod).toBe('2026-12-10');
        expect(entries.find((e) => e.path === '/privacy')?.lastmod).toBe('2026-11-28');

        const llms = renderLlmsTxt('https://shuriko.cc');
        expect(llms).toContain('# Shuriko VPN');
        expect(llms).toContain('https://shuriko.cc/vpn-for-android');
        expect(llms).toContain('https://shuriko.cc/protocols');
        expect(llms).toContain('https://shuriko.cc/blind-tokens');

        const xml = renderSitemapXml({
            origin: 'https://shuriko.cc?a=1&b="2"',
            entries: [
                { path: '/a<b', changefreq: 'daily', priority: '1.0', lastmod: '2026-12-10' },
            ],
        });
        expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
        expect(xml).toContain('<loc>https://shuriko.cc?a=1&amp;b=&quot;2&quot;/a&lt;b</loc>');
    });
});
