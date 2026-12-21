import { describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import {
    ALL_FORMATS,
    APPIMAGE_RUNTIME_MODULES,
    DESKTOP_BUILD_GRADLE,
    detectHostOs,
    FORMAT_REQUIRED_OS,
    HOST_DEFAULT_FORMATS,
    readDesktopMetadata,
} from './config';

describe('package-desktop config', () => {
    test('maps every package format to its required OS and host defaults', () => {
        expect(ALL_FORMATS).toEqual(['appimage', 'deb', 'rpm', 'exe', 'msi', 'dmg']);
        expect(HOST_DEFAULT_FORMATS.linux).toEqual(['deb', 'rpm', 'appimage']);
        expect(HOST_DEFAULT_FORMATS.windows).toEqual(['exe', 'msi']);
        expect(HOST_DEFAULT_FORMATS.macos).toEqual(['dmg']);

        for (const fmt of ALL_FORMATS) {
            const os = FORMAT_REQUIRED_OS[fmt];
            expect(HOST_DEFAULT_FORMATS[os]).toContain(fmt);
        }

        expect(APPIMAGE_RUNTIME_MODULES).toContain('java.base');
        expect(APPIMAGE_RUNTIME_MODULES).toContain('java.net.http');
        expect(APPIMAGE_RUNTIME_MODULES).toContain('jdk.crypto.ec');
    });

    test('detectHostOs maps linux, win32, darwin and rejects unsupported platforms', () => {
        expect(detectHostOs('linux')).toBe('linux');
        expect(detectHostOs('win32')).toBe('windows');
        expect(detectHostOs('darwin')).toBe('macos');
        expect(() => detectHostOs('freebsd')).toThrow('Unsupported operating system: freebsd');
    });

    test('readDesktopMetadata parses package metadata from clients/desktop/build.gradle.kts', () => {
        expect(existsSync(DESKTOP_BUILD_GRADLE)).toBe(true);
        const meta = readDesktopMetadata();
        expect(meta.packageName).toBe('ShurikoVPN');
        expect(meta.packageVersion).toMatch(/^\d+\.\d+\.\d+/);
        expect(meta.mainClass).toBe('dev.shuriko.vpn.desktop.MainKt');
    });

    test('readDesktopMetadata prefers a numeric PACKAGE_VERSION from the environment', () => {
        const previous = process.env.PACKAGE_VERSION;
        process.env.PACKAGE_VERSION = '9.8.7';
        try {
            expect(readDesktopMetadata().packageVersion).toBe('9.8.7');
        } finally {
            if (previous === undefined) delete process.env.PACKAGE_VERSION;
            else process.env.PACKAGE_VERSION = previous;
        }
    });
});
