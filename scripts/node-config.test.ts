import { describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const SCRIPT_PATH = resolve(import.meta.dir, 'node-config.ts');

function runNodeConfig(
    args: string[],
    stdinText?: string,
): { exitCode: number; stdout: string; stderr: string } {
    const result = Bun.spawnSync([process.execPath, SCRIPT_PATH, ...args], {
        stdin: stdinText !== undefined ? new TextEncoder().encode(stdinText) : undefined,
        stdout: 'pipe',
        stderr: 'pipe',
        env: { ...process.env, NO_COLOR: '1' },
    });
    return {
        exitCode: result.exitCode,
        stdout: result.stdout.toString(),
        stderr: result.stderr.toString(),
    };
}

describe('node-config CLI flow & file persistence', () => {
    test('prints usage help on --help without writing files', () => {
        const res = runNodeConfig(['--help']);
        expect(res.exitCode).toBe(0);
        expect(res.stdout).toContain('Shuriko VPN Standardized Node Config Generator');
        expect(res.stdout).toContain('--country <CC>');
        expect(res.stdout).toContain('--full');
    });

    test('writes identity and full .env files non-interactively with mode 0600', () => {
        const dir = mkdtempSync(join(tmpdir(), 'shuriko-node-cfg-'));
        try {
            const identityOut = join(dir, 'nested', 'identity.env');
            const idRes = runNodeConfig([
                '--country',
                'US',
                '--city',
                'dal',
                '--index',
                '2',
                '--tier',
                'free',
                '--out',
                identityOut,
            ]);
            expect(idRes.exitCode).toBe(0);
            expect(statSync(identityOut).mode & 0o777).toBe(0o600);
            const idContent = readFileSync(identityOut, 'utf8');
            expect(idContent).toContain('NODE_ID=us-dal-02\n');
            expect(idContent).toContain('NODE_REGION=us-central\n');
            expect(idContent).toContain('NODE_FREE_TIER=true\n');

            const fullOut = join(dir, 'full.env');
            const fullRes = runNodeConfig([
                '--country',
                'DE',
                '--city',
                'Frankfurt',
                '--index',
                '3',
                '--tier',
                'pro',
                '--full',
                '--hostname',
                'de-fra-03.vpn.example.com',
                '--api-url',
                'https://api.shurikovpn.com',
                '--node-secret',
                'node-secret-abc',
                '--port',
                '51821',
                '--agent-port',
                '3443',
                '--out',
                fullOut,
            ]);
            expect(fullRes.exitCode).toBe(0);
            expect(statSync(fullOut).mode & 0o777).toBe(0o600);
            const fullContent = readFileSync(fullOut, 'utf8');
            expect(fullContent).toContain('NODE_ID=de-fra-03\n');
            expect(fullContent).toContain('NODE_FREE_TIER=false\n');
            expect(fullContent).toContain('NODE_PORT=51821\n');
            expect(fullContent).toContain('NODE_AGENT_PORT=3443\n');
            expect(fullContent).toContain(
                'NODE_AGENT_URL=https://de-fra-03.vpn.example.com:3443\n',
            );
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    test('refuses to overwrite existing file without --force in non-interactive mode and allows with --force', () => {
        const dir = mkdtempSync(join(tmpdir(), 'shuriko-node-cfg-force-'));
        try {
            const outFile = join(dir, '.env');
            writeFileSync(outFile, 'EXISTING=1\n', { mode: 0o644 });

            const denied = runNodeConfig(['--country', 'JP', '--city', 'tyo', '--out', outFile]);
            expect(denied.exitCode).toBe(1);
            expect(denied.stderr).toContain('Pass --force to overwrite');
            expect(readFileSync(outFile, 'utf8')).toBe('EXISTING=1\n');

            const forced = runNodeConfig([
                '--country',
                'JP',
                '--city',
                'tyo',
                '--out',
                outFile,
                '--force',
            ]);
            expect(forced.exitCode).toBe(0);
            expect(statSync(outFile).mode & 0o777).toBe(0o600);
            expect(readFileSync(outFile, 'utf8')).toContain('NODE_ID=jp-tyo-01\n');
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    test('fails cleanly on invalid CLI flags or values', () => {
        const badCountry = runNodeConfig(['--country', 'INVALID', '--city', 'dal']);
        expect(badCountry.exitCode).toBe(1);
        expect(badCountry.stderr).toContain('[node:config] ERROR:');

        const unknown = runNodeConfig(['--not-a-flag']);
        expect(unknown.exitCode).toBe(1);
        expect(unknown.stderr).toContain('Unknown argument');
    });

    test('supports interactive guided prompts and writes config to requested path', () => {
        const dir = mkdtempSync(join(tmpdir(), 'shuriko-node-cfg-interactive-'));
        try {
            const outFile = join(dir, 'interactive.env');
            // Prompts: country (1=US), city (2=Ashburn/iad), index (5), region (default),
            // tier (pro), full block? (n), save? (y), output path (outFile)
            const stdinLines = ['1', '2', '5', '', 'pro', 'n', 'y', outFile, ''].join('\n');
            const res = runNodeConfig([], stdinLines);
            expect(res.exitCode).toBe(0);
            expect(res.stdout).toContain('Resolved NODE_ID: us-iad-05');
            expect(statSync(outFile).mode & 0o777).toBe(0o600);
            const content = readFileSync(outFile, 'utf8');
            expect(content).toContain('NODE_ID=us-iad-05\n');
            expect(content).toContain('NODE_REGION=us-east\n');
            expect(content).toContain('NODE_FREE_TIER=false\n');
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    test('exits with code 130 on interactive EOF cancellation without writing files', () => {
        const res = runNodeConfig([], '');
        expect(res.exitCode).toBe(130);
        expect(res.stdout).toContain('Cancelled. No files were written.');
    });
});
