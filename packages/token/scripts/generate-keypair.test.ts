import { describe, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import {
    importPrivateKeyPem,
    importPublicKeyPem,
    publicModulusFingerprint,
    TEST_SIGNING_KEY_MODULUS_SHA256,
} from '../src/keys';

const SCRIPT_PATH = resolve(import.meta.dir, 'generate-keypair.ts');
const TEST_KEY_MODULE_PATH = resolve(import.meta.dir, '../src/test-key.ts');
const KEYS_MODULE_PATH = resolve(import.meta.dir, '../src/keys.ts');

function writeMockPreload(dir: string): string {
    const preloadPath = join(dir, 'preload-fast-keys.ts');
    writeFileSync(
        preloadPath,
        `import { mock } from 'bun:test'
import * as realKeys from ${JSON.stringify(KEYS_MODULE_PATH)}
import { loadTestSigningKey } from ${JSON.stringify(TEST_KEY_MODULE_PATH)}

mock.module(${JSON.stringify(KEYS_MODULE_PATH)}, () => ({
  ...realKeys,
  generateSigningKeyPair: () => loadTestSigningKey(),
}))
`,
        'utf8',
    );
    return preloadPath;
}

describe('generate-keypair CLI script', () => {
    test('writes private (0600) and public (0644) PEM files into KEY_OUT_DIR', async () => {
        const workDir = mkdtempSync(join(tmpdir(), 'shuriko-keypair-'));
        try {
            const outDir = join(workDir, 'out');
            const preloadPath = writeMockPreload(workDir);
            const proc = Bun.spawnSync([process.execPath, '--preload', preloadPath, SCRIPT_PATH], {
                cwd: workDir,
                env: { ...process.env, KEY_OUT_DIR: outDir },
                stdout: 'pipe',
                stderr: 'pipe',
            });
            expect(proc.exitCode).toBe(0);

            const privPath = join(outDir, 'signing-key.pem');
            const pubPath = join(outDir, 'signing-public.pem');
            expect(existsSync(privPath)).toBe(true);
            expect(existsSync(pubPath)).toBe(true);
            expect(statSync(privPath).mode & 0o777).toBe(0o600);
            expect(statSync(pubPath).mode & 0o777).toBe(0o644);

            const privKey = await importPrivateKeyPem(await Bun.file(privPath).text());
            const pubKey = await importPublicKeyPem(await Bun.file(pubPath).text());
            expect(await publicModulusFingerprint(privKey)).toBe(TEST_SIGNING_KEY_MODULUS_SHA256);
            expect(await publicModulusFingerprint(pubKey)).toBe(TEST_SIGNING_KEY_MODULUS_SHA256);

            const stderr = proc.stderr.toString();
            expect(stderr).toContain(`wrote ${privPath}`);
            expect(stderr).toContain(`wrote ${pubPath}`);
        } finally {
            rmSync(workDir, { recursive: true, force: true });
        }
    });

    test('defaults output directory to .data relative to cwd when KEY_OUT_DIR is unset', () => {
        const workDir = mkdtempSync(join(tmpdir(), 'shuriko-keypair-default-'));
        try {
            const preloadPath = writeMockPreload(workDir);
            const env = { ...process.env };
            delete env.KEY_OUT_DIR;
            const proc = Bun.spawnSync([process.execPath, '--preload', preloadPath, SCRIPT_PATH], {
                cwd: workDir,
                env,
                stdout: 'pipe',
                stderr: 'pipe',
            });
            expect(proc.exitCode).toBe(0);
            expect(existsSync(join(workDir, '.data', 'signing-key.pem'))).toBe(true);
            expect(existsSync(join(workDir, '.data', 'signing-public.pem'))).toBe(true);
        } finally {
            rmSync(workDir, { recursive: true, force: true });
        }
    });
});
