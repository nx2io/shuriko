import { describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseReleaseVersion, resolveReleaseVersion } from './release-version';

describe('release version', () => {
    test('derives desktop and Android versions from a stable tag', () => {
        expect(parseReleaseVersion('v2.0.0')).toEqual({
            packageVersion: '2.0.0',
            versionName: '2.0.0',
            versionCode: 2_000_099,
        });
        expect(parseReleaseVersion('2.1.3')).toEqual({
            packageVersion: '2.1.3',
            versionName: '2.1.3',
            versionCode: 2_010_399,
        });
        expect(parseReleaseVersion('v2.0')).toEqual({
            packageVersion: '2.0.0',
            versionName: '2.0.0',
            versionCode: 2_000_099,
        });
    });

    test('keeps a pre-release below the stable versionCode of the same triple', () => {
        const pre = parseReleaseVersion('v2.1.3-rc.2');
        const stable = parseReleaseVersion('v2.1.3');
        const next = parseReleaseVersion('v2.1.4');
        expect(pre).toEqual({
            packageVersion: '2.1.3',
            versionName: '2.1.3-rc.2',
            versionCode: 2_010_302,
        });
        expect(pre.versionCode).toBeLessThan(stable.versionCode);
        expect(stable.versionCode).toBeLessThan(next.versionCode);
        expect(parseReleaseVersion('v2.0.0-beta').versionCode).toBe(2_000_001);
        expect(parseReleaseVersion('v2.4.0-exp.1')).toEqual({
            packageVersion: '2.4.0',
            versionName: '2.4.0-exp.1',
            versionCode: 2_040_001,
        });
    });

    test('rejects versions that cannot produce a Play versionCode', () => {
        expect(() => parseReleaseVersion('latest')).toThrow('must look like');
        expect(() => parseReleaseVersion('v2.0.0-rc.0')).toThrow('1 to 98');
        expect(() => parseReleaseVersion('v2.0.0-rc.99')).toThrow('1 to 98');
    });

    test('prefers the git tag over a manual input and allows dispatch without a tag', () => {
        expect(
            resolveReleaseVersion({
                ref: 'refs/tags/v2.4.0',
                refName: 'v2.4.0',
                manual: 'v9.9.9',
            })?.versionName,
        ).toBe('2.4.0');
        expect(
            resolveReleaseVersion({
                ref: 'refs/heads/main',
                refName: 'main',
                manual: 'v3.1.0',
            })?.packageVersion,
        ).toBe('3.1.0');
        expect(
            resolveReleaseVersion({
                ref: 'refs/heads/main',
                refName: 'main',
                manual: '',
            }),
        ).toBeNull();
    });

    test('appends version outputs for GitHub Actions', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'shuriko-version-'));
        const output = join(dir, 'github-output.txt');
        writeFileSync(output, 'existing=1\n');
        const previous = {
            GITHUB_OUTPUT: process.env.GITHUB_OUTPUT,
            GITHUB_REF: process.env.GITHUB_REF,
            GITHUB_REF_NAME: process.env.GITHUB_REF_NAME,
            INPUT_VERSION: process.env.INPUT_VERSION,
            REQUIRE_VERSION: process.env.REQUIRE_VERSION,
        };
        process.env.GITHUB_OUTPUT = output;
        process.env.GITHUB_REF = 'refs/tags/v2.0.0';
        process.env.GITHUB_REF_NAME = 'v2.0.0';
        process.env.INPUT_VERSION = '';
        delete process.env.REQUIRE_VERSION;
        try {
            const proc = Bun.spawnSync(['bun', 'scripts/release-version.ts'], {
                cwd: join(import.meta.dir, '..'),
                env: process.env,
                stdout: 'pipe',
                stderr: 'pipe',
            });
            expect(proc.exitCode).toBe(0);
            expect(readFileSync(output, 'utf8')).toBe(
                'existing=1\npackage_version=2.0.0\nversion_name=2.0.0\nversion_code=2000099\n',
            );
        } finally {
            for (const [key, value] of Object.entries(previous)) {
                if (value === undefined) delete process.env[key];
                else process.env[key] = value;
            }
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
