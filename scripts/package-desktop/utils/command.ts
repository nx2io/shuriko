import { REPO_ROOT } from '../config';

export interface CommandOptions {
    cwd?: string;
    env?: Record<string, string | undefined>;
    dryRun?: boolean;
}

export interface CommandResult {
    exitCode: number;
    stdout: string;
    stderr: string;
}

export function buildMergedEnv(
    extra?: Record<string, string | undefined>,
): Record<string, string | undefined> {
    const mergedEnv: Record<string, string | undefined> = { ...process.env };
    if (extra) {
        for (const [k, v] of Object.entries(extra)) {
            if (v !== undefined) {
                if (process.platform === 'win32') {
                    const existingKey = Object.keys(mergedEnv).find(
                        (key) => key.toLowerCase() === k.toLowerCase(),
                    );
                    if (existingKey && existingKey !== k) {
                        delete mergedEnv[existingKey];
                    }
                }
                mergedEnv[k] = v;
            }
        }
    }
    return mergedEnv;
}

export function runCommand(cmd: string[], opts: CommandOptions = {}): void {
    const cwd = opts.cwd ?? REPO_ROOT;
    console.log(`$ (${cwd}) ${cmd.join(' ')}`);
    if (opts.dryRun) return;

    const result = Bun.spawnSync(cmd, {
        cwd,
        env: buildMergedEnv(opts.env),
        stdout: 'inherit',
        stderr: 'inherit',
    });
    if (result.exitCode !== 0) {
        throw new Error(`Command failed with exit code ${result.exitCode}: ${cmd.join(' ')}`);
    }
}

export function runCommandCapture(cmd: string[], opts: CommandOptions = {}): CommandResult {
    const cwd = opts.cwd ?? REPO_ROOT;
    if (opts.dryRun) {
        console.log(`$ (${cwd}) ${cmd.join(' ')}`);
        return { exitCode: 0, stdout: '', stderr: '' };
    }
    const result = Bun.spawnSync(cmd, {
        cwd,
        env: buildMergedEnv(opts.env),
        stdout: 'pipe',
        stderr: 'pipe',
    });
    return {
        exitCode: result.exitCode,
        stdout: result.stdout.toString(),
        stderr: result.stderr.toString(),
    };
}

export function tryRunCommand(cmd: string[], opts: CommandOptions = {}): boolean {
    const cwd = opts.cwd ?? REPO_ROOT;
    console.log(`$ (${cwd}) ${cmd.join(' ')}`);
    if (opts.dryRun) return true;

    const result = Bun.spawnSync(cmd, {
        cwd,
        env: buildMergedEnv(opts.env),
        stdout: 'inherit',
        stderr: 'inherit',
    });
    return result.exitCode === 0;
}
