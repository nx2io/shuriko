import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import {
    type CommandOutput,
    getAppleTargets,
    getPortableTargets,
    parseArgs,
    type RunnerDeps,
    runIosTests,
} from './run-tests';

function makeMockDeps(overrides: Partial<RunnerDeps> = {}): {
    deps: RunnerDeps;
    commands: Array<{ cmd: string[]; cwd: string }>;
    createdDirs: string[];
    removedDirs: string[];
    logs: string[];
    errors: string[];
} {
    const commands: Array<{ cmd: string[]; cwd: string }> = [];
    const createdDirs: string[] = [];
    const removedDirs: string[] = [];
    const logs: string[] = [];
    const errors: string[] = [];

    const deps: RunnerDeps = {
        platform: 'linux',
        iosDir: '/repo/clients/ios',
        repoRoot: '/repo',
        mkdtemp: (prefix) => {
            const dir = `${prefix}mock123`;
            createdDirs.push(dir);
            return dir;
        },
        rm: (target) => {
            removedDirs.push(target);
        },
        exists: () => true,
        spawn: (cmd, cwd): CommandOutput => {
            commands.push({ cmd, cwd });
            return { exitCode: 0, stdout: 'PASS\n', stderr: '' };
        },
        log: (msg) => logs.push(msg),
        error: (msg) => errors.push(msg),
        ...overrides,
    };

    return { deps, commands, createdDirs, removedDirs, logs, errors };
}

describe('clients/ios/run-tests CLI & runner', () => {
    test('parseArgs defaults to portable and handles --portable, --apple, --help, and unknown flags', () => {
        expect(parseArgs([])).toEqual({ mode: 'portable', help: false });
        expect(parseArgs(['--portable'])).toEqual({ mode: 'portable', help: false });
        expect(parseArgs(['--apple'])).toEqual({ mode: 'apple', help: false });
        expect(parseArgs(['--portable', '--apple'])).toEqual({ mode: 'all', help: false });
        expect(parseArgs(['--help'])).toEqual({ mode: 'portable', help: true });
        expect(parseArgs(['-h'])).toEqual({ mode: 'portable', help: true });
        expect(() => parseArgs(['--invalid-flag'])).toThrow('Unknown argument: --invalid-flag');
    });

    test('--help prints usage without invoking swiftc or creating temp dirs', () => {
        const { deps, commands, createdDirs, logs } = makeMockDeps();
        const code = runIosTests(['--help'], deps);
        expect(code).toBe(0);
        expect(commands).toEqual([]);
        expect(createdDirs).toEqual([]);
        expect(logs.some((line) => line.includes('--portable'))).toBe(true);
        expect(logs.some((line) => line.includes('--apple'))).toBe(true);
    });

    test('--portable compiles every suite with swiftc -O + IosTestHelpers.swift and cleans up temp dir', () => {
        const { deps, commands, createdDirs, removedDirs } = makeMockDeps({ platform: 'linux' });
        const code = runIosTests(['--portable'], deps);
        expect(code).toBe(0);

        expect(createdDirs.length).toBe(1);
        const workDir = createdDirs[0] ?? '';
        expect(removedDirs).toEqual([workDir]);

        const expectedTargets = getPortableTargets('/repo/clients/ios', '/repo');
        expect(expectedTargets.map((t) => t.name)).toEqual([
            'BlindTokenIosTests',
            'IosKillSwitchAndRecoveryTests',
            'IosCrashReportsTests',
        ]);

        // Compile BlindTokenIosTests, run it with vector.json, then compile and run the other two suites
        expect(commands.length).toBe(6);

        const [compileBt, runBt, compileKs, runKs] = commands;
        expect(compileBt?.cmd).toEqual([
            'swiftc',
            '-O',
            '/repo/clients/ios/ShurikoVpnIos/BlindTokenIos.swift',
            '/repo/clients/ios/ShurikoVpnIos/IosKillSwitchAndRecovery.swift',
            '/repo/clients/ios/Tests/IosTestHelpers.swift',
            '/repo/clients/ios/Tests/BlindTokenIosTests.swift',
            '-o',
            join(workDir, 'BlindTokenIosTests'),
        ]);
        expect(runBt?.cmd).toEqual([
            join(workDir, 'BlindTokenIosTests'),
            '/repo/clients/core/src/test/resources/vector.json',
        ]);
        expect(compileKs?.cmd).toEqual([
            'swiftc',
            '-O',
            '/repo/clients/ios/ShurikoVpnIos/IosKillSwitchAndRecovery.swift',
            '/repo/clients/ios/Tests/IosTestHelpers.swift',
            '/repo/clients/ios/Tests/IosKillSwitchAndRecoveryTests.swift',
            '-o',
            join(workDir, 'IosKillSwitchAndRecoveryTests'),
        ]);
        expect(runKs?.cmd).toEqual([join(workDir, 'IosKillSwitchAndRecoveryTests')]);
    });

    test('--portable cleans up temp dir even when compilation or test execution fails', () => {
        const compileFail = makeMockDeps({
            spawn: () => ({ exitCode: 1, stdout: '', stderr: 'compile error' }),
        });
        expect(runIosTests(['--portable'], compileFail.deps)).toBe(1);
        expect(compileFail.removedDirs).toEqual(compileFail.createdDirs);
        expect(
            compileFail.errors.some((e) => e.includes('Failed to compile BlindTokenIosTests')),
        ).toBe(true);

        let callCount = 0;
        const runFail = makeMockDeps({
            spawn: () => {
                callCount += 1;
                if (callCount === 2) {
                    return { exitCode: 1, stdout: '', stderr: 'FAIL [vector]' };
                }
                return { exitCode: 0, stdout: '', stderr: '' };
            },
        });
        expect(runIosTests(['--portable'], runFail.deps)).toBe(1);
        expect(runFail.removedDirs).toEqual(runFail.createdDirs);
        expect(runFail.errors.some((e) => e.includes('BlindTokenIosTests failed'))).toBe(true);
    });

    test('--apple fails cleanly on Linux without invoking swiftc or creating temp dirs', () => {
        const { deps, commands, createdDirs, errors } = makeMockDeps({ platform: 'linux' });
        const code = runIosTests(['--apple'], deps);
        expect(code).toBe(1);
        expect(commands).toEqual([]);
        expect(createdDirs).toEqual([]);
        expect(errors.some((e) => e.includes('requires macOS (darwin)'))).toBe(true);
    });

    test('--apple on macOS (darwin) compiles and runs ShurikoIosVpnManagerTests and PacketTunnelProviderTests with xcrun swiftc -O and cleans up', () => {
        const { deps, commands, createdDirs, removedDirs } = makeMockDeps({ platform: 'darwin' });
        const code = runIosTests(['--apple'], deps);
        expect(code).toBe(0);

        expect(createdDirs.length).toBe(1);
        const workDir = createdDirs[0] ?? '';
        expect(removedDirs).toEqual([workDir]);

        const appleTargets = getAppleTargets('/repo/clients/ios');
        expect(appleTargets.map((t) => t.name)).toEqual([
            'ShurikoIosVpnManagerTests',
            'PacketTunnelProviderTests',
        ]);

        expect(commands.length).toBe(4);
        const [compileMgr, runMgr, compilePtp, runPtp] = commands;
        expect(compileMgr?.cmd).toEqual([
            'xcrun',
            'swiftc',
            '-O',
            '/repo/clients/ios/ShurikoVpnIos/BlindTokenIos.swift',
            '/repo/clients/ios/ShurikoVpnIos/IosKillSwitchAndRecovery.swift',
            '/repo/clients/ios/ShurikoVpnIos/ShurikoIosVpnManager.swift',
            '/repo/clients/ios/Tests/IosTestHelpers.swift',
            '/repo/clients/ios/Tests/ShurikoIosVpnManagerTests.swift',
            '-o',
            join(workDir, 'ShurikoIosVpnManagerTests'),
        ]);
        expect(runMgr?.cmd).toEqual([join(workDir, 'ShurikoIosVpnManagerTests')]);
        expect(compilePtp?.cmd).toEqual([
            'xcrun',
            'swiftc',
            '-O',
            '/repo/clients/ios/ShurikoVpnIos/IosKillSwitchAndRecovery.swift',
            '/repo/clients/ios/ShurikoVpnIos/PacketTunnelProvider.swift',
            '/repo/clients/ios/Tests/IosTestHelpers.swift',
            '/repo/clients/ios/Tests/PacketTunnelProviderTests.swift',
            '-o',
            join(workDir, 'PacketTunnelProviderTests'),
        ]);
        expect(runPtp?.cmd).toEqual([join(workDir, 'PacketTunnelProviderTests')]);
    });

    test('--portable --apple on macOS runs both portable and Apple suites', () => {
        const { deps, commands, removedDirs, createdDirs } = makeMockDeps({ platform: 'darwin' });
        const code = runIosTests(['--portable', '--apple'], deps);
        expect(code).toBe(0);
        expect(commands.length).toBe(10);
        expect(removedDirs).toEqual(createdDirs);
    });

    test('missing Swift source file aborts cleanly and still removes temp dir', () => {
        const { deps, removedDirs, createdDirs, errors } = makeMockDeps({
            exists: (p) => !p.endsWith('BlindTokenIosTests.swift'),
        });
        const code = runIosTests(['--portable'], deps);
        expect(code).toBe(1);
        expect(removedDirs).toEqual(createdDirs);
        expect(errors.some((e) => e.includes('Missing Swift source file'))).toBe(true);
    });
});
