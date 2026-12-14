import { describe, expect, spyOn, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildLinuxInstallCommands, detectLinuxPackageManager, linuxPackager } from './linux';

describe('package-desktop platforms/linux', () => {
    test('detects Linux package managers and builds install commands', () => {
        expect(detectLinuxPackageManager((b) => (b === 'pacman' ? '/usr/bin/pacman' : null))).toBe(
            'pacman',
        );
        expect(
            detectLinuxPackageManager((b) => (b === 'apt-get' ? '/usr/bin/apt-get' : null)),
        ).toBe('apt');
        expect(detectLinuxPackageManager((b) => (b === 'dnf' ? '/usr/bin/dnf' : null))).toBe('dnf');
        expect(detectLinuxPackageManager((b) => (b === 'zypper' ? '/usr/bin/zypper' : null))).toBe(
            'zypper',
        );
        expect(detectLinuxPackageManager((b) => (b === 'apk' ? '/sbin/apk' : null))).toBe('apk');
        expect(detectLinuxPackageManager(() => null)).toBeNull();

        expect(
            buildLinuxInstallCommands('pacman', ['binutils', 'rpm-tools', 'binutils'], false),
        ).toEqual([['sudo', 'pacman', '-S', '--noconfirm', '--needed', 'binutils', 'rpm-tools']]);
        expect(buildLinuxInstallCommands('apt', ['binutils', 'dpkg'], true)).toEqual([
            ['apt-get', 'update'],
            ['apt-get', 'install', '-y', 'binutils', 'dpkg'],
        ]);
        expect(buildLinuxInstallCommands('dnf', ['rpm-build'], false)).toEqual([
            ['sudo', 'dnf', 'install', '-y', 'rpm-build'],
        ]);
        expect(buildLinuxInstallCommands('zypper', ['dpkg'], true)).toEqual([
            ['zypper', '--non-interactive', 'install', 'dpkg'],
        ]);
        expect(buildLinuxInstallCommands('apk', ['fakeroot'], false)).toEqual([
            ['sudo', 'apk', 'add', 'fakeroot'],
        ]);
        expect(buildLinuxInstallCommands('apt', [], true)).toEqual([]);
    });

    test('prepare fails loudly when required tools are missing and autoInstall is disabled', async () => {
        const whichSpy = spyOn(Bun, 'which').mockReturnValue(null);
        try {
            await expect(
                linuxPackager.prepare({
                    formats: ['deb', 'rpm'],
                    desktopJdk: null,
                    autoInstall: false,
                    dryRun: false,
                }),
            ).rejects.toThrow('Missing required Linux packaging tools');
        } finally {
            whichSpy.mockRestore();
        }
    });

    test('prepare warns on JDK 21 for deb/rpm and succeeds in dryRun', async () => {
        const whichSpy = spyOn(Bun, 'which').mockImplementation((bin) => `/usr/bin/${bin}`);
        const warnSpy = spyOn(console, 'warn').mockImplementation(() => {});
        try {
            const res = await linuxPackager.prepare({
                formats: ['deb'],
                desktopJdk: { home: '/opt/jdk-21', major: 21 },
                autoInstall: false,
                dryRun: false,
            });
            expect(res.desktopJdk).toEqual({ home: '/opt/jdk-21', major: 21 });
            expect(warnSpy).toHaveBeenCalledTimes(1);
            expect(String(warnSpy.mock.calls[0]?.[0] ?? '')).toContain('JDK 21');
        } finally {
            warnSpy.mockRestore();
            whichSpy.mockRestore();
        }
    });

    test('buildFormat supports deb, rpm, and appimage in dryRun mode', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'shuriko-linux-pkg-'));
        const prevTool = process.env.APPIMAGETOOL;
        const logSpy = spyOn(console, 'log').mockImplementation(() => {});
        try {
            const fakeTool = join(dir, 'appimagetool-x86_64.AppImage');
            writeFileSync(fakeTool, '', 'utf8');
            process.env.APPIMAGETOOL = fakeTool;

            const appImageOut = await linuxPackager.buildFormat({
                format: 'appimage',
                gradleCmd: ['sh', './gradlew'],
                desktopJdk: { home: '/opt/jdk-22', major: 22 },
                gradleEnv: {},
                metadata: {
                    packageName: 'ShurikoVPN',
                    packageVersion: '2.0.0',
                    mainClass: 'dev.shuriko.vpn.desktop.MainKt',
                },
                outDir: dir,
                release: false,
                dryRun: true,
            });
            expect(appImageOut[0]).toStartWith(join(dir, 'ShurikoVPN-2.0.0-'));
            expect(appImageOut[0]).toEndWith('.AppImage');

            const debOut = await linuxPackager.buildFormat({
                format: 'deb',
                gradleCmd: ['sh', './gradlew'],
                desktopJdk: { home: '/opt/jdk-22', major: 22 },
                gradleEnv: {},
                metadata: {
                    packageName: 'ShurikoVPN',
                    packageVersion: '2.0.0',
                    mainClass: 'dev.shuriko.vpn.desktop.MainKt',
                },
                outDir: dir,
                release: true,
                dryRun: true,
            });
            expect(debOut).toEqual([join(dir, '<generated>.deb')]);
        } finally {
            logSpy.mockRestore();
            if (prevTool === undefined) delete process.env.APPIMAGETOOL;
            else process.env.APPIMAGETOOL = prevTool;
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
