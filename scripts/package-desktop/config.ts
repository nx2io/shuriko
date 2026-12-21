import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { DesktopMetadata, HostOs, PackageFormat } from './types';

export const ALL_FORMATS: readonly PackageFormat[] = [
    'appimage',
    'deb',
    'rpm',
    'exe',
    'msi',
    'dmg',
];

export const HOST_DEFAULT_FORMATS: Record<HostOs, PackageFormat[]> = {
    linux: ['deb', 'rpm', 'appimage'],
    windows: ['exe', 'msi'],
    macos: ['dmg'],
};

export const FORMAT_REQUIRED_OS: Record<PackageFormat, HostOs> = {
    appimage: 'linux',
    deb: 'linux',
    rpm: 'linux',
    exe: 'windows',
    msi: 'windows',
    dmg: 'macos',
};

export const APPIMAGE_RUNTIME_MODULES = [
    'java.base',
    'java.desktop',
    'java.logging',
    'java.management',
    'java.naming',
    'java.net.http',
    'java.prefs',
    'java.xml',
    'jdk.charsets',
    'jdk.crypto.ec',
    'jdk.unsupported',
];

export const REPO_ROOT = resolve(import.meta.dir, '..', '..');
export const CLIENTS_DIR = join(REPO_ROOT, 'clients');
export const DESKTOP_BUILD_GRADLE = join(CLIENTS_DIR, 'desktop', 'build.gradle.kts');
export const ICON_PNG_SOURCE = join(
    CLIENTS_DIR,
    'desktop',
    'src',
    'main',
    'resources',
    'icons',
    'shuriko-app-icon.png',
);
export const APPIMAGE_TOOL_CACHE_DIR = join(REPO_ROOT, '.cache', 'appimagetool');
export const WIX_CACHE_DIR = join(REPO_ROOT, '.cache', 'wix314');

export function detectHostOs(platform: NodeJS.Platform = process.platform): HostOs {
    switch (platform) {
        case 'linux':
            return 'linux';
        case 'win32':
            return 'windows';
        case 'darwin':
            return 'macos';
        default:
            throw new Error(`Unsupported operating system: ${platform}`);
    }
}

export function readDesktopMetadata(): DesktopMetadata {
    const fallback: DesktopMetadata = {
        packageName: 'ShurikoVPN',
        packageVersion: '2.0.0',
        mainClass: 'dev.shuriko.vpn.desktop.MainKt',
    };
    if (!existsSync(DESKTOP_BUILD_GRADLE)) return fallback;
    const content = readFileSync(DESKTOP_BUILD_GRADLE, 'utf8');
    const nameMatch = content.match(/packageName\s*=\s*"([^"]+)"/);
    const versionMatch =
        content.match(/defaultPackageVersion\s*=\s*"([^"]+)"/) ??
        content.match(/packageVersion\s*=\s*"([^"]+)"/);
    const mainMatch = content.match(/mainClass\s*=\s*"([^"]+)"/);
    const envVersion = process.env.PACKAGE_VERSION?.trim();
    if (envVersion && !/^\d+\.\d+\.\d+$/.test(envVersion)) {
        throw new Error(
            `PACKAGE_VERSION must be MAJOR.MINOR.PATCH (jpackage accepts only numbers and dots), got "${envVersion}"`,
        );
    }
    return {
        packageName: nameMatch?.[1] ?? fallback.packageName,
        packageVersion: envVersion || versionMatch?.[1] || fallback.packageVersion,
        mainClass: mainMatch?.[1] ?? fallback.mainClass,
    };
}
