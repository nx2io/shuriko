import { describe, expect, spyOn, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveChocolateyBin, resolveWindowsWixBinDir, windowsPackager } from './windows';

describe('package-desktop platforms/windows', () => {
    test('resolveChocolateyBin discovers choco via PATH or ChocolateyInstall', () => {
        const dir = mkdtempSync(join(tmpdir(), 'shuriko-win-choco-'));
        const prevChoco = process.env.ChocolateyInstall;
        const whichSpy = spyOn(Bun, 'which').mockReturnValue(null);
        try {
            const binDir = join(dir, 'bin');
            mkdirSync(binDir, { recursive: true });
            const chocoExe = join(binDir, 'choco.exe');
            writeFileSync(chocoExe, '', 'utf8');
            process.env.ChocolateyInstall = dir;
            expect(resolveChocolateyBin()).toBe(chocoExe);
        } finally {
            whichSpy.mockRestore();
            if (prevChoco === undefined) delete process.env.ChocolateyInstall;
            else process.env.ChocolateyInstall = prevChoco;
            rmSync(dir, { recursive: true, force: true });
        }
    });

    test('resolveWindowsWixBinDir discovers candle/light via WIX env or PATH', () => {
        const dir = mkdtempSync(join(tmpdir(), 'shuriko-win-wix-'));
        const prevWix = process.env.WIX;
        const whichSpy = spyOn(Bun, 'which').mockReturnValue(null);
        try {
            const wixBin = join(dir, 'bin');
            mkdirSync(wixBin, { recursive: true });
            writeFileSync(join(wixBin, 'candle.exe'), '', 'utf8');
            writeFileSync(join(wixBin, 'light.exe'), '', 'utf8');
            process.env.WIX = dir;
            expect(resolveWindowsWixBinDir()).toBe(wixBin);
        } finally {
            whichSpy.mockRestore();
            if (prevWix === undefined) delete process.env.WIX;
            else process.env.WIX = prevWix;
            rmSync(dir, { recursive: true, force: true });
        }
    });

    test('prepare fails when JDK or WiX are missing and autoInstall is false, and sets PATH when WiX is found via WIX env', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'shuriko-win-prep-'));
        const prevWix = process.env.WIX;
        const prevJavaHome = process.env.JAVA_HOME;
        const whichSpy = spyOn(Bun, 'which').mockReturnValue(null);
        try {
            delete process.env.WIX;
            await expect(
                windowsPackager.prepare({
                    formats: ['exe', 'msi'],
                    desktopJdk: null,
                    autoInstall: false,
                    dryRun: false,
                }),
            ).rejects.toThrow('Missing required Windows packaging tools');

            const wixBin = join(dir, 'wix', 'bin');
            mkdirSync(wixBin, { recursive: true });
            writeFileSync(join(wixBin, 'candle.exe'), '', 'utf8');
            writeFileSync(join(wixBin, 'light.exe'), '', 'utf8');
            process.env.WIX = join(dir, 'wix');
            delete process.env.JAVA_HOME;

            const prepared = await windowsPackager.prepare({
                formats: ['exe'],
                desktopJdk: { home: 'C:\\jdk-21', major: 21 },
                autoInstall: false,
                dryRun: false,
            });
            expect(prepared.gradleEnv.JAVA_HOME).toBe('C:\\jdk-21');
            expect(prepared.gradleEnv.PATH).toContain(`${wixBin};`);
        } finally {
            whichSpy.mockRestore();
            if (prevWix === undefined) delete process.env.WIX;
            else process.env.WIX = prevWix;
            if (prevJavaHome === undefined) delete process.env.JAVA_HOME;
            else process.env.JAVA_HOME = prevJavaHome;
            rmSync(dir, { recursive: true, force: true });
        }
    });

    test('buildFormat rejects appimage and supports exe/msi in dryRun mode', async () => {
        const logSpy = spyOn(console, 'log').mockImplementation(() => {});
        try {
            await expect(
                windowsPackager.buildFormat({
                    format: 'appimage',
                    gradleCmd: ['cmd.exe', '/c', 'gradlew.bat'],
                    desktopJdk: null,
                    gradleEnv: {},
                    metadata: {
                        packageName: 'ShurikoVPN',
                        packageVersion: '2.0.0',
                        mainClass: 'dev.shuriko.vpn.desktop.MainKt',
                    },
                    outDir: '/tmp/out',
                    release: false,
                    dryRun: true,
                }),
            ).rejects.toThrow('AppImage is a Linux-only format.');

            const msiOut = await windowsPackager.buildFormat({
                format: 'msi',
                gradleCmd: ['cmd.exe', '/c', 'gradlew.bat'],
                desktopJdk: { home: 'C:\\jdk-21', major: 21 },
                gradleEnv: {},
                metadata: {
                    packageName: 'ShurikoVPN',
                    packageVersion: '2.0.0',
                    mainClass: 'dev.shuriko.vpn.desktop.MainKt',
                },
                outDir: '/tmp/out',
                release: false,
                dryRun: true,
            });
            expect(msiOut).toEqual(['/tmp/out/<generated>.msi']);
        } finally {
            logSpy.mockRestore();
        }
    });
});
