import { describe, expect, spyOn, test } from 'bun:test';
import { join, resolve } from 'node:path';
import { parseArgs, printHelp, resolveRequestedFormats } from './cli';
import { REPO_ROOT } from './config';

describe('package-desktop cli', () => {
    test('defaults to OS-specific formats with auto-install enabled', () => {
        const win = parseArgs([], 'windows');
        expect(win.formats).toEqual(['exe', 'msi']);
        expect(win.autoInstall).toBe(true);
        expect(win.checksums).toBe(true);
        expect(win.dryRun).toBe(false);
        expect(win.skipTests).toBe(false);
        expect(win.release).toBe(false);
        expect(win.help).toBe(false);
        expect(win.outDir).toBe(join(REPO_ROOT, 'dist', 'desktop'));

        const linux = parseArgs([], 'linux');
        expect(linux.formats).toEqual(['deb', 'rpm', 'appimage']);

        const mac = parseArgs([], 'macos');
        expect(mac.formats).toEqual(['dmg']);
    });

    test('parses --no-auto-install, --format, --skip-tests, --dry-run, --release, --no-checksums, --out-dir, --help', () => {
        const opts = parseArgs(
            [
                '--format',
                'exe',
                '--no-auto-install',
                '--skip-tests',
                '--dry-run',
                '--release',
                '--no-checksums',
                '--out-dir=build/custom-out',
                '-h',
            ],
            'windows',
        );
        expect(opts.formats).toEqual(['exe']);
        expect(opts.autoInstall).toBe(false);
        expect(opts.skipTests).toBe(true);
        expect(opts.dryRun).toBe(true);
        expect(opts.release).toBe(true);
        expect(opts.checksums).toBe(false);
        expect(opts.outDir).toBe(resolve(REPO_ROOT, 'build/custom-out'));
        expect(opts.help).toBe(true);
    });

    test('resolveRequestedFormats handles comma lists, leading dots, deduplication, auto, and all', () => {
        expect(resolveRequestedFormats('auto', 'linux')).toEqual(['deb', 'rpm', 'appimage']);
        expect(resolveRequestedFormats('all', 'windows')).toEqual(['exe', 'msi']);
        expect(resolveRequestedFormats('.deb, rpm, deb, .appimage', 'linux')).toEqual([
            'deb',
            'rpm',
            'appimage',
        ]);
        expect(resolveRequestedFormats(' , ', 'macos')).toEqual(['dmg']);
    });

    test('rejects cross-OS format requests, unsupported formats, missing values, and unknown flags', () => {
        expect(() => resolveRequestedFormats('exe', 'linux')).toThrow(
            'Format ".exe" must be built on windows',
        );
        expect(() => resolveRequestedFormats('dmg', 'windows')).toThrow(
            'Format ".dmg" must be built on macos',
        );
        expect(() => resolveRequestedFormats('tarball', 'linux')).toThrow(
            'Unsupported format "tarball"',
        );
        expect(() => parseArgs(['--format'], 'linux')).toThrow('Missing value for --format');
        expect(() => parseArgs(['--out-dir='], 'linux')).toThrow('Missing value for --out-dir');
        expect(() => parseArgs(['--bogus'], 'linux')).toThrow('Unknown argument: --bogus');
    });

    test('printHelp logs usage and host OS defaults', () => {
        const logSpy = spyOn(console, 'log').mockImplementation(() => {});
        try {
            printHelp('linux');
            expect(logSpy).toHaveBeenCalledTimes(1);
            const text = String(logSpy.mock.calls[0]?.[0] ?? '');
            expect(text).toContain('Shuriko VPN Desktop Packager');
            expect(text).toContain('Default on linux: deb, rpm, appimage');
        } finally {
            logSpy.mockRestore();
        }
    });
});
