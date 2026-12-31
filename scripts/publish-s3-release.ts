/**
 * Publishes one release workflow's packages into the R2 bucket behind
 * https://dl.shuriko.cc and merges the shared index with whatever the other
 * workflow already uploaded.
 *
 * Object layout (the bucket itself is the "shuriko/" root):
 *
 *   releases.json
 *   channels/stable.json
 *   channels/beta.json
 *   v1.4.0/manifest.json
 *   v1.4.0/SHA256SUMS.txt
 *   v1.4.0/ios/store.json
 *   v1.4.0/android/shuriko-1.4.0.apk
 *   v1.4.0/macos/shuriko-1.4.0-arm64.dmg
 *   v1.4.0/windows/shuriko-1.4.0-setup.exe
 *   v1.4.0/linux/shuriko-1.4.0-x86_64.AppImage
 *
 * Desktop and Android run as separate workflows on the same tag. Binaries go
 * to distinct keys. releases.json, the channel file, the version manifest,
 * and SHA256SUMS.txt are compare-and-swapped on ETag so one workflow cannot
 * wipe the other's platforms.
 *
 * releases.json and channels/stable.json are the newest stable release.
 * channels/beta.json is the newest beta. A beta updates releases.json only
 * when no stable release is in the bucket yet. A pre-release tag
 * (v1.4.0-rc.1) is the beta channel.
 */

import { createHash } from 'node:crypto';
import {
    createReadStream,
    mkdtempSync,
    readFileSync,
    readdirSync,
    rmSync,
    statSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

const PUBLIC_DOWNLOAD_BASE = 'https://dl.shuriko.cc';
const VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.]+))?$/;
const PLATFORMS = ['android', 'ios', 'macos', 'windows', 'linux'] as const;

export type ReleasePlatform = (typeof PLATFORMS)[number];
export type ReleaseChannel = 'stable' | 'beta';

export interface ReleaseDownload {
    label: string;
    primaryUrl: string | null;
    directUrl?: string;
    fallbackUrl: string | null;
    sha256: string | null;
    bytes: number | null;
    direct: boolean;
}

export interface ReleaseFile {
    path: string;
    sha256: string;
    bytes: number;
    url: string;
}

export interface ReleaseDoc {
    version: string;
    channel: ReleaseChannel;
    publishedAt: string;
    downloads: Partial<Record<ReleasePlatform, ReleaseDownload[]>>;
    files: ReleaseFile[];
}

export interface S3PutMeta {
    contentType: string;
    cacheControl: string;
    contentDisposition?: string;
    ifMatch?: string;
    ifNoneMatch?: string;
}

export interface S3Object {
    body: Uint8Array;
    etag: string;
}

export interface S3Store {
    get(key: string): Promise<S3Object | null>;
    putFile(key: string, filePath: string, meta: S3PutMeta): Promise<void>;
    putBytes(key: string, body: Uint8Array, meta: S3PutMeta): Promise<void>;
}

export class S3PreconditionFailed extends Error {
    constructor(detail: string) {
        super(detail);
        this.name = 'S3PreconditionFailed';
    }
}

export class S3ConditionalWriteUnsupported extends Error {
    constructor(detail: string) {
        super(detail);
        this.name = 'S3ConditionalWriteUnsupported';
    }
}

interface ClassifiedFile {
    sourceName: string;
    sourcePath: string;
    path: string;
    platform: Exclude<ReleasePlatform, 'ios'>;
    kind: 'apk' | 'aab' | 'appimage' | 'deb' | 'rpm' | 'exe' | 'msi' | 'dmg';
    arch: string | null;
    assumedArch: boolean;
}

interface PlannedUpload extends ClassifiedFile {
    sha256: string;
    bytes: number;
}

export function normalizeReleaseVersion(raw: string): string {
    const trimmed = raw.trim().replace(/^v/, '');
    if (!VERSION_PATTERN.test(trimmed)) {
        throw new Error(
            `Version "${raw}" must look like 1.4.0 or 1.4.0-rc.1 (a leading v is accepted)`,
        );
    }
    return trimmed;
}

export function releaseChannel(version: string): ReleaseChannel {
    return VERSION_PATTERN.exec(version)?.[4] ? 'beta' : 'stable';
}

export function compareReleaseVersions(left: string, right: string): number {
    const a = parseVersionParts(left);
    const b = parseVersionParts(right);
    if (a.major !== b.major) return a.major - b.major;
    if (a.minor !== b.minor) return a.minor - b.minor;
    if (a.patch !== b.patch) return a.patch - b.patch;
    if (!a.pre && !b.pre) return 0;
    if (!a.pre) return 1;
    if (!b.pre) return -1;
    const as = a.pre.split('.');
    const bs = b.pre.split('.');
    const count = Math.max(as.length, bs.length);
    for (let i = 0; i < count; i++) {
        const x = as[i];
        const y = bs[i];
        if (x === undefined) return -1;
        if (y === undefined) return 1;
        const xNum = /^\d+$/.test(x);
        const yNum = /^\d+$/.test(y);
        if (xNum && yNum && x !== y) return Number(x) - Number(y);
        if (x !== y) return x < y ? -1 : 1;
    }
    return 0;
}

export function shouldUpdatePointer(existing: ReleaseDoc | null, next: ReleaseDoc): boolean {
    if (!existing) return true;
    if (existing.version === next.version) return true;
    return compareReleaseVersions(next.version, existing.version) > 0;
}

/**
 * releases.json tracks the newest stable release. A beta updates it only when
 * the bucket has no stable release yet. channels/<channel>.json uses
 * shouldUpdatePointer on its own channel.
 */
export function shouldUpdateLatest(existing: ReleaseDoc | null, next: ReleaseDoc): boolean {
    if (!existing) return true;
    if (existing.version === next.version) return true;
    if (next.channel === 'beta') {
        return (
            existing.channel === 'beta' &&
            compareReleaseVersions(next.version, existing.version) > 0
        );
    }
    if (existing.channel === 'beta') return true;
    return compareReleaseVersions(next.version, existing.version) > 0;
}

export function formatPublishedAt(date: Date): string {
    return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function publicObjectUrl(base: string, key: string): string {
    const suffix = key
        .split('/')
        .map((part) => encodeURIComponent(part))
        .join('/');
    return `${base.replace(/\/+$/, '')}/${suffix}`;
}

export function githubReleaseUrl(repository: string, version: string, filename: string): string {
    return `https://github.com/${repository}/releases/download/v${encodeURIComponent(version)}/${encodeURIComponent(filename)}`;
}

export function resolveS3Region(endpoint: string, override?: string): string {
    const region = override?.trim();
    if (region) return region;
    const host = new URL(endpoint).hostname;
    if (host === 'r2.cloudflarestorage.com' || host.endsWith('.r2.cloudflarestorage.com')) {
        return 'auto';
    }
    return 'us-east-1';
}

export function quoteEtag(etag: string): string {
    const trimmed = etag.trim();
    if (trimmed.startsWith('W/"') || trimmed.startsWith('"')) return trimmed;
    return `"${trimmed}"`;
}

export function classifyReleaseFile(filename: string, version: string): ClassifiedFile | 'ignore' {
    if (filename.startsWith('.') || filename === 'SHA256SUMS.txt' || filename.endsWith('.asc')) {
        return 'ignore';
    }
    const lower = filename.toLowerCase();
    const extension = lower.endsWith('.appimage') ? 'appimage' : (lower.split('.').pop() ?? '');
    switch (extension) {
        case 'apk':
            return classified(
                filename,
                version,
                'android',
                'apk',
                `android/shuriko-${version}.apk`,
                null,
                false,
            );
        case 'aab':
            return classified(
                filename,
                version,
                'android',
                'aab',
                `android/shuriko-${version}.aab`,
                null,
                false,
            );
        case 'appimage': {
            const detected = archToken(filename);
            const arch = detected === 'aarch64' || detected === 'arm64' ? detected : 'x86_64';
            return classified(
                filename,
                version,
                'linux',
                'appimage',
                `linux/shuriko-${version}-${arch}.AppImage`,
                arch,
                detected === null,
            );
        }
        case 'deb':
            return classified(
                filename,
                version,
                'linux',
                'deb',
                `linux/shuriko-${version}.deb`,
                null,
                false,
            );
        case 'rpm':
            return classified(
                filename,
                version,
                'linux',
                'rpm',
                `linux/shuriko-${version}.rpm`,
                null,
                false,
            );
        case 'exe':
            return classified(
                filename,
                version,
                'windows',
                'exe',
                `windows/shuriko-${version}-setup.exe`,
                'x64',
                false,
            );
        case 'msi':
            return classified(
                filename,
                version,
                'windows',
                'msi',
                `windows/shuriko-${version}.msi`,
                null,
                false,
            );
        case 'dmg': {
            const detected = archToken(filename);
            const arch =
                detected === 'x64' || detected === 'x86_64' || detected === 'amd64'
                    ? 'x64'
                    : 'arm64';
            return classified(
                filename,
                version,
                'macos',
                'dmg',
                `macos/shuriko-${version}-${arch}.dmg`,
                arch,
                detected === null,
            );
        }
        default:
            throw new Error(
                `Unsupported release file "${filename}". Expected apk, aab, AppImage, deb, rpm, exe, msi, or dmg.`,
            );
    }
}

export function mergeReleaseDocs(base: ReleaseDoc | null, incoming: ReleaseDoc): ReleaseDoc {
    if (!base || base.version !== incoming.version) return incoming;
    const downloads: ReleaseDoc['downloads'] = { ...base.downloads };
    for (const platform of PLATFORMS) {
        const next = incoming.downloads[platform];
        if (!next) continue;
        downloads[platform] = mergePackageList(base.downloads[platform], next);
    }
    const files = new Map<string, ReleaseFile>();
    for (const file of base.files) files.set(file.path, file);
    for (const file of incoming.files) files.set(file.path, file);
    return {
        version: incoming.version,
        channel: incoming.channel,
        publishedAt: base.publishedAt || incoming.publishedAt,
        downloads,
        files: [...files.values()].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)),
    };
}

export function mergeChecksumText(
    existing: string | null,
    files: Array<{ path: string; sha256: string }>,
): string {
    const sums = new Map<string, string>();
    if (existing) {
        for (const line of existing.split(/\r?\n/)) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            const match = /^([a-fA-F0-9]{64})\s+(.+)$/.exec(trimmed);
            if (!match) continue;
            sums.set(match[2]!, match[1]!.toLowerCase());
        }
    }
    for (const file of files) sums.set(file.path, file.sha256.toLowerCase());
    return (
        [...sums.entries()]
            .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
            .map(([path, hash]) => `${hash}  ${path}`)
            .join('\n') + '\n'
    );
}

export function serializeRelease(doc: ReleaseDoc, includeFiles: boolean): string {
    const downloads: Record<string, unknown> = {};
    for (const platform of PLATFORMS) {
        const items = doc.downloads[platform];
        if (!items || items.length === 0) continue;
        downloads[platform] = sortPackages(visibleDownloads(items)).map(serializeDownload);
    }
    const payload: Record<string, unknown> = {
        version: doc.version,
        channel: doc.channel,
        published_at: doc.publishedAt,
        downloads,
    };
    if (includeFiles) {
        payload.files = doc.files.map((file) => ({
            path: file.path,
            sha256: file.sha256,
            bytes: file.bytes,
            url: file.url,
        }));
    }
    return `${JSON.stringify(payload, null, 2)}\n`;
}

export function parseReleaseDoc(raw: string, key: string): ReleaseDoc {
    let data: unknown;
    try {
        data = JSON.parse(raw);
    } catch {
        throw new Error(`${key} is not valid JSON; refusing to overwrite it`);
    }
    if (!data || typeof data !== 'object') {
        throw new Error(`${key} is not a release document`);
    }
    const record = data as Record<string, unknown>;
    const version = record.version;
    const channel = record.channel;
    const publishedAt = record.published_at;
    if (typeof version !== 'string' || (channel !== 'stable' && channel !== 'beta')) {
        throw new Error(`${key} is missing version or channel`);
    }
    if (typeof publishedAt !== 'string') {
        throw new Error(`${key} is missing published_at`);
    }
    const downloadsIn = record.downloads;
    if (!downloadsIn || typeof downloadsIn !== 'object') {
        throw new Error(`${key} is missing downloads`);
    }
    const downloads: ReleaseDoc['downloads'] = {};
    for (const platform of PLATFORMS) {
        const item = (downloadsIn as Record<string, unknown>)[platform];
        if (item === undefined) continue;
        downloads[platform] = sortPackages(
            visibleDownloads(parseDownloadList(item, `${key} downloads.${platform}`)),
        );
    }
    const files = parseFiles(record.files, key);
    return { version, channel, publishedAt, downloads, files };
}

export interface PublishS3ReleaseOptions {
    version: string;
    assetsDir: string;
    repository: string;
    publicBase?: string;
    iosAppStoreUrl?: string | null;
    /** Google Play listing URL. Leave empty until the listing is live. */
    googlePlayUrl?: string | null;
    now?: Date;
    sleep?: (ms: number) => Promise<void>;
    maxAttempts?: number;
}

export async function publishS3Release(
    options: PublishS3ReleaseOptions,
    store: S3Store,
): Promise<ReleaseDoc> {
    const version = normalizeReleaseVersion(options.version);
    const repository = options.repository.trim();
    if (!/^[^/\s]+\/[^/\s]+$/.test(repository)) {
        throw new Error(`GITHUB_REPOSITORY must look like owner/name, got "${options.repository}"`);
    }
    const publicBase = (options.publicBase ?? PUBLIC_DOWNLOAD_BASE).replace(/\/+$/, '');
    const baseUrl = new URL(publicBase);
    if (baseUrl.protocol !== 'https:') {
        throw new Error(`Download base URL must be https, got "${publicBase}"`);
    }
    const iosUrl = normalizeHttpsUrl(options.iosAppStoreUrl, 'IOS_APP_STORE_URL');
    const playUrl = normalizeHttpsUrl(options.googlePlayUrl, 'SHURIKO_GOOGLE_PLAY_URL');
    googlePlayUrl = playUrl;
    const channel = releaseChannel(version);
    const prefix = `v${version}`;
    const planned = await planAssets(options.assetsDir, version);
    const storeBody = encodeJson({
        label: 'App Store',
        primary_url: iosUrl,
        fallback_url: null,
        sha256: null,
        bytes: null,
        direct: false,
    });
    const storeHash = createHash('sha256').update(storeBody).digest('hex');
    const storePath = 'ios/store.json';

    for (const file of planned) {
        if (file.assumedArch) {
            console.log(
                `No architecture in ${file.sourceName}; publishing ${file.path} from the current runner default.`,
            );
        }
        const key = `${prefix}/${file.path}`;
        console.log(`Uploading ${key}`);
        await store.putFile(key, file.sourcePath, binaryMeta(file));
    }
    console.log(`Uploading ${prefix}/${storePath}`);
    await store.putBytes(`${prefix}/${storePath}`, storeBody, {
        contentType: 'application/json; charset=utf-8',
        cacheControl: 'public, max-age=60',
    });

    const partial = buildPartialDoc({
        version,
        channel,
        publishedAt: formatPublishedAt(options.now ?? new Date()),
        repository,
        publicBase,
        prefix,
        iosUrl,
        playUrl,
        files: planned,
        storeFile: {
            path: storePath,
            sha256: storeHash,
            bytes: storeBody.length,
            url: publicObjectUrl(publicBase, `${prefix}/${storePath}`),
        },
    });

    const sleep =
        options.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
    const maxAttempts = options.maxAttempts ?? 6;
    let conditional = true;
    let lastError: unknown;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
            return await writeIndexes({
                store,
                prefix,
                channel,
                partial,
                conditional,
            });
        } catch (error) {
            lastError = error;
            if (error instanceof S3ConditionalWriteUnsupported && conditional) {
                conditional = false;
                console.log(
                    'Object storage rejected conditional writes; retrying the index update without ETag checks.',
                );
                continue;
            }
            if (!(error instanceof S3PreconditionFailed) || attempt === maxAttempts) break;
            console.log(
                `Release index changed while uploading (attempt ${attempt}); merging and retrying.`,
            );
            await sleep(250 * attempt);
        }
    }
    throw lastError instanceof Error ? lastError : new Error('Could not update the release index');
}

export class AwsCliS3Store implements S3Store {
    private readonly env: Record<string, string>;

    constructor(
        private readonly options: {
            bucket: string;
            endpoint: string;
            accessKeyId: string;
            secretAccessKey: string;
            region: string;
        },
    ) {
        const dir = mkdtempSync(join(tmpdir(), 'shuriko-s3-'));
        writeFileSync(
            join(dir, 'config'),
            `[default]\nregion = ${options.region}\ns3 =\n    addressing_style = path\n`,
        );
        const env: Record<string, string> = {};
        for (const [key, value] of Object.entries(process.env)) {
            if (typeof value === 'string') env[key] = value;
        }
        env.AWS_ACCESS_KEY_ID = options.accessKeyId;
        env.AWS_SECRET_ACCESS_KEY = options.secretAccessKey;
        env.AWS_DEFAULT_REGION = options.region;
        env.AWS_REGION = options.region;
        env.AWS_CONFIG_FILE = join(dir, 'config');
        env.AWS_PAGER = '';
        env.AWS_REQUEST_CHECKSUM_CALCULATION = 'when_required';
        env.AWS_RESPONSE_CHECKSUM_VALIDATION = 'when_required';
        this.env = env;
    }

    async get(key: string): Promise<S3Object | null> {
        const dir = mkdtempSync(join(tmpdir(), 'shuriko-s3-get-'));
        const out = join(dir, 'object');
        try {
            const result = this.aws([
                's3api',
                'get-object',
                '--bucket',
                this.options.bucket,
                '--key',
                key,
                '--endpoint-url',
                this.options.endpoint,
                out,
            ]);
            if (result.status !== 0) {
                if (isMissingObject(result.stderr)) return null;
                throw new Error(
                    `Could not read s3://${this.options.bucket}/${key}: ${result.stderr.trim()}`,
                );
            }
            const meta = JSON.parse(result.stdout) as { ETag?: string };
            if (!meta.ETag) {
                throw new Error(`get-object ${key} did not return an ETag`);
            }
            return { body: readFileSync(out), etag: meta.ETag };
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    }

    async putFile(key: string, filePath: string, meta: S3PutMeta): Promise<void> {
        this.putPath(key, filePath, meta);
    }

    async putBytes(key: string, body: Uint8Array, meta: S3PutMeta): Promise<void> {
        const dir = mkdtempSync(join(tmpdir(), 'shuriko-s3-put-'));
        const out = join(dir, 'body');
        try {
            writeFileSync(out, body);
            this.putPath(key, out, meta);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    }

    private putPath(key: string, filePath: string, meta: S3PutMeta): void {
        const args = [
            's3api',
            'put-object',
            '--bucket',
            this.options.bucket,
            '--key',
            key,
            '--body',
            filePath,
            '--content-type',
            meta.contentType,
            '--cache-control',
            meta.cacheControl,
            '--endpoint-url',
            this.options.endpoint,
        ];
        if (meta.contentDisposition) {
            args.push('--content-disposition', meta.contentDisposition);
        }
        if (meta.ifMatch) args.push('--if-match', quoteEtag(meta.ifMatch));
        if (meta.ifNoneMatch) args.push('--if-none-match', meta.ifNoneMatch);
        const result = this.aws(args);
        if (result.status === 0) return;
        const detail = result.stderr.trim() || `aws put-object exited ${result.status}`;
        if (isConditionalUnsupported(detail)) throw new S3ConditionalWriteUnsupported(detail);
        if (isPrecondition(detail)) throw new S3PreconditionFailed(detail);
        throw new Error(`Could not write s3://${this.options.bucket}/${key}: ${detail}`);
    }

    private aws(args: string[]): { status: number; stdout: string; stderr: string } {
        const proc = Bun.spawnSync(['aws', ...args], {
            env: this.env,
            stdout: 'pipe',
            stderr: 'pipe',
        });
        return {
            status: proc.exitCode ?? 1,
            stdout: decoder.decode(proc.stdout),
            stderr: decoder.decode(proc.stderr),
        };
    }
}

function classified(
    filename: string,
    _version: string,
    platform: ClassifiedFile['platform'],
    kind: ClassifiedFile['kind'],
    path: string,
    arch: string | null,
    assumedArch: boolean,
): ClassifiedFile {
    return {
        sourceName: filename,
        sourcePath: '',
        path,
        platform,
        kind,
        arch,
        assumedArch,
    };
}

function archToken(filename: string): string | null {
    const lower = filename.toLowerCase();
    if (lower.includes('aarch64')) return 'aarch64';
    if (lower.includes('arm64')) return 'arm64';
    if (lower.includes('x86_64')) return 'x86_64';
    if (lower.includes('amd64')) return 'amd64';
    if (lower.includes('x64')) return 'x64';
    return null;
}

async function planAssets(assetsDir: string, version: string): Promise<PlannedUpload[]> {
    let names: string[];
    try {
        names = readdirSync(assetsDir);
    } catch {
        throw new Error(`Assets directory "${assetsDir}" could not be read`);
    }
    const planned: PlannedUpload[] = [];
    const seen = new Set<string>();
    for (const name of names) {
        const sourcePath = join(assetsDir, name);
        if (!statSync(sourcePath).isFile()) continue;
        const classifiedFile = classifyReleaseFile(name, version);
        if (classifiedFile === 'ignore') continue;
        if (seen.has(classifiedFile.path)) {
            throw new Error(`Both release files would be published as ${classifiedFile.path}`);
        }
        seen.add(classifiedFile.path);
        planned.push({
            ...classifiedFile,
            sourcePath,
            sha256: await sha256File(sourcePath),
            bytes: statSync(sourcePath).size,
        });
    }
    if (planned.length === 0) {
        throw new Error(`No release packages found in ${assetsDir}`);
    }
    return planned;
}

function buildPartialDoc(input: {
    version: string;
    channel: ReleaseChannel;
    publishedAt: string;
    repository: string;
    publicBase: string;
    prefix: string;
    iosUrl: string | null;
    playUrl: string | null;
    files: PlannedUpload[];
    storeFile: ReleaseFile;
}): ReleaseDoc {
    const downloads: ReleaseDoc['downloads'] = {
        ios: [
            {
                label: 'App Store',
                primaryUrl: input.iosUrl,
                fallbackUrl: null,
                sha256: null,
                bytes: null,
                direct: false,
            },
        ],
    };
    // App Bundles are Play Console upload artifacts: publish and checksum them,
    // but never list them as site downloads.
    const android = sortPackages(
        input.files
            .filter((file) => file.platform === 'android' && file.kind !== 'aab')
            .map((file) => packageDownload(input, file)),
    );
    const linux = sortPackages(
        input.files
            .filter((file) => file.platform === 'linux')
            .map((file) => packageDownload(input, file)),
    );
    const macos = sortPackages(
        input.files
            .filter((file) => file.platform === 'macos')
            .map((file) => packageDownload(input, file)),
    );
    const windows = sortPackages(
        input.files
            .filter((file) => file.platform === 'windows')
            .map((file) => packageDownload(input, file)),
    );
    if (android.length > 0) downloads.android = android;
    if (linux.length > 0) downloads.linux = linux;
    if (macos.length > 0) downloads.macos = macos;
    if (windows.length > 0) downloads.windows = windows;
    const files = [...input.files, input.storeFile]
        .map((file) => ({
            path: file.path,
            sha256: file.sha256,
            bytes: file.bytes,
            url: publicObjectUrl(input.publicBase, `${input.prefix}/${file.path}`),
        }))
        .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    return {
        version: input.version,
        channel: input.channel,
        publishedAt: input.publishedAt,
        downloads,
        files,
    };
}

function packageDownload(
    input: { repository: string; publicBase: string; prefix: string; playUrl: string | null },
    file: PlannedUpload,
): ReleaseDownload {
    const url = publicObjectUrl(input.publicBase, `${input.prefix}/${file.path}`);
    const download: ReleaseDownload = {
        label: packageLabel(file),
        primaryUrl: file.platform === 'android' ? input.playUrl : url,
        fallbackUrl: githubReleaseUrl(input.repository, input.prefix.slice(1), file.sourceName),
        sha256: file.sha256,
        bytes: file.bytes,
        direct: true,
    };
    if (file.platform === 'android') download.directUrl = url;
    return download;
}

function packageLabel(file: PlannedUpload): string {
    switch (file.kind) {
        case 'apk':
            return 'Android APK';
        case 'aab':
            return 'Android App Bundle';
        case 'appimage':
            return file.arch && file.arch !== 'x86_64'
                ? `Linux (AppImage, ${file.arch})`
                : 'Linux (AppImage)';
        case 'deb':
            return 'Linux (deb)';
        case 'rpm':
            return 'Linux (rpm)';
        case 'exe':
            return 'Windows (x64)';
        case 'msi':
            return 'Windows (MSI)';
        case 'dmg':
            return file.arch === 'x64' ? 'macOS (Intel)' : 'macOS (Apple Silicon)';
    }
}

function mergePackageList(
    base: ReleaseDownload[] | undefined,
    incoming: ReleaseDownload[],
): ReleaseDownload[] {
    const merged = new Map<string, ReleaseDownload>();
    for (const item of base ?? []) merged.set(packageIdentity(item), item);
    for (const item of incoming) merged.set(packageIdentity(item), item);
    return visibleDownloads([...merged.values()]);
}

/** Play upload artifacts and dead Play listing links never reach the download page. */
function visibleDownloads(items: ReleaseDownload[]): ReleaseDownload[] {
    return items.flatMap((item) => {
        const target = item.directUrl ?? item.primaryUrl ?? '';
        if (target.toLowerCase().endsWith('.aab')) return [];
        const primary = item.primaryUrl;
        if (primary && primary.includes('play.google.com') && !googlePlayUrl) {
            return [{ ...item, primaryUrl: item.directUrl ?? null }];
        }
        return [item];
    });
}

function packageIdentity(item: ReleaseDownload): string {
    return item.directUrl ?? item.primaryUrl ?? item.label;
}

function sortPackages<T extends ReleaseDownload>(items: T[]): T[] {
    return [...items].sort(
        (a, b) => packageRank(a) - packageRank(b) || a.label.localeCompare(b.label),
    );
}

function packageRank(item: ReleaseDownload): number {
    const url = item.directUrl ?? item.primaryUrl ?? '';
    if (url.endsWith('.apk')) return 0;
    if (url.endsWith('.aab')) return 1;
    if (url.endsWith('.AppImage')) return 2;
    if (url.endsWith('.deb')) return 3;
    if (url.endsWith('.rpm')) return 4;
    if (url.includes('-arm64.dmg')) return 5;
    if (url.includes('-x64.dmg')) return 6;
    if (url.endsWith('-setup.exe') || url.endsWith('.exe')) return 7;
    if (url.endsWith('.msi')) return 8;
    return 9;
}

function serializeDownload(item: ReleaseDownload): Record<string, unknown> {
    const entry: Record<string, unknown> = {
        label: item.label,
        primary_url: item.primaryUrl,
    };
    if (item.direct && item.directUrl) entry.direct_url = item.directUrl;
    entry.fallback_url = item.fallbackUrl;
    entry.sha256 = item.sha256;
    entry.bytes = item.bytes;
    entry.direct = item.direct;
    return entry;
}

async function writeIndexes(input: {
    store: S3Store;
    prefix: string;
    channel: ReleaseChannel;
    partial: ReleaseDoc;
    conditional: boolean;
}): Promise<ReleaseDoc> {
    const manifestKey = `${input.prefix}/manifest.json`;
    const sumsKey = `${input.prefix}/SHA256SUMS.txt`;
    const latestKey = 'releases.json';
    const channelKey = `channels/${input.channel}.json`;
    const [manifest, sums, latest, channelDoc] = await Promise.all([
        readDoc(input.store, manifestKey),
        readText(input.store, sumsKey),
        readDoc(input.store, latestKey),
        readDoc(input.store, channelKey),
    ]);

    let versionDoc = mergeReleaseDocs(manifest?.doc ?? null, input.partial);
    if (latest?.doc.version === input.partial.version) {
        versionDoc = mergeReleaseDocs(versionDoc, latest.doc);
    }
    if (channelDoc?.doc.version === input.partial.version) {
        versionDoc = mergeReleaseDocs(versionDoc, channelDoc.doc);
    }

    const sumsBody = encoder.encode(
        mergeChecksumText(
            sums?.text ?? null,
            versionDoc.files.map((file) => ({ path: file.path, sha256: file.sha256 })),
        ),
    );
    await putJson(
        input.store,
        sumsKey,
        sumsBody,
        'text/plain; charset=utf-8',
        sums?.etag,
        input.conditional,
    );
    await putJson(
        input.store,
        manifestKey,
        encoder.encode(serializeRelease(versionDoc, true)),
        'application/json; charset=utf-8',
        manifest?.etag,
        input.conditional,
    );

    if (shouldUpdateLatest(latest?.doc ?? null, versionDoc)) {
        const body = mergeReleaseDocs(
            latest?.doc.version === versionDoc.version ? latest.doc : null,
            versionDoc,
        );
        await putJson(
            input.store,
            latestKey,
            encoder.encode(serializeRelease(body, false)),
            'application/json; charset=utf-8',
            latest?.etag,
            input.conditional,
        );
    } else {
        console.log(`Keeping releases.json at ${latest?.doc.version}.`);
    }

    if (shouldUpdatePointer(channelDoc?.doc ?? null, versionDoc)) {
        const body = mergeReleaseDocs(
            channelDoc?.doc.version === versionDoc.version ? channelDoc.doc : null,
            versionDoc,
        );
        await putJson(
            input.store,
            channelKey,
            encoder.encode(serializeRelease(body, false)),
            'application/json; charset=utf-8',
            channelDoc?.etag,
            input.conditional,
        );
    } else {
        console.log(`Keeping ${channelKey} at ${channelDoc?.doc.version}.`);
    }
    console.log(`Published ${input.prefix} (${input.channel}).`);
    return versionDoc;
}

async function readDoc(
    store: S3Store,
    key: string,
): Promise<{ doc: ReleaseDoc; etag: string } | null> {
    const object = await store.get(key);
    if (!object) return null;
    return { doc: parseReleaseDoc(decoder.decode(object.body), key), etag: object.etag };
}

async function readText(
    store: S3Store,
    key: string,
): Promise<{ text: string; etag: string } | null> {
    const object = await store.get(key);
    if (!object) return null;
    return { text: decoder.decode(object.body), etag: object.etag };
}

async function putJson(
    store: S3Store,
    key: string,
    body: Uint8Array,
    contentType: string,
    etag: string | undefined,
    conditional: boolean,
): Promise<void> {
    await store.putBytes(key, body, {
        contentType,
        cacheControl: 'public, max-age=60',
        ifMatch: conditional && etag ? etag : undefined,
        ifNoneMatch: conditional && !etag ? '*' : undefined,
    });
}

function binaryMeta(file: PlannedUpload): S3PutMeta {
    return {
        contentType: contentType(file.kind),
        cacheControl: 'public, max-age=31536000, immutable',
        contentDisposition: `attachment; filename="${basename(file.path)}"`,
    };
}

function contentType(kind: PlannedUpload['kind']): string {
    switch (kind) {
        case 'apk':
            return 'application/vnd.android.package-archive';
        case 'dmg':
            return 'application/x-apple-diskimage';
        case 'exe':
            return 'application/vnd.microsoft.portable-executable';
        case 'msi':
            return 'application/x-msi';
        case 'deb':
            return 'application/vnd.debian.binary-package';
        case 'rpm':
            return 'application/x-rpm';
        case 'appimage':
            return 'application/vnd.appimage';
        default:
            return 'application/octet-stream';
    }
}

function parseDownloadList(value: unknown, label: string): ReleaseDownload[] {
    if (Array.isArray(value)) {
        return sortPackages(value.map((item, index) => parseDownload(item, `${label}[${index}]`)));
    }
    return [parseDownload(value, label)];
}

function parseDownload(value: unknown, label: string): ReleaseDownload {
    if (!value || typeof value !== 'object') throw new Error(`${label} is not an object`);
    const item = value as Record<string, unknown>;
    if (typeof item.label !== 'string') throw new Error(`${label} is missing label`);
    if (typeof item.direct !== 'boolean') throw new Error(`${label} is missing direct`);
    return {
        label: item.label,
        primaryUrl: nullableString(item.primary_url, `${label}.primary_url`),
        directUrl: typeof item.direct_url === 'string' ? item.direct_url : undefined,
        fallbackUrl: nullableString(item.fallback_url, `${label}.fallback_url`),
        sha256: nullableString(item.sha256, `${label}.sha256`),
        bytes: nullableNumber(item.bytes, `${label}.bytes`),
        direct: item.direct,
    };
}

function parseFiles(value: unknown, key: string): ReleaseFile[] {
    if (value === undefined) return [];
    if (!Array.isArray(value)) throw new Error(`${key} files is not an array`);
    return value.map((item, index) => {
        if (!item || typeof item !== 'object')
            throw new Error(`${key} files[${index}] is not an object`);
        const file = item as Record<string, unknown>;
        if (
            typeof file.path !== 'string' ||
            typeof file.sha256 !== 'string' ||
            typeof file.url !== 'string'
        ) {
            throw new Error(`${key} files[${index}] is missing path, sha256, or url`);
        }
        if (typeof file.bytes !== 'number')
            throw new Error(`${key} files[${index}] is missing bytes`);
        return { path: file.path, sha256: file.sha256, bytes: file.bytes, url: file.url };
    });
}

function nullableString(value: unknown, label: string): string | null {
    if (value === null) return null;
    if (typeof value === 'string') return value;
    throw new Error(`${label} must be a string or null`);
}

function nullableNumber(value: unknown, label: string): number | null {
    if (value === null) return null;
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    throw new Error(`${label} must be a number or null`);
}

function normalizeHttpsUrl(raw: string | null | undefined, name: string): string | null {
    const value = raw?.trim() ?? '';
    if (!value) return null;
    let url: URL;
    try {
        url = new URL(value);
    } catch {
        throw new Error(`${name} must be an https URL`);
    }
    if (url.protocol !== 'https:') throw new Error(`${name} must be an https URL`);
    return url.toString();
}

function parseVersionParts(version: string): {
    major: number;
    minor: number;
    patch: number;
    pre?: string;
} {
    const match = VERSION_PATTERN.exec(version);
    if (!match) throw new Error(`Version "${version}" must look like 1.4.0 or 1.4.0-rc.1`);
    return {
        major: Number(match[1]),
        minor: Number(match[2]),
        patch: Number(match[3]),
        pre: match[4],
    };
}

function encodeJson(value: unknown): Uint8Array {
    return encoder.encode(`${JSON.stringify(value, null, 2)}\n`);
}

function isMissingObject(stderr: string): boolean {
    return /NotFound|NoSuchKey|404|Not Found|does not exist/i.test(stderr);
}

function isPrecondition(stderr: string): boolean {
    return /PreconditionFailed|412|ConditionalRequestConflict/i.test(stderr);
}

function isConditionalUnsupported(stderr: string): boolean {
    return /Unknown options|Invalid choice|NotImplemented|not implemented/i.test(stderr);
}

async function sha256File(path: string): Promise<string> {
    const hash = createHash('sha256');
    const stream = createReadStream(path);
    for await (const chunk of stream) hash.update(chunk);
    return hash.digest('hex');
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** Set per publish run: the Play listing URL, or null while the listing is dead. */
let googlePlayUrl: string | null = null;

if (import.meta.main) {
    const version = process.env.RELEASE_VERSION?.trim() ?? '';
    const assetsDir = process.env.ASSETS_DIR?.trim() ?? '';
    const repository = process.env.GITHUB_REPOSITORY?.trim() ?? '';
    const endpoint = process.env.S3_ENDPOINT?.trim() ?? '';
    const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim() ?? '';
    const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim() ?? '';
    const bucket = process.env.S3_BUCKET?.trim() ?? '';
    const missing = [
        ['RELEASE_VERSION', version],
        ['ASSETS_DIR', assetsDir],
        ['GITHUB_REPOSITORY', repository],
        ['S3_ENDPOINT', endpoint],
        ['S3_ACCESS_KEY_ID', accessKeyId],
        ['S3_SECRET_ACCESS_KEY', secretAccessKey],
        ['S3_BUCKET', bucket],
    ].filter(([, value]) => !value);
    if (missing.length > 0) {
        console.error(`Missing ${missing.map(([name]) => name).join(', ')}.`);
        process.exit(1);
    }
    let endpointUrl: URL;
    try {
        endpointUrl = new URL(endpoint);
    } catch {
        console.error(
            'S3_ENDPOINT must be an https URL, for example the Cloudflare R2 S3 endpoint.',
        );
        process.exit(1);
    }
    if (endpointUrl.protocol !== 'https:') {
        console.error('S3_ENDPOINT must be an https URL.');
        process.exit(1);
    }
    if (!Bun.which('aws')) {
        console.error('The AWS CLI is required on the runner to publish to S3.');
        process.exit(1);
    }
    const store = new AwsCliS3Store({
        bucket,
        endpoint,
        accessKeyId,
        secretAccessKey,
        region: resolveS3Region(endpoint, process.env.S3_REGION),
    });
    await publishS3Release(
        {
            version,
            assetsDir,
            repository,
            publicBase: process.env.PUBLIC_DOWNLOAD_BASE,
            iosAppStoreUrl: process.env.IOS_APP_STORE_URL,
            googlePlayUrl: process.env.SHURIKO_GOOGLE_PLAY_URL,
        },
        store,
    );
}
