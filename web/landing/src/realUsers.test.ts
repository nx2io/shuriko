// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test';
import { withTestLandingServer } from '../test/helpers.ts';
import { realUsersTag, resolveRealUsersKey } from './realUsers.ts';

const KEY = `ib_${'aB3_'.repeat(6)}`;
const SCRIPT = 'api.instatus.com/rum.js';

describe('Instatus Real users', () => {
    test('is off without a valid browser key', () => {
        expect(resolveRealUsersKey({})).toBeNull();
        expect(resolveRealUsersKey({ INSTATUS_BROWSER_KEY: ' ' })).toBeNull();
        expect(resolveRealUsersKey({ INSTATUS_BROWSER_KEY: `${KEY}"><script>` })).toBeNull();
        expect(resolveRealUsersKey({ INSTATUS_BROWSER_KEY: ` ${KEY}\n` })).toBe(KEY);
        expect(realUsersTag(null)).toBe('');
    });

    test('loads on public pages only, without error or request capture', async () => {
        await withTestLandingServer({ env: { INSTATUS_BROWSER_KEY: KEY } }, async ({ baseUrl }) => {
            const page = async (path: string) => (await fetch(`${baseUrl}${path}`)).text();
            for (const path of ['/', '/vpn-for-macos', '/free-vpn', '/locations/bucharest']) {
                const html = await page(path);
                expect(html.split(SCRIPT)).toHaveLength(2);
                expect(html).toContain(`data-key="${KEY}"`);
                expect(html).toContain('data-errors="off" data-requests="off"');
            }
            for (const path of [
                '/checkout?session=tok_abcdefghijklmnopqrstuvwxyz_123456',
                '/pay',
                '/delete-account',
                '/privacy',
                '/terms',
                '/data-safety',
                '/no-such-page',
            ]) {
                expect(await page(path)).not.toContain(SCRIPT);
            }
        });
    });

    test('is not on any page when the key is missing', async () => {
        await withTestLandingServer({ env: {} }, async ({ baseUrl }) => {
            expect(await (await fetch(`${baseUrl}/`)).text()).not.toContain(SCRIPT);
        });
    });

    test('pages claim no ad trackers, and the policy explains the measurement', async () => {
        await withTestLandingServer({ env: {} }, async ({ baseUrl }) => {
            for (const path of [
                '/',
                '/free-vpn',
                '/vpn-for-windows',
                '/llms.txt',
                '/llms-full.txt',
            ]) {
                const text = await (await fetch(`${baseUrl}${path}`)).text();
                expect(text).not.toMatch(
                    /\b(no|zero|or) (trackers|tracking SDKs)|hidden analytics/i,
                );
            }
            const policy = await (await fetch(`${baseUrl}/privacy`)).text();
            expect(policy).toContain('Instatus (Website Visits &amp; Page Speed)');
            expect(policy).toContain('random visit ID');
            expect(policy).toContain('2026-12-27');
        });
    });
});
