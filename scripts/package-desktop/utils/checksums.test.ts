import { describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findFilesWithExtensions, formatBytes, sha256File, writeSha256Sums } from './checksums';

describe('package-desktop utils/checksums', () => {
    test('formatBytes formats bytes, kilobytes, and megabytes cleanly', () => {
        expect(formatBytes(0)).toBe('0 B');
        expect(formatBytes(512)).toBe('512 B');
        expect(formatBytes(2048)).toBe('2.0 KB');
        expect(formatBytes(5 * 1024 * 1024 + 512 * 1024)).toBe('5.5 MB');
    });

    test('findFilesWithExtensions walks directories recursively and matches case-insensitively', () => {
        const dir = mkdtempSync(join(tmpdir(), 'shuriko-find-'));
        try {
            expect(findFilesWithExtensions(join(dir, 'missing'), ['.deb'])).toEqual([]);

            mkdirSync(join(dir, 'nested'), { recursive: true });
            const deb = join(dir, 'app.DEB');
            const rpm = join(dir, 'nested', 'app.rpm');
            const txt = join(dir, 'nested', 'notes.txt');
            writeFileSync(deb, 'deb', 'utf8');
            writeFileSync(rpm, 'rpm', 'utf8');
            writeFileSync(txt, 'txt', 'utf8');

            const found = findFilesWithExtensions(dir, ['.deb', '.rpm']).sort();
            expect(found).toEqual([deb, rpm].sort());
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    test('sha256File and writeSha256Sums produce sorted sums and preserve existing present files', () => {
        const dir = mkdtempSync(join(tmpdir(), 'shuriko-sums-'));
        try {
            const first = join(dir, 'z-installer.deb');
            const second = join(dir, 'a-installer.AppImage');
            writeFileSync(first, 'first-bytes', 'utf8');
            writeFileSync(second, 'second-bytes', 'utf8');

            const expectedFirst = sha256File(first);
            expect(expectedFirst).toMatch(/^[a-f0-9]{64}$/);

            // Seed pre-existing SHA256SUMS.txt with one existing file and one deleted file
            writeFileSync(
                join(dir, 'SHA256SUMS.txt'),
                `${'a'.repeat(64)}  a-installer.AppImage\n${'b'.repeat(64)}  deleted.rpm\n`,
                'utf8',
            );

            const sumsPath = writeSha256Sums(dir, [first, join(dir, 'nonexistent.msi')]);
            const content = readFileSync(sumsPath, 'utf8');
            expect(content).toBe(
                `${'a'.repeat(64)}  a-installer.AppImage\n${expectedFirst}  z-installer.deb\n`,
            );
            expect(content).not.toContain('deleted.rpm');
            expect(content).not.toContain('nonexistent.msi');
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
