import { describe, expect, spyOn, test } from 'bun:test';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isValidPackagingJdk, readJdkMajorVersion, resolveDesktopJdk } from './jdk';

function createFakeJdk(
    baseDir: string,
    name: string,
    opts: { releaseVersion?: string; includeTools?: boolean; javaScript?: string } = {},
): string {
    const jdkHome = join(baseDir, name);
    const binDir = join(jdkHome, 'bin');
    mkdirSync(binDir, { recursive: true });
    if (opts.releaseVersion !== undefined) {
        writeFileSync(join(jdkHome, 'release'), `JAVA_VERSION="${opts.releaseVersion}"\n`, 'utf8');
    }
    if (opts.includeTools !== false) {
        for (const tool of ['jlink', 'jpackage']) {
            const p = join(binDir, tool);
            writeFileSync(p, '#!/usr/bin/env sh\nexit 0\n', 'utf8');
            chmodSync(p, 0o755);
        }
    }
    if (opts.javaScript) {
        const javaBin = join(binDir, 'java');
        writeFileSync(javaBin, opts.javaScript, 'utf8');
        chmodSync(javaBin, 0o755);
    }
    return jdkHome;
}

describe('package-desktop utils/jdk', () => {
    test('readJdkMajorVersion parses release file and falls back to java -version output', () => {
        const dir = mkdtempSync(join(tmpdir(), 'shuriko-jdk-ver-'));
        try {
            const jdk21 = createFakeJdk(dir, 'jdk21', { releaseVersion: '21.0.5' });
            expect(readJdkMajorVersion(jdk21)).toBe(21);

            const jdkNoRelease = createFakeJdk(dir, 'jdk-cli', {
                javaScript: '#!/usr/bin/env sh\necho \'openjdk version "22.0.2" 2024-07-16\' >&2\n',
            });
            expect(readJdkMajorVersion(jdkNoRelease)).toBe(22);

            expect(readJdkMajorVersion(join(dir, 'missing'))).toBeNull();
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    test('isValidPackagingJdk requires both jlink and jpackage in bin/', () => {
        const dir = mkdtempSync(join(tmpdir(), 'shuriko-jdk-valid-'));
        try {
            const valid = createFakeJdk(dir, 'valid', { releaseVersion: '21.0.1' });
            expect(isValidPackagingJdk(valid)).toBe(true);

            const incomplete = createFakeJdk(dir, 'incomplete', {
                releaseVersion: '21.0.1',
                includeTools: false,
            });
            writeFileSync(join(incomplete, 'bin', 'jlink'), '', 'utf8');
            expect(isValidPackagingJdk(incomplete)).toBe(false);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    test('resolveDesktopJdk honors DESKTOP_JAVA_HOME and falls back to JAVA_HOME when >= 17', () => {
        const dir = mkdtempSync(join(tmpdir(), 'shuriko-jdk-resolve-'));
        const prevExplicit = process.env.DESKTOP_JAVA_HOME;
        const prevJavaHome = process.env.JAVA_HOME;
        const whichSpy = spyOn(Bun, 'which').mockReturnValue(null);
        try {
            const jdk22 = createFakeJdk(dir, 'jdk22', { releaseVersion: '22.0.1' });
            const jdk21 = createFakeJdk(dir, 'jdk21', { releaseVersion: '21.0.5' });
            const jdk11 = createFakeJdk(dir, 'jdk11', { releaseVersion: '11.0.2' });

            process.env.DESKTOP_JAVA_HOME = jdk22;
            expect(resolveDesktopJdk('linux')).toEqual({ home: jdk22, major: 22 });

            // Invalid DESKTOP_JAVA_HOME falls back to JAVA_HOME (macOS avoids /usr/lib/jvm host scan)
            process.env.DESKTOP_JAVA_HOME = join(dir, 'missing');
            process.env.JAVA_HOME = jdk21;
            expect(resolveDesktopJdk('macos')).toEqual({ home: jdk21, major: 21 });

            // JDK < 17 is ignored
            process.env.JAVA_HOME = jdk11;
            const resolved = resolveDesktopJdk('windows');
            expect(resolved?.home).not.toBe(jdk11);
        } finally {
            whichSpy.mockRestore();
            if (prevExplicit === undefined) delete process.env.DESKTOP_JAVA_HOME;
            else process.env.DESKTOP_JAVA_HOME = prevExplicit;
            if (prevJavaHome === undefined) delete process.env.JAVA_HOME;
            else process.env.JAVA_HOME = prevJavaHome;
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
