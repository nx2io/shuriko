// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test';
import { parseReleaseCatalog } from './releaseCatalog.ts';

const PUBLISHED = {
    version: '2.1.1-exp.1',
    channel: 'beta',
    downloads: {
        android: [
            {
                label: 'Android APK',
                primary_url: 'https://play.google.com/store/apps/details?id=dev.shuriko.vpn',
                direct_url: 'https://dl.shuriko.cc/v2.1.1-exp.1/android/shuriko-2.1.1-exp.1.apk',
                sha256: '299fabc090319f24a66be48ca92c4c4fde78c41dca46860a971e6cfa6fff0d8c',
                bytes: 115670904,
            },
            {
                label: 'Android App Bundle',
                primary_url: 'https://play.google.com/store/apps/details?id=dev.shuriko.vpn',
                direct_url: 'https://dl.shuriko.cc/v2.1.1-exp.1/android/shuriko-2.1.1-exp.1.aab',
                sha256: '7b67aad3e5dff09da7adf4f5c506b1b8c1a4249280c6808ac4b8e667144842d8',
                bytes: 70264279,
            },
        ],
        ios: [
            {
                label: 'App Store',
                primary_url: null,
                fallback_url: null,
                sha256: null,
                bytes: null,
                direct: false,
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
        windows: [
            {
                label: 'Windows (x64)',
                primary_url:
                    'https://dl.shuriko.cc/v2.1.1-exp.1/windows/shuriko-2.1.1-exp.1-setup.exe',
                sha256: '786ec48299c6b31cad0d61cbfc4f0a1003283c08c41eeaf804b474a80741addf',
                bytes: 129062912,
            },
        ],
        linux: [
            {
                label: 'Linux (AppImage)',
                primary_url: 'javascript:alert(1)',
                direct_url:
                    'https://dl.shuriko.cc/v2.1.1-exp.1/linux/shuriko-2.1.1-exp.1-x86_64.AppImage',
                sha256: 'a08c2eb864f25ca31f5878a3d21555c5806ac93fb131e35cd57fc87451c1bafa',
                bytes: 130787832,
            },
        ],
    },
};

describe('parseReleaseCatalog', () => {
    test('hides the dead Play listing link and the App Bundle, and keeps a null iOS entry unavailable', () => {
        const catalog = parseReleaseCatalog(PUBLISHED);
        expect(catalog.view.version).toBe('2.1.1-exp.1');
        expect(catalog.view.channel).toBe('beta');
        expect(catalog.view.packages.ios).toBeUndefined();
        expect(catalog.primaryTarget.ios).toBeUndefined();
        expect(catalog.view.packages.android?.map((pkg) => pkg.label)).toEqual(['Android APK']);
        expect(catalog.view.packages.android?.map((pkg) => pkg.href)).toEqual([
            '/download/android/apk',
        ]);
        expect(catalog.targets.android?.aab).toBeUndefined();
        expect(catalog.targets.android?.play).toBeUndefined();
        expect(catalog.primaryTarget.android).toBe(
            'https://dl.shuriko.cc/v2.1.1-exp.1/android/shuriko-2.1.1-exp.1.apk',
        );
        expect(catalog.targets.android?.apk).toBe(
            'https://dl.shuriko.cc/v2.1.1-exp.1/android/shuriko-2.1.1-exp.1.apk',
        );
        expect(catalog.view.packages.macos?.[0]).toMatchObject({
            id: 'arm64',
            label: 'macOS (Apple Silicon)',
            href: '/download/macos/arm64',
            fileName: 'shuriko-2.1.1-exp.1-arm64.dmg',
        });
        expect(catalog.view.packages.linux?.[0]?.href).toBe('/download/linux/appimage');
        expect(catalog.targets.linux?.appimage).toContain('https://dl.shuriko.cc/');
        expect(JSON.stringify(catalog.view)).not.toContain('javascript:');
        expect(JSON.stringify(catalog.view)).not.toContain('play.google.com');
    });

    test('shows the Play listing link again once it is enabled, still without the App Bundle', () => {
        const catalog = parseReleaseCatalog(PUBLISHED, { googlePlayEnabled: true });
        expect(catalog.view.packages.android?.map((pkg) => pkg.label)).toEqual([
            'Android APK',
            'Google Play',
        ]);
        expect(catalog.view.packages.android?.map((pkg) => pkg.href)).toEqual([
            '/download/android/apk',
            '/download/android/play',
        ]);
        expect(catalog.targets.android?.aab).toBeUndefined();
        expect(catalog.targets.android?.play).toContain('play.google.com');
        expect(catalog.primaryTarget.android).toContain('shuriko-2.1.1-exp.1.apk');
    });

    test('accepts a legacy single object and ignores a missing index', () => {
        const legacy = parseReleaseCatalog({
            version: '1.0.0',
            downloads: {
                windows: {
                    label: 'Windows (x64)',
                    primaryUrl: 'https://dl.shuriko.cc/v1.0.0/windows/shuriko-setup.exe',
                },
            },
        });
        expect(legacy.view.packages.windows?.[0]?.href).toBe('/download/windows/exe');
        expect(parseReleaseCatalog(null).view.packages).toEqual({});
        expect(parseReleaseCatalog({ downloads: {} }).view.version).toBeNull();
    });
});
