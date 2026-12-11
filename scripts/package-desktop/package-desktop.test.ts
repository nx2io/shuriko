import { describe, expect, test } from 'bun:test';
import { parseArgs, resolveRequestedFormats } from './cli';
import { buildLinuxInstallCommands, detectLinuxPackageManager } from './platforms/linux';

describe('package-desktop CLI & routers', () => {
    test('defaults to OS-specific formats with auto-install enabled', () => {
        const win = parseArgs([], 'windows');
        expect(win.formats).toEqual(['exe', 'msi']);
        expect(win.autoInstall).toBe(true);
        expect(win.checksums).toBe(true);
        expect(win.dryRun).toBe(false);

        const linux = parseArgs([], 'linux');
        expect(linux.formats).toEqual(['deb', 'rpm', 'appimage']);

        const mac = parseArgs([], 'macos');
        expect(mac.formats).toEqual(['dmg']);
    });

    test('parses --no-auto-install, --format, --skip-tests, --dry-run', () => {
        const opts = parseArgs(
            ['--format', 'exe', '--no-auto-install', '--skip-tests', '--dry-run'],
            'windows',
        );
        expect(opts.formats).toEqual(['exe']);
        expect(opts.autoInstall).toBe(false);
        expect(opts.skipTests).toBe(true);
        expect(opts.dryRun).toBe(true);
    });

    test('rejects cross-OS format requests with a clear error', () => {
        expect(() => resolveRequestedFormats('exe', 'linux')).toThrow(
            'Format ".exe" must be built on windows',
        );
        expect(() => resolveRequestedFormats('dmg', 'windows')).toThrow(
            'Format ".dmg" must be built on macos',
        );
    });

    test('detects Linux package managers and builds install commands', () => {
        expect(detectLinuxPackageManager((b) => (b === 'pacman' ? '/usr/bin/pacman' : null))).toBe(
            'pacman',
        );
        expect(
            detectLinuxPackageManager((b) => (b === 'apt-get' ? '/usr/bin/apt-get' : null)),
        ).toBe('apt');
        expect(detectLinuxPackageManager(() => null)).toBeNull();

        expect(buildLinuxInstallCommands('pacman', ['binutils', 'rpm-tools'], false)).toEqual([
            ['sudo', 'pacman', '-S', '--noconfirm', '--needed', 'binutils', 'rpm-tools'],
        ]);
        expect(buildLinuxInstallCommands('apt', ['binutils', 'dpkg'], true)).toEqual([
            ['apt-get', 'update'],
            ['apt-get', 'install', '-y', 'binutils', 'dpkg'],
        ]);
    });
});
