import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { desktopHelperRelativePath, ensureDesktopEngine } from './engine';

describe('desktop engine packaging', () => {
    test('uses platform resource directories and executable names', () => {
        expect(desktopHelperRelativePath('linux')).toBe(join('linux', 'shuriko-helper'));
        expect(desktopHelperRelativePath('macos')).toBe(join('macos', 'shuriko-helper'));
        expect(desktopHelperRelativePath('windows')).toBe(join('windows', 'shuriko-helper.exe'));
    });

    test('dry run supports every desktop target without host tools', async () => {
        for (const host of ['linux', 'macos', 'windows'] as const) {
            await expect(ensureDesktopEngine(host, true)).resolves.toBeUndefined();
        }
    });
});
