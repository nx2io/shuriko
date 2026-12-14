import { describe, expect, spyOn, test } from 'bun:test';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { macosPackager, resolveHomebrewBin } from './macos';

describe('package-desktop platforms/macos', () => {
    test('resolveHomebrewBin falls back to PATH when standard locations are absent', () => {
        const whichSpy = spyOn(Bun, 'which').mockImplementation((bin) =>
            bin === 'brew' ? '/custom/bin/brew' : null,
        );
        try {
            const resolved = resolveHomebrewBin();
            expect(resolved === null || typeof resolved === 'string').toBe(true);
            if (!resolved?.startsWith('/opt/homebrew') && !resolved?.startsWith('/usr/local')) {
                expect(resolved).toBe('/custom/bin/brew');
            }
        } finally {
            whichSpy.mockRestore();
        }
    });

    test('prepare fails when JDK or hdiutil are missing and autoInstall is false', async () => {
        const whichSpy = spyOn(Bun, 'which').mockReturnValue(null);
        try {
            await expect(
                macosPackager.prepare({
                    formats: ['dmg'],
                    desktopJdk: null,
                    autoInstall: false,
                    dryRun: false,
                }),
            ).rejects.toThrow('Missing required macOS packaging tools');
        } finally {
            whichSpy.mockRestore();
        }
    });

    test('prepare populates JAVA_HOME in gradleEnv when process JAVA_HOME is missing or invalid', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'shuriko-mac-jdk-'));
        const prevJavaHome = process.env.JAVA_HOME;
        const whichSpy = spyOn(Bun, 'which').mockImplementation((bin) =>
            bin === 'hdiutil' ? '/usr/bin/hdiutil' : null,
        );
        try {
            const jdkDir = join(dir, 'jdk');
            mkdirSync(join(jdkDir, 'bin'), { recursive: true });
            writeFileSync(join(jdkDir, 'bin', 'jlink'), '', 'utf8');
            writeFileSync(join(jdkDir, 'bin', 'jpackage'), '', 'utf8');
            chmodSync(join(jdkDir, 'bin', 'jlink'), 0o755);
            chmodSync(join(jdkDir, 'bin', 'jpackage'), 0o755);

            process.env.JAVA_HOME = join(dir, 'invalid');
            const res = await macosPackager.prepare({
                formats: ['dmg'],
                desktopJdk: { home: jdkDir, major: 21 },
                autoInstall: false,
                dryRun: false,
            });
            expect(res.desktopJdk?.home).toBe(jdkDir);
            expect(res.gradleEnv.JAVA_HOME).toBe(jdkDir);
        } finally {
            whichSpy.mockRestore();
            if (prevJavaHome === undefined) delete process.env.JAVA_HOME;
            else process.env.JAVA_HOME = prevJavaHome;
            rmSync(dir, { recursive: true, force: true });
        }
    });

    test('buildFormat rejects appimage and supports dmg in dryRun mode', async () => {
        const logSpy = spyOn(console, 'log').mockImplementation(() => {});
        try {
            await expect(
                macosPackager.buildFormat({
                    format: 'appimage',
                    gradleCmd: ['sh', './gradlew'],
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

            const out = await macosPackager.buildFormat({
                format: 'dmg',
                gradleCmd: ['sh', './gradlew'],
                desktopJdk: { home: '/Library/Java/jdk-21', major: 21 },
                gradleEnv: {},
                metadata: {
                    packageName: 'ShurikoVPN',
                    packageVersion: '2.0.0',
                    mainClass: 'dev.shuriko.vpn.desktop.MainKt',
                },
                outDir: '/tmp/out',
                release: true,
                dryRun: true,
            });
            expect(out).toEqual(['/tmp/out/<generated>.dmg']);
        } finally {
            logSpy.mockRestore();
        }
    });
});
