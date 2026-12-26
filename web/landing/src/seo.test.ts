// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test';
import {
    AI_CRAWLERS,
    buildSitemapEntries,
    CRAWLER_DISALLOWED_PATHS,
    DEFAULT_SITE_URL,
    renderLlmsFullTxt,
    renderLlmsTxt,
    renderRobotsTxt,
    renderSitemapXml,
    resolveSiteOrigin,
    SEO_CONTENT_UPDATED,
    SITE_KEYWORDS,
    SITE_META,
} from './seo.ts';
import { LOCATION_PAGE_SPECS } from './data/locationPages.ts';
import { GUIDE_PAGE_SPECS, OS_PAGE_SPECS } from './data/seoPagesData.ts';

describe('@vpn/landing SEO helpers', () => {
    test('exposes canonical site metadata and keywords string', () => {
        expect(SITE_META.title).toContain('Shuriko');
        expect(SITE_META.title.length).toBeGreaterThanOrEqual(40);
        expect(SITE_META.title.length).toBeLessThanOrEqual(60);
        expect(SITE_META.description.length).toBeGreaterThanOrEqual(70);
        expect(SITE_META.description.length).toBeLessThanOrEqual(160);
        expect(SITE_KEYWORDS).toBe(SITE_META.keywords.join(', '));
        expect(AI_CRAWLERS).toContain('Googlebot');
        expect(AI_CRAWLERS).toContain('Bingbot');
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
        expect(robots).toContain(
            'User-agent: *\nContent-Signal: search=yes,ai-input=yes,ai-train=yes\nAllow: /',
        );
        expect(robots).toContain('https://shuriko.cc/llms-full.txt');
        for (const disallowed of CRAWLER_DISALLOWED_PATHS) {
            expect(robots).toContain(`Disallow: ${disallowed}`);
        }
        for (const bot of AI_CRAWLERS) {
            expect(robots).toContain(
                `User-agent: ${bot}\nContent-Signal: search=yes,ai-input=yes,ai-train=yes\nAllow: /`,
            );
        }
        expect(robots).toContain('Sitemap: https://shuriko.cc/sitemap.xml');
    });

    test('buildSitemapEntries and renderSitemapXml emit escaped canonical URLs', () => {
        const entries = buildSitemapEntries({
            legalEffectiveDate: '2026-11-28',
        });
        const locationPaths = [...LOCATION_PAGE_SPECS]
            .map((spec) => spec.path)
            .sort((a, b) => a.localeCompare(b));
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
            ...locationPaths,
            '/privacy',
            '/terms',
            '/data-safety',
            '/delete-account',
        ]);
        expect(locationPaths).toHaveLength(13);
        expect(entries[0]?.lastmod).toBe(SEO_CONTENT_UPDATED);
        expect(entries.find((e) => e.path === '/locations/stockholm')?.lastmod).toBe(
            SEO_CONTENT_UPDATED,
        );
        expect(entries.find((e) => e.path === '/privacy')?.lastmod).toBe('2026-11-28');

        const llms = renderLlmsTxt('https://shuriko.cc');
        expect(llms).toContain('# Shuriko VPN');
        expect(llms).toContain('https://shuriko.cc/vpn-for-android');
        expect(llms).toContain('https://shuriko.cc/protocols');
        expect(llms).toContain('https://shuriko.cc/blind-tokens');
        expect(llms).toContain('https://shuriko.cc/llms-full.txt');
        expect(llms).toContain('https://status.shuriko.cc');

        const full = renderLlmsFullTxt('https://shuriko.cc');
        expect(full).toContain('no finished independent audit');
        expect(full).toContain('https://shuriko.cc/locations/frankfurt');
        expect(full).toContain('https://status.shuriko.cc');
        expect(full.length).toBeLessThan(25_000);

        for (const spec of [...Object.values(OS_PAGE_SPECS), ...Object.values(GUIDE_PAGE_SPECS)]) {
            expect(spec.metaTitle.length).toBeGreaterThanOrEqual(35);
            expect(spec.metaTitle.length).toBeLessThanOrEqual(60);
            expect(spec.metaDescription.length).toBeGreaterThanOrEqual(70);
            expect(spec.metaDescription.length).toBeLessThanOrEqual(160);
            expect(spec.keywords.length).toBeGreaterThanOrEqual(4);
            const hay = `${spec.metaTitle} ${spec.headline}`.toLowerCase().replace(/-/g, ' ');
            for (const word of spec.keywords[0].toLowerCase().split(' ')) {
                if (word.length < 4) continue;
                expect(hay).toContain(word);
            }
        }
        for (const spec of LOCATION_PAGE_SPECS) {
            expect(spec.metaTitle.length).toBeLessThanOrEqual(60);
            expect(spec.metaDescription.length).toBeLessThanOrEqual(160);
            expect(spec.keywords[0]).toContain(spec.city.toLowerCase());
            expect(spec.headline).toContain(spec.city);
        }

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
