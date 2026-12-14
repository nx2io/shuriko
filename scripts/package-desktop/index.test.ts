import { describe, expect, spyOn, test } from 'bun:test';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runPackager } from './index';

function makeFakeJdk(rootDir: string, versionLine = 'JAVA_VERSION="22.0.1"'): string {
    const jdkDir = join(rootDir, 'jdk-22');
    const binDir = join(jdkDir, 'bin');
    mkdirSync(binDir, { recursive: true });
    writeFileSync(join(jdkDir, 'release'), `${versionLine}\n`, 'utf8');
    for (const tool of ['java', 'jlink', 'jpackage']) {
        const p = join(binDir, tool);
        writeFileSync(p, '#!/usr/bin/env sh\nexit 0\n', 'utf8');
        chmodSync(p, 0o755);
    }
    return jdkDir;
}

describe('package-desktop index orchestrator', () => {
    test('runPackager --help prints help and exits without invoking builds', async () => {
        const logSpy = spyOn(console, 'log').mockImplementation(() => {});
        try {
            await runPackager(['--help']);
            const output = logSpy.mock.calls.map((c) => String(c[0])).join('\n');
            expect(output).toContain('Shuriko VPN Desktop Packager');
            expect(output).toContain('--dry-run');
        } finally {
            logSpy.mockRestore();
        }
    });

    test('runPackager --dry-run runs tests/format steps and plans SHA256SUMS without mutating disk', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'shuriko-pkg-idx-'));
        const prevJdk = process.env.DESKTOP_JAVA_HOME;
        const logSpy = spyOn(console, 'log').mockImplementation(() => {});
        try {
            process.env.DESKTOP_JAVA_HOME = makeFakeJdk(dir);
            const outDir = join(dir, 'out');
            await runPackager(['--dry-run', '--format', 'deb', '--out-dir', outDir]);
            const output = logSpy.mock.calls.map((c) => String(c[0])).join('\n');
            expect(output).toContain('Mode         : DRY RUN');
            expect(output).toContain('Running core & desktop unit tests');
            expect(output).toContain(':desktop:packageDeb');
            expect(output).toContain(`[DRY RUN] Would generate ${join(outDir, 'SHA256SUMS.txt')}`);
        } finally {
            logSpy.mockRestore();
            if (prevJdk === undefined) delete process.env.DESKTOP_JAVA_HOME;
            else process.env.DESKTOP_JAVA_HOME = prevJdk;
            rmSync(dir, { recursive: true, force: true });
        }
    });

    test('runPackager respects --skip-tests and --no-checksums in dry-run mode', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'shuriko-pkg-skip-'));
        const prevJdk = process.env.DESKTOP_JAVA_HOME;
        const logSpy = spyOn(console, 'log').mockImplementation(() => {});
        try {
            process.env.DESKTOP_JAVA_HOME = makeFakeJdk(dir);
            const outDir = join(dir, 'out');
            await runPackager([
                '--dry-run',
                '--skip-tests',
                '--no-checksums',
                '--format',
                'rpm',
                '--release',
                '--out-dir',
                outDir,
            ]);
            const output = logSpy.mock.calls.map((c) => String(c[0])).join('\n');
            expect(output).not.toContain('Running core & desktop unit tests');
            expect(output).toContain(':desktop:packageReleaseRpm');
            expect(output).not.toContain('SHA256SUMS.txt');
        } finally {
            logSpy.mockRestore();
            if (prevJdk === undefined) delete process.env.DESKTOP_JAVA_HOME;
            else process.env.DESKTOP_JAVA_HOME = prevJdk;
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
