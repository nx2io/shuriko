import { describe, expect, spyOn, test } from 'bun:test';
import { buildMergedEnv, runCommand, runCommandCapture, tryRunCommand } from './command';

describe('package-desktop utils/command', () => {
    test('buildMergedEnv merges extra entries and ignores undefined values', () => {
        const env = buildMergedEnv({
            SHURIKO_TEST_EXTRA: 'yes',
            SHURIKO_TEST_SKIP: undefined,
        });
        expect(env.SHURIKO_TEST_EXTRA).toBe('yes');
        expect(Object.hasOwn(env, 'SHURIKO_TEST_SKIP')).toBe(false);
        expect(env.PATH).toBe(process.env.PATH);
    });

    test('runCommand supports dryRun, succeeds on exit 0, and throws on non-zero exit', () => {
        const logSpy = spyOn(console, 'log').mockImplementation(() => {});
        try {
            expect(() => runCommand(['nonexistent-binary-12345'], { dryRun: true })).not.toThrow();

            expect(() => runCommand([process.execPath, '-e', 'process.exit(0)'])).not.toThrow();
            expect(() => runCommand([process.execPath, '-e', 'process.exit(3)'])).toThrow(
                'Command failed with exit code 3',
            );
        } finally {
            logSpy.mockRestore();
        }
    });

    test('runCommandCapture captures exitCode, stdout, stderr, and handles dryRun', () => {
        const logSpy = spyOn(console, 'log').mockImplementation(() => {});
        try {
            const dry = runCommandCapture(['echo', 'ignored'], { dryRun: true });
            expect(dry).toEqual({ exitCode: 0, stdout: '', stderr: '' });

            const live = runCommandCapture(
                [
                    process.execPath,
                    '-e',
                    'console.log(process.env.CUSTOM_VAR); console.error("err-msg"); process.exit(2);',
                ],
                { env: { CUSTOM_VAR: 'hello-env' } },
            );
            expect(live.exitCode).toBe(2);
            expect(live.stdout.trim()).toBe('hello-env');
            expect(live.stderr.trim()).toBe('err-msg');
        } finally {
            logSpy.mockRestore();
        }
    });

    test('tryRunCommand returns boolean success for dryRun, exit 0, and non-zero exit', () => {
        const logSpy = spyOn(console, 'log').mockImplementation(() => {});
        try {
            expect(tryRunCommand(['nonexistent-binary-12345'], { dryRun: true })).toBe(true);
            expect(tryRunCommand([process.execPath, '-e', 'process.exit(0)'])).toBe(true);
            expect(tryRunCommand([process.execPath, '-e', 'process.exit(1)'])).toBe(false);
        } finally {
            logSpy.mockRestore();
        }
    });
});
