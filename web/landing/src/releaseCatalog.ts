// SPDX-License-Identifier: AGPL-3.0-only

export type ReleasePlatformId = 'android' | 'ios' | 'macos' | 'windows' | 'linux';

const PLATFORMS: ReleasePlatformId[] = ['android', 'ios', 'macos', 'windows', 'linux'];

export interface ReleasePackageView {
    id: string;
    label: string;
    href: string;
    sha256: string | null;
    bytes: number | null;
    fileName: string | null;
}

export interface ReleaseCatalogView {
    version: string | null;
    channel: string | null;
    packages: Partial<Record<ReleasePlatformId, ReleasePackageView[]>>;
}

export interface ResolvedReleasePackage extends ReleasePackageView {
    targetUrl: string;
}

export interface ResolvedReleaseCatalog {
    view: ReleaseCatalogView;
    targets: Partial<Record<ReleasePlatformId, Record<string, string>>>;
    primaryTarget: Partial<Record<ReleasePlatformId, string>>;
}

export const EMPTY_RELEASE_CATALOG: ResolvedReleaseCatalog = {
    view: { version: null, channel: null, packages: {} },
    targets: {},
    primaryTarget: {},
};

interface RawDownload {
    label?: unknown;
    primary_url?: unknown;
    primaryUrl?: unknown;
    direct_url?: unknown;
    directUrl?: unknown;
    sha256?: unknown;
    bytes?: unknown;
}

export function formatReleaseBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    const mb = bytes / (1024 * 1024);
    return `${mb.toFixed(1)} MB`;
}

export function sanitizeDownloadUrl(raw: string | undefined | null): string | null {
    if (!raw) return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
        if (parsed.username || parsed.password) return null;
        return parsed.toString();
    } catch {
        return null;
    }
}

function asDownloadList(value: unknown): RawDownload[] {
    if (Array.isArray(value)) {
        return value.filter(
            (item): item is RawDownload => Boolean(item) && typeof item === 'object',
        );
    }
    if (value && typeof value === 'object') return [value as RawDownload];
    return [];
}

function readUrl(
    record: RawDownload,
    snake: 'primary_url' | 'direct_url',
    camel: 'primaryUrl' | 'directUrl',
): string | null {
    const raw = record[snake] ?? record[camel];
    return typeof raw === 'string' ? sanitizeDownloadUrl(raw) : null;
}

function readSha256(value: unknown): string | null {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim().toLowerCase();
    return /^[a-f0-9]{64}$/.test(trimmed) ? trimmed : null;
}

function readBytes(value: unknown): number | null {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
    return Math.round(value);
}

function fileNameOf(url: string): string | null {
    try {
        const base = decodeURIComponent(new URL(url).pathname).split('/').pop() ?? '';
        if (!base || !base.includes('.')) return null;
        return base;
    } catch {
        return null;
    }
}

function artifactId(url: string): string {
    let base = '';
    try {
        base = decodeURIComponent(new URL(url).pathname).split('/').pop()?.toLowerCase() ?? '';
    } catch {
        base = '';
    }
    if (base.endsWith('.apk')) return 'apk';
    if (base.endsWith('.aab')) return 'aab';
    if (base.endsWith('.appimage')) return 'appimage';
    if (base.endsWith('.deb')) return 'deb';
    if (base.endsWith('.rpm')) return 'rpm';
    if (base.endsWith('.exe')) return 'exe';
    if (base.endsWith('.msi')) return 'msi';
    if (base.endsWith('.dmg')) {
        if (base.includes('arm64') || base.includes('aarch64')) return 'arm64';
        if (base.includes('x64') || base.includes('amd64') || base.includes('x86_64')) return 'x64';
        return 'dmg';
    }
    if (url.includes('play.google.com')) return 'play';
    if (url.includes('apps.apple.com')) return 'app-store';
    return 'file';
}

function storeLabel(url: string): string | null {
    if (url.includes('play.google.com')) return 'Google Play';
    if (url.includes('apps.apple.com')) return 'App Store';
    return null;
}

function uniqueId(id: string, seen: Set<string>): string {
    if (!seen.has(id)) return id;
    let n = 2;
    while (seen.has(`${id}-${n}`)) n += 1;
    return `${id}-${n}`;
}

export interface ParseReleaseCatalogOptions {
    /**
     * Google Play listing links stay hidden until the app is live in the store.
     * `SHURIKO_GOOGLE_PLAY_ENABLED` (or a set `SHURIKO_GOOGLE_PLAY_URL`) turns
     * them back on; the default is off.
     */
    googlePlayEnabled?: boolean;
}

/** Play Store listing URLs are only usable while the listing is published. */
function isGooglePlayUrl(url: string): boolean {
    return url.includes('play.google.com');
}

/** App Bundles are Play upload artifacts, never a user-facing download. */
function isAppBundleUrl(url: string): boolean {
    return url.toLowerCase().endsWith('.aab');
}

function isHiddenDownloadUrl(url: string, googlePlayEnabled: boolean): boolean {
    if (isAppBundleUrl(url)) return true;
    if (isGooglePlayUrl(url) && !googlePlayEnabled) return true;
    return false;
}

export function parseReleaseCatalog(
    payload: unknown,
    options?: ParseReleaseCatalogOptions,
): ResolvedReleaseCatalog {
    const googlePlayEnabled = options?.googlePlayEnabled ?? false;
    if (!payload || typeof payload !== 'object') return EMPTY_RELEASE_CATALOG;
    const record = payload as Record<string, unknown>;
    const downloads = record.downloads;
    if (!downloads || typeof downloads !== 'object') return EMPTY_RELEASE_CATALOG;

    const version =
        typeof record.version === 'string' && record.version.trim() ? record.version.trim() : null;
    const channel =
        typeof record.channel === 'string' && record.channel.trim() ? record.channel.trim() : null;
    const packages: ReleaseCatalogView['packages'] = {};
    const targets: ResolvedReleaseCatalog['targets'] = {};
    const primaryTarget: ResolvedReleaseCatalog['primaryTarget'] = {};

    for (const platform of PLATFORMS) {
        const entries = asDownloadList((downloads as Record<string, unknown>)[platform]);
        const built: ResolvedReleasePackage[] = [];
        const seenIds = new Set<string>();
        const seenUrls = new Set<string>();
        const storeUrls: string[] = [];

        const push = (
            label: string,
            targetUrl: string,
            sha256: string | null,
            bytes: number | null,
        ) => {
            if (isHiddenDownloadUrl(targetUrl, googlePlayEnabled)) return;
            if (seenUrls.has(targetUrl)) return;
            const id = uniqueId(artifactId(targetUrl), seenIds);
            seenIds.add(id);
            seenUrls.add(targetUrl);
            built.push({
                id,
                label,
                href: `/download/${platform}/${id}`,
                sha256,
                bytes,
                fileName: fileNameOf(targetUrl),
                targetUrl,
            });
        };

        for (const entry of entries) {
            const direct = readUrl(entry, 'direct_url', 'directUrl');
            const primary = readUrl(entry, 'primary_url', 'primaryUrl');
            const target = direct ?? primary;
            if (!target) continue;
            const label =
                typeof entry.label === 'string' && entry.label.trim()
                    ? entry.label.trim()
                    : 'Download';
            push(label, target, readSha256(entry.sha256), readBytes(entry.bytes));
            if (primary && primary !== target) storeUrls.push(primary);
        }

        for (const storeUrl of storeUrls) {
            if (!googlePlayEnabled) continue;
            const label = storeLabel(storeUrl);
            if (!label) continue;
            push(label, storeUrl, null, null);
        }

        if (built.length === 0) continue;
        packages[platform] = built.map(({ targetUrl: _target, ...view }) => view);
        targets[platform] = Object.fromEntries(built.map((item) => [item.id, item.targetUrl]));
        const first = built[0];
        if (first) primaryTarget[platform] = first.targetUrl;
    }

    return {
        view: { version, channel, packages },
        targets,
        primaryTarget,
    };
}
