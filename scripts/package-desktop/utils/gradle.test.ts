import { describe, expect, spyOn, test } from 'bun:test';
import { join } from 'node:path';
import { CLIENTS_DIR } from '../config';
import { buildGradleInstaller, resolveGradleCommand } from './gradle';

describe('package-desktop utils/gradle', () => {
    test('resolveGradleCommand resolves repository gradle wrapper on linux/macos and windows', () => {
        expect(resolveGradleCommand('linux')).toEqual(['sh', join(CLIENTS_DIR, 'gradlew')]);
        expect(resolveGradleCommand('macos')).toEqual(['sh', join(CLIENTS_DIR, 'gradlew')]);
        expect(resolveGradleCommand('windows')).toEqual([
            'cmd.exe',
            '/c',
            join(CLIENTS_DIR, 'gradlew.bat'),
        ]);
    });

    test('buildGradleInstaller constructs debug and release gradle tasks in dryRun mode', () => {
        const logSpy = spyOn(console, 'log').mockImplementation(() => {});
        try {
            const deb = buildGradleInstaller({
                format: 'deb',
                gradleCmd: ['sh', './gradlew'],
                desktopJdk: { home: '/opt/jdk-22', major: 22 },
                outDir: '/tmp/out',
                release: false,
                dryRun: true,
            });
            expect(deb).toEqual(['/tmp/out/<generated>.deb']);

            const dmg = buildGradleInstaller({
                format: 'dmg',
                gradleCmd: ['sh', './gradlew'],
                desktopJdk: null,
                outDir: '/tmp/out',
                release: true,
                dryRun: true,
            });
            expect(dmg).toEqual(['/tmp/out/<generated>.dmg']);

            const logs = logSpy.mock.calls.map((c) => String(c[0])).join('\n');
            expect(logs).toContain(':desktop:packageDeb');
            expect(logs).toContain('-PdesktopJavaHome=/opt/jdk-22');
            expect(logs).toContain(':desktop:packageReleaseDmg');
        } finally {
            logSpy.mockRestore();
        }
    });

    test('buildGradleInstaller forwards PACKAGE_VERSION to Gradle', () => {
        const previous = process.env.PACKAGE_VERSION;
        process.env.PACKAGE_VERSION = '4.5.6';
        const logSpy = spyOn(console, 'log').mockImplementation(() => {});
        try {
            buildGradleInstaller({
                format: 'deb',
                gradleCmd: ['sh', './gradlew'],
                desktopJdk: null,
                outDir: '/tmp/out',
                release: false,
                dryRun: true,
            });
            const logs = logSpy.mock.calls.map((c) => String(c[0])).join('\n');
            expect(logs).toContain('-PpackageVersion=4.5.6');
        } finally {
            logSpy.mockRestore();
            if (previous === undefined) delete process.env.PACKAGE_VERSION;
            else process.env.PACKAGE_VERSION = previous;
        }
    });

    test('buildGradleInstaller throws when expected output artifacts do not exist after command', () => {
        const logSpy = spyOn(console, 'log').mockImplementation(() => {});
        try {
            expect(() =>
                buildGradleInstaller({
                    format: 'msi',
                    gradleCmd: [process.execPath, '-e', 'process.exit(0)'],
                    desktopJdk: null,
                    outDir: '/tmp/out',
                    release: false,
                    dryRun: false,
                }),
            ).toThrow('No .msi artifact found under');
        } finally {
            logSpy.mockRestore();
        }
    });
});
