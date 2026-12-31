import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
    classifyReleaseFile,
    compareReleaseVersions,
    mergeChecksumText,
    parseReleaseDoc,
    publishS3Release,
    quoteEtag,
    releaseChannel,
    resolveS3Region,
    S3PreconditionFailed,
    serializeRelease,
    shouldUpdateLatest,
    type ReleaseDoc,
    type S3PutMeta,
    type S3Store,
} from './publish-s3-release';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

class MemoryS3 implements S3Store {
    objects = new Map<string, { body: Uint8Array; etag: string }>();
    private sequence = 0;

    async get(key: string) {
        const found = this.objects.get(key);
        if (!found) return null;
        return { body: new Uint8Array(found.body), etag: found.etag };
    }

    async putFile(key: string, filePath: string, meta: S3PutMeta) {
        const { readFileSync } = await import('node:fs');
        await this.putBytes(key, readFileSync(filePath), meta);
    }

    async putBytes(key: string, body: Uint8Array, meta: S3PutMeta) {
        const current = this.objects.get(key);
        if (meta.ifNoneMatch === '*' && current) {
            throw new S3PreconditionFailed(`exists ${key}`);
        }
        if (meta.ifMatch && (!current || current.etag !== meta.ifMatch)) {
            throw new S3PreconditionFailed(`etag ${key}`);
        }
        this.sequence += 1;
        this.objects.set(key, { body: new Uint8Array(body), etag: `"etag-${this.sequence}"` });
    }
}

function writeAssets(files: Record<string, string>): string {
    const dir = mkdtempSync(join(tmpdir(), 'shuriko-release-'));
    for (const [name, body] of Object.entries(files)) {
        writeFileSync(join(dir, name), body);
    }
    return dir;
}

function sha256(body: string): string {
    return createHash('sha256').update(body).digest('hex');
}

function doc(store: MemoryS3, key: string): ReleaseDoc {
    const object = store.objects.get(key);
    if (!object) throw new Error(`missing ${key}`);
    return parseReleaseDoc(decoder.decode(object.body), key);
}

const desktopFiles = {
    'ShurikoVPN-1.4.0-x86_64.AppImage': 'appimage-bytes',
    'ShurikoVPN-1.4.0.deb': 'deb-bytes',
    'ShurikoVPN-1.4.0.rpm': 'rpm-bytes',
    'ShurikoVPN-1.4.0-arm64.dmg': 'arm-dmg',
    'ShurikoVPN-1.4.0-x64.dmg': 'intel-dmg',
    'ShurikoVPN-1.4.0.exe': 'exe-bytes',
    'ShurikoVPN-1.4.0.msi': 'msi-bytes',
    'SHA256SUMS.txt': 'not a package',
    'SHA256SUMS.txt.asc': 'not a package',
};

describe('release index helpers', () => {
    test('orders stable above a pre-release of the same triple and keeps newer triples ahead', () => {
        expect(compareReleaseVersions('1.4.0', '1.4.0-rc.2')).toBeGreaterThan(0);
        expect(compareReleaseVersions('1.4.0-rc.10', '1.4.0-rc.2')).toBeGreaterThan(0);
        expect(compareReleaseVersions('1.4.1-rc.1', '1.4.0')).toBeGreaterThan(0);
        expect(releaseChannel('1.4.0')).toBe('stable');
        expect(releaseChannel('1.4.0-rc.2')).toBe('beta');
    });

    test('merges checksum lines by relative path', () => {
        const merged = mergeChecksumText('aaa\n', [
            { path: 'linux/app.AppImage', sha256: 'ab'.repeat(32) },
        ]);
        expect(merged).toBe(`${'ab'.repeat(32)}  linux/app.AppImage\n`);
        const again = mergeChecksumText(merged, [
            { path: 'android/app.apk', sha256: 'cd'.repeat(32) },
        ]);
        expect(again).toContain('android/app.apk');
        expect(again).toContain('linux/app.AppImage');
    });

    test('quotes bare ETags and selects the R2 region', () => {
        expect(quoteEtag('abc')).toBe('"abc"');
        expect(quoteEtag('"abc"')).toBe('"abc"');
        expect(resolveS3Region('https://example.r2.cloudflarestorage.com')).toBe('auto');
        expect(resolveS3Region('https://s3.amazonaws.com')).toBe('us-east-1');
        expect(resolveS3Region('https://s3.amazonaws.com', 'eu-central-1')).toBe('eu-central-1');
    });

    test('classifies package names into the versioned tree', () => {
        expect(classifyReleaseFile('SHA256SUMS.txt', '1.4.0')).toBe('ignore');
        expect(classifyReleaseFile('note.asc', '1.4.0')).toBe('ignore');
        const app = classifyReleaseFile('ShurikoVPN-1.4.0-x86_64.AppImage', '1.4.0');
        expect(app).not.toBe('ignore');
        if (app === 'ignore') return;
        expect(app.path).toBe('linux/shuriko-1.4.0-x86_64.AppImage');
        const plainDmg = classifyReleaseFile('ShurikoVPN-1.4.0.dmg', '1.4.0');
        if (plainDmg === 'ignore') return;
        expect(plainDmg.path).toBe('macos/shuriko-1.4.0-arm64.dmg');
        expect(plainDmg.assumedArch).toBe(true);
        expect(() => classifyReleaseFile('notes.txt', '1.4.0')).toThrow('Unsupported release file');
    });
});

describe('publishS3Release', () => {
    test('publishes desktop and Android into one version without dropping either platform', async () => {
        const store = new MemoryS3();
        const desktopDir = writeAssets(desktopFiles);
        const androidDir = writeAssets({
            'shuriko-1.4.0.apk': 'apk-bytes',
            'shuriko-1.4.0.aab': 'aab-bytes',
        });
        try {
            await publishS3Release(
                {
                    version: 'v1.4.0',
                    assetsDir: desktopDir,
                    repository: 'acme/shuriko',
                    iosAppStoreUrl: 'https://apps.apple.com/app/id123',
                    now: new Date('2026-12-19T18:00:00Z'),
                    sleep: async () => {},
                },
                store,
            );
            await publishS3Release(
                {
                    version: '1.4.0',
                    assetsDir: androidDir,
                    repository: 'acme/shuriko',
                    iosAppStoreUrl: 'https://apps.apple.com/app/id123',
                    now: new Date('2026-12-20T09:00:00Z'),
                    sleep: async () => {},
                },
                store,
            );

            expect([...store.objects.keys()].sort()).toEqual(
                [
                    'channels/stable.json',
                    'releases.json',
                    'v1.4.0/SHA256SUMS.txt',
                    'v1.4.0/android/shuriko-1.4.0.aab',
                    'v1.4.0/android/shuriko-1.4.0.apk',
                    'v1.4.0/ios/store.json',
                    'v1.4.0/linux/shuriko-1.4.0-x86_64.AppImage',
                    'v1.4.0/linux/shuriko-1.4.0.deb',
                    'v1.4.0/linux/shuriko-1.4.0.rpm',
                    'v1.4.0/macos/shuriko-1.4.0-arm64.dmg',
                    'v1.4.0/macos/shuriko-1.4.0-x64.dmg',
                    'v1.4.0/manifest.json',
                    'v1.4.0/windows/shuriko-1.4.0-setup.exe',
                    'v1.4.0/windows/shuriko-1.4.0.msi',
                ].sort(),
            );

            const latest = doc(store, 'releases.json');
            expect(latest.version).toBe('1.4.0');
            expect(latest.channel).toBe('stable');
            expect(latest.publishedAt).toBe('2026-12-19T18:00:00Z');
            expect(latest.downloads.android).toMatchObject([
                {
                    label: 'Android APK',
                    primaryUrl: null,
                    directUrl: 'https://dl.shuriko.cc/v1.4.0/android/shuriko-1.4.0.apk',
                    fallbackUrl:
                        'https://github.com/acme/shuriko/releases/download/v1.4.0/shuriko-1.4.0.apk',
                    sha256: sha256('apk-bytes'),
                    bytes: 'apk-bytes'.length,
                    direct: true,
                },
            ]);
            expect(
                latest.downloads.android?.some((item) => item.label === 'Android App Bundle'),
            ).toBe(false);
            expect(latest.downloads.ios).toEqual([
                {
                    label: 'App Store',
                    primaryUrl: 'https://apps.apple.com/app/id123',
                    fallbackUrl: null,
                    sha256: null,
                    bytes: null,
                    direct: false,
                },
            ]);
            expect(latest.downloads.macos).toMatchObject([
                {
                    label: 'macOS (Apple Silicon)',
                    primaryUrl: 'https://dl.shuriko.cc/v1.4.0/macos/shuriko-1.4.0-arm64.dmg',
                    fallbackUrl:
                        'https://github.com/acme/shuriko/releases/download/v1.4.0/ShurikoVPN-1.4.0-arm64.dmg',
                    sha256: sha256('arm-dmg'),
                    direct: true,
                },
                {
                    label: 'macOS (Intel)',
                    primaryUrl: 'https://dl.shuriko.cc/v1.4.0/macos/shuriko-1.4.0-x64.dmg',
                    sha256: sha256('intel-dmg'),
                },
            ]);
            expect(latest.downloads.macos?.[0]?.directUrl).toBeUndefined();
            expect(latest.downloads.windows?.map((item) => item.primaryUrl)).toEqual([
                'https://dl.shuriko.cc/v1.4.0/windows/shuriko-1.4.0-setup.exe',
                'https://dl.shuriko.cc/v1.4.0/windows/shuriko-1.4.0.msi',
            ]);
            expect(latest.downloads.linux?.map((item) => item.label)).toEqual([
                'Linux (AppImage)',
                'Linux (deb)',
                'Linux (rpm)',
            ]);

            const latestText = decoder.decode(store.objects.get('releases.json')!.body);
            expect(latestText).not.toContain('"files"');
            expect(latestText.indexOf('"android"')).toBeLessThan(latestText.indexOf('"ios"'));
            expect(latestText.indexOf('"direct_url"')).toBeGreaterThan(
                latestText.indexOf('"primary_url"'),
            );
            expect(serializeRelease(latest, false)).toBe(latestText);

            const manifest = doc(store, 'v1.4.0/manifest.json');
            expect(manifest.files.map((file) => file.path)).toEqual([
                'android/shuriko-1.4.0.aab',
                'android/shuriko-1.4.0.apk',
                'ios/store.json',
                'linux/shuriko-1.4.0-x86_64.AppImage',
                'linux/shuriko-1.4.0.deb',
                'linux/shuriko-1.4.0.rpm',
                'macos/shuriko-1.4.0-arm64.dmg',
                'macos/shuriko-1.4.0-x64.dmg',
                'windows/shuriko-1.4.0-setup.exe',
                'windows/shuriko-1.4.0.msi',
            ]);
            expect(manifest.downloads.linux?.[0]?.sha256).toBe(sha256('appimage-bytes'));
            const sums = decoder.decode(store.objects.get('v1.4.0/SHA256SUMS.txt')!.body);
            expect(sums).toContain(
                `${sha256('appimage-bytes')}  linux/shuriko-1.4.0-x86_64.AppImage\n`,
            );
            expect(sums).toContain(`${sha256('intel-dmg')}  macos/shuriko-1.4.0-x64.dmg\n`);
            expect(sums).toContain(`${sha256('apk-bytes')}  android/shuriko-1.4.0.apk\n`);
            expect(doc(store, 'channels/stable.json').downloads.android?.[0]?.sha256).toBe(
                sha256('apk-bytes'),
            );
        } finally {
            rmSync(desktopDir, { recursive: true, force: true });
            rmSync(androidDir, { recursive: true, force: true });
        }
    });

    test('keeps releases.json on stable when a newer beta or an older tag is published', async () => {
        const store = new MemoryS3();
        const stableDir = writeAssets({ 'shuriko-1.4.0.apk': 'stable-apk' });
        const betaDir = writeAssets({ 'ShurikoVPN-1.4.1-rc.1-x86_64.AppImage': 'beta-app' });
        const oldDir = writeAssets({ 'shuriko-1.3.9.apk': 'old-apk' });
        try {
            await publishS3Release(
                {
                    version: '1.4.0',
                    assetsDir: stableDir,
                    repository: 'acme/shuriko',
                    now: new Date('2026-12-19T18:00:00Z'),
                    sleep: async () => {},
                },
                store,
            );
            await publishS3Release(
                {
                    version: 'v1.4.1-rc.1',
                    assetsDir: betaDir,
                    repository: 'acme/shuriko',
                    now: new Date('2026-12-20T18:00:00Z'),
                    sleep: async () => {},
                },
                store,
            );

            expect(doc(store, 'releases.json').version).toBe('1.4.0');
            expect(doc(store, 'releases.json').channel).toBe('stable');
            expect(doc(store, 'channels/stable.json').version).toBe('1.4.0');
            expect(doc(store, 'channels/beta.json').version).toBe('1.4.1-rc.1');
            expect(doc(store, 'channels/beta.json').downloads.linux?.[0]?.primaryUrl).toBe(
                'https://dl.shuriko.cc/v1.4.1-rc.1/linux/shuriko-1.4.1-rc.1-x86_64.AppImage',
            );
            expect(shouldUpdateLatest(null, doc(store, 'channels/beta.json'))).toBe(true);

            await publishS3Release(
                {
                    version: '1.3.9',
                    assetsDir: oldDir,
                    repository: 'acme/shuriko',
                    now: new Date('2026-12-18T18:00:00Z'),
                    sleep: async () => {},
                },
                store,
            );
            expect(doc(store, 'releases.json').version).toBe('1.4.0');
            expect(doc(store, 'channels/stable.json').version).toBe('1.4.0');
            expect(doc(store, 'v1.3.9/manifest.json').version).toBe('1.3.9');
        } finally {
            rmSync(stableDir, { recursive: true, force: true });
            rmSync(betaDir, { recursive: true, force: true });
            rmSync(oldDir, { recursive: true, force: true });
        }
    });

    test('retries when the other workflow writes the manifest first', async () => {
        const store = new MemoryS3();
        let raced = false;
        const racing: S3Store = {
            get: (key) => store.get(key),
            putFile: (key, filePath, meta) => store.putFile(key, filePath, meta),
            putBytes: async (key, body, meta) => {
                if (!raced && key === 'v1.4.0/manifest.json') {
                    raced = true;
                    const android = serializeRelease(
                        {
                            version: '1.4.0',
                            channel: 'stable',
                            publishedAt: '2026-12-19T18:00:00Z',
                            downloads: {
                                android: [
                                    {
                                        label: 'Android APK',
                                        primaryUrl:
                                            'https://play.google.com/store/apps/details?id=dev.shuriko.vpn',
                                        directUrl:
                                            'https://dl.shuriko.cc/v1.4.0/android/shuriko-1.4.0.apk',
                                        fallbackUrl:
                                            'https://github.com/acme/shuriko/releases/download/v1.4.0/shuriko-1.4.0.apk',
                                        sha256: sha256('apk-bytes'),
                                        bytes: 9,
                                        direct: true,
                                    },
                                ],
                            },
                            files: [],
                        },
                        true,
                    );
                    store.objects.set(key, { body: encoder.encode(android), etag: '"racer"' });
                }
                await store.putBytes(key, body, meta);
            },
        };
        const dir = writeAssets({ 'ShurikoVPN-1.4.0-x86_64.AppImage': 'appimage-bytes' });
        try {
            const published = await publishS3Release(
                {
                    version: '1.4.0',
                    assetsDir: dir,
                    repository: 'acme/shuriko',
                    googlePlayUrl: 'https://play.google.com/store/apps/details?id=dev.shuriko.vpn',
                    now: new Date('2026-12-19T18:00:00Z'),
                    sleep: async () => {},
                },
                racing,
            );
            expect(raced).toBe(true);
            expect(published.downloads.android).toHaveLength(1);
            expect(published.downloads.android?.[0]?.primaryUrl).toBe(
                'https://play.google.com/store/apps/details?id=dev.shuriko.vpn',
            );
            expect(published.downloads.android?.[0]?.sha256).toBe(sha256('apk-bytes'));
            expect(published.downloads.linux?.[0]?.primaryUrl).toContain(
                '/linux/shuriko-1.4.0-x86_64.AppImage',
            );
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
