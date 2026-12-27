import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export type SwiftTestMode = 'portable' | 'apple' | 'all';

export interface ParsedCliArgs {
    mode: SwiftTestMode;
    help: boolean;
}

export interface CommandOutput {
    exitCode: number;
    stdout: string;
    stderr: string;
}

export interface RunnerDeps {
    platform: NodeJS.Platform;
    iosDir: string;
    repoRoot: string;
    mkdtemp: (prefix: string) => string;
    rm: (path: string) => void;
    exists: (path: string) => boolean;
    spawn: (cmd: string[], cwd: string) => CommandOutput;
    log: (message: string) => void;
    error: (message: string) => void;
}

export interface SwiftTargetSpec {
    name: string;
    sources: string[];
    runArgs: string[];
}

export function getPortableTargets(iosDir: string, repoRoot: string): SwiftTargetSpec[] {
    const coreDir = join(iosDir, 'ShurikoVpnIos');
    const testsDir = join(iosDir, 'Tests');
    const helpers = join(testsDir, 'IosTestHelpers.swift');
    const blindToken = join(coreDir, 'BlindTokenIos.swift');
    const killSwitch = join(coreDir, 'IosKillSwitchAndRecovery.swift');
    const vectorJson = join(repoRoot, 'clients', 'core', 'src', 'test', 'resources', 'vector.json');

    return [
        {
            name: 'BlindTokenIosTests',
            sources: [blindToken, killSwitch, helpers, join(testsDir, 'BlindTokenIosTests.swift')],
            runArgs: [vectorJson],
        },
        {
            name: 'IosKillSwitchAndRecoveryTests',
            sources: [killSwitch, helpers, join(testsDir, 'IosKillSwitchAndRecoveryTests.swift')],
            runArgs: [],
        },
        {
            name: 'IosCrashReportsTests',
            sources: [
                join(coreDir, 'IosCrashReports.swift'),
                killSwitch,
                helpers,
                join(testsDir, 'IosCrashReportsTests.swift'),
            ],
            runArgs: [],
        },
    ];
}

export function getAppleTargets(iosDir: string): SwiftTargetSpec[] {
    const coreDir = join(iosDir, 'ShurikoVpnIos');
    const testsDir = join(iosDir, 'Tests');
    const helpers = join(testsDir, 'IosTestHelpers.swift');
    const blindToken = join(coreDir, 'BlindTokenIos.swift');
    const killSwitch = join(coreDir, 'IosKillSwitchAndRecovery.swift');
    const manager = join(coreDir, 'ShurikoIosVpnManager.swift');
    const provider = join(coreDir, 'PacketTunnelProvider.swift');

    return [
        {
            name: 'ShurikoIosVpnManagerTests',
            sources: [
                blindToken,
                killSwitch,
                manager,
                helpers,
                join(testsDir, 'ShurikoIosVpnManagerTests.swift'),
            ],
            runArgs: [],
        },
        {
            name: 'PacketTunnelProviderTests',
            sources: [
                killSwitch,
                provider,
                helpers,
                join(testsDir, 'PacketTunnelProviderTests.swift'),
            ],
            runArgs: [],
        },
    ];
}

export function parseArgs(args: string[]): ParsedCliArgs {
    let portable = false;
    let apple = false;
    let help = false;

    for (const arg of args) {
        if (arg === '--portable') {
            portable = true;
        } else if (arg === '--apple') {
            apple = true;
        } else if (arg === '--help' || arg === '-h') {
            help = true;
        } else {
            throw new Error(`Unknown argument: ${arg}`);
        }
    }

    const mode: SwiftTestMode = portable && apple ? 'all' : apple ? 'apple' : 'portable';

    return { mode, help };
}

export function createDefaultDeps(): RunnerDeps {
    const iosDir = resolve(import.meta.dir);
    const repoRoot = resolve(iosDir, '..', '..');

    return {
        platform: process.platform,
        iosDir,
        repoRoot,
        mkdtemp: (prefix) => mkdtempSync(prefix),
        rm: (target) => rmSync(target, { recursive: true, force: true }),
        exists: (target) => existsSync(target),
        spawn: (cmd, cwd) => {
            try {
                const res = Bun.spawnSync(cmd, {
                    cwd,
                    stdout: 'pipe',
                    stderr: 'pipe',
                });
                return {
                    exitCode: res.exitCode ?? 1,
                    stdout: res.stdout.toString(),
                    stderr: res.stderr.toString(),
                };
            } catch (err) {
                return {
                    exitCode: 127,
                    stdout: '',
                    stderr: err instanceof Error ? err.message : String(err),
                };
            }
        },
        log: (msg) => console.log(msg),
        error: (msg) => console.error(msg),
    };
}

function compileAndRunTarget(
    target: SwiftTargetSpec,
    outDir: string,
    compilerPrefix: string[],
    deps: RunnerDeps,
): void {
    for (const src of target.sources) {
        if (!deps.exists(src)) {
            throw new Error(`Missing Swift source file: ${src}`);
        }
    }
    for (const arg of target.runArgs) {
        if (arg.endsWith('.json') && !deps.exists(arg)) {
            throw new Error(`Missing test fixture file: ${arg}`);
        }
    }

    const binaryPath = join(outDir, target.name);
    const compileCmd = [...compilerPrefix, '-O', ...target.sources, '-o', binaryPath];
    deps.log(`Compiling ${target.name} with ${compilerPrefix.join(' ')} -O...`);
    const compileRes = deps.spawn(compileCmd, deps.repoRoot);
    if (compileRes.stdout.trim()) deps.log(compileRes.stdout.trimEnd());
    if (compileRes.stderr.trim()) deps.error(compileRes.stderr.trimEnd());
    if (compileRes.exitCode !== 0) {
        throw new Error(`Failed to compile ${target.name} (exit code ${compileRes.exitCode})`);
    }

    deps.log(`Running ${target.name}...`);
    const runCmd = [binaryPath, ...target.runArgs];
    const runRes = deps.spawn(runCmd, deps.repoRoot);
    if (runRes.stdout.trim()) deps.log(runRes.stdout.trimEnd());
    if (runRes.stderr.trim()) deps.error(runRes.stderr.trimEnd());
    if (runRes.exitCode !== 0) {
        throw new Error(`${target.name} failed (exit code ${runRes.exitCode})`);
    }
}

export function runIosTests(argv: string[], deps: RunnerDeps = createDefaultDeps()): number {
    let parsed: ParsedCliArgs;
    try {
        parsed = parseArgs(argv);
    } catch (err) {
        deps.error(err instanceof Error ? err.message : String(err));
        return 1;
    }

    if (parsed.help) {
        deps.log('Usage: bun run clients/ios/run-tests.ts [--portable] [--apple]');
        deps.log('  --portable  Compile and run portable Swift tests with swiftc -O (default)');
        deps.log('  --apple     Compile and run Apple-SDK Swift tests (macOS only)');
        return 0;
    }

    const runPortable = parsed.mode === 'portable' || parsed.mode === 'all';
    const runApple = parsed.mode === 'apple' || parsed.mode === 'all';

    if (runApple && deps.platform !== 'darwin') {
        deps.error(
            `--apple requires macOS (darwin) with Xcode/Apple SDK; current platform is ${deps.platform}.`,
        );
        return 1;
    }

    const workDir = deps.mkdtemp(join(tmpdir(), 'shuriko-ios-tests-'));
    try {
        if (runPortable) {
            const targets = getPortableTargets(deps.iosDir, deps.repoRoot);
            for (const target of targets) {
                compileAndRunTarget(target, workDir, ['swiftc'], deps);
            }
        }

        if (runApple) {
            const targets = getAppleTargets(deps.iosDir);
            for (const target of targets) {
                compileAndRunTarget(target, workDir, ['xcrun', 'swiftc'], deps);
            }
        }

        return 0;
    } catch (err) {
        deps.error(err instanceof Error ? err.message : String(err));
        return 1;
    } finally {
        deps.rm(workDir);
    }
}

if (import.meta.main) {
    process.exit(runIosTests(process.argv.slice(2)));
}
