import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import {
    detectAndroidSdk,
    isCiEnv,
    type KotlinRunnerDeps,
    parseArgs,
    parseSdkDirFromProperties,
    runKotlinTests,
} from './test-kotlin';

function makeMockDeps(options?: {
    platform?: NodeJS.Platform;
    env?: Record<string, string | undefined>;
    files?: Record<string, string>;
    dirs?: Record<string, string[]>;
    spawnExitCode?: number;
}): {
    deps: KotlinRunnerDeps;
    spawned: Array<{ cmd: string[]; cwd: string }>;
    logs: string[];
    warnings: string[];
    errors: string[];
} {
    const clientsDir = '/repo/clients';
    const files = new Map<string, string>(Object.entries(options?.files ?? {}));
    const dirs = new Map<string, string[]>(Object.entries(options?.dirs ?? {}));
    if (!files.has(join(clientsDir, 'gradlew'))) {
        files.set(join(clientsDir, 'gradlew'), '#!/bin/sh\n');
    }
    if (!files.has(join(clientsDir, 'gradlew.bat'))) {
        files.set(join(clientsDir, 'gradlew.bat'), '@echo off\n');
    }

    const spawned: Array<{ cmd: string[]; cwd: string }> = [];
    const logs: string[] = [];
    const warnings: string[] = [];
    const errors: string[] = [];

    const deps: KotlinRunnerDeps = {
        platform: options?.platform ?? 'linux',
        clientsDir,
        env: options?.env ?? {},
        exists: (path) => files.has(path) || dirs.has(path),
        isDirectory: (path) => dirs.has(path),
        readFile: (path) => {
            const content = files.get(path);
            if (content === undefined) {
                throw new Error(`ENOENT: ${path}`);
            }
            return content;
        },
        readDir: (path) => {
            const entries = dirs.get(path);
            if (!entries) {
                throw new Error(`ENOENT: ${path}`);
            }
            return entries;
        },
        spawn: (cmd, cwd) => {
            spawned.push({ cmd, cwd });
            return options?.spawnExitCode ?? 0;
        },
        log: (msg) => logs.push(msg),
        warn: (msg) => warnings.push(msg),
        error: (msg) => errors.push(msg),
    };

    return { deps, spawned, logs, warnings, errors };
}

describe('scripts/test-kotlin', () => {
    test('parseArgs and isCiEnv handle flags and CI environment variables', () => {
        expect(parseArgs([])).toEqual({ strictAndroid: false, help: false });
        expect(parseArgs(['--strict-android'])).toEqual({ strictAndroid: true, help: false });
        expect(parseArgs(['--help'])).toEqual({ strictAndroid: false, help: true });
        expect(parseArgs(['-h'])).toEqual({ strictAndroid: false, help: true });
        expect(() => parseArgs(['--bogus'])).toThrow('Unknown argument: --bogus');

        expect(isCiEnv({})).toBe(false);
        expect(isCiEnv({ CI: 'false' })).toBe(false);
        expect(isCiEnv({ CI: 'true' })).toBe(true);
        expect(isCiEnv({ CI: '1' })).toBe(true);
    });

    test('parseSdkDirFromProperties parses sdk.dir and ignores comments or blank lines', () => {
        const content = [
            '# Auto-generated',
            '',
            'ndk.dir=/opt/ndk',
            'sdk.dir=/opt/android-sdk',
        ].join('\n');
        expect(parseSdkDirFromProperties(content)).toBe('/opt/android-sdk');
        expect(parseSdkDirFromProperties('sdk.dir=C\\:\\\\Android\\\\Sdk')).toBe(
            'C:\\Android\\Sdk',
        );
        expect(parseSdkDirFromProperties('# sdk.dir=/ignored\nsdk.dir=   ')).toBeNull();
    });

    test('detectAndroidSdk follows clients/settings.gradle.kts precedence order', () => {
        const { deps: localPropsDeps } = makeMockDeps({
            files: {
                '/repo/clients/local.properties': 'sdk.dir=/sdk/root-local\n',
                '/repo/clients/android/local.properties': 'sdk.dir=/sdk/android-local\n',
            },
            dirs: {
                '/sdk/root-local/platforms': ['android-36'],
                '/sdk/android-local/platforms': ['android-35'],
            },
            env: {
                ANDROID_HOME: '/sdk/env-home',
                ANDROID_SDK_ROOT: '/sdk/env-root',
            },
        });
        expect(detectAndroidSdk(localPropsDeps)).toEqual({
            sdkDir: '/sdk/root-local',
            source: 'local.properties',
            hasAndroidPlatforms: true,
            platformsDir: '/sdk/root-local/platforms',
        });

        const { deps: androidPropsDeps } = makeMockDeps({
            files: {
                '/repo/clients/android/local.properties': 'sdk.dir=/sdk/android-local\n',
            },
            dirs: {
                '/sdk/android-local/platforms': ['android-36'],
            },
            env: {
                ANDROID_HOME: '/sdk/env-home',
            },
        });
        expect(detectAndroidSdk(androidPropsDeps)).toEqual({
            sdkDir: '/sdk/android-local',
            source: 'android/local.properties',
            hasAndroidPlatforms: true,
            platformsDir: '/sdk/android-local/platforms',
        });

        const { deps: envHomeDeps } = makeMockDeps({
            env: {
                ANDROID_HOME: '/sdk/env-home',
                ANDROID_SDK_ROOT: '/sdk/env-root',
            },
            dirs: {
                '/sdk/env-home/platforms': ['android-36'],
            },
        });
        expect(detectAndroidSdk(envHomeDeps)).toEqual({
            sdkDir: '/sdk/env-home',
            source: 'ANDROID_HOME',
            hasAndroidPlatforms: true,
            platformsDir: '/sdk/env-home/platforms',
        });

        const { deps: envRootEmptyDeps } = makeMockDeps({
            env: {
                ANDROID_SDK_ROOT: '/sdk/env-root',
            },
            dirs: {
                '/sdk/env-root/platforms': [],
            },
        });
        expect(detectAndroidSdk(envRootEmptyDeps)).toEqual({
            sdkDir: '/sdk/env-root',
            source: 'ANDROID_SDK_ROOT',
            hasAndroidPlatforms: false,
            platformsDir: '/sdk/env-root/platforms',
        });
    });

    test('runs :core:test :desktop:test :android:testDevDebugUnitTest when Android SDK platforms exist', () => {
        const { deps, spawned, logs, warnings } = makeMockDeps({
            env: { ANDROID_HOME: '/opt/android-sdk' },
            dirs: { '/opt/android-sdk/platforms': ['android-36'] },
        });
        const exitCode = runKotlinTests([], deps);
        expect(exitCode).toBe(0);
        expect(warnings).toEqual([]);
        expect(logs.some((l) => l.includes('ANDROID_HOME'))).toBe(true);
        expect(spawned).toEqual([
            {
                cmd: [
                    'sh',
                    '/repo/clients/gradlew',
                    ':core:test',
                    ':desktop:test',
                    ':android:testDevDebugUnitTest',
                ],
                cwd: '/repo/clients',
            },
        ]);
    });

    test('warns and runs :core:test :desktop:test when Android SDK is missing outside CI', () => {
        const { deps, spawned, warnings, errors } = makeMockDeps({
            env: {},
        });
        const exitCode = runKotlinTests([], deps);
        expect(exitCode).toBe(0);
        expect(errors).toEqual([]);
        expect(warnings.length).toBe(1);
        expect(warnings[0]).toContain('skipping :android:testDevDebugUnitTest');
        expect(spawned).toEqual([
            {
                cmd: ['sh', '/repo/clients/gradlew', ':core:test', ':desktop:test'],
                cwd: '/repo/clients',
            },
        ]);
    });

    test('fails loudly when CI=true or --strict-android is set without Android SDK platforms', () => {
        const ciRun = makeMockDeps({
            env: { CI: 'true', ANDROID_HOME: '/opt/empty-sdk' },
            dirs: { '/opt/empty-sdk/platforms': [] },
        });
        expect(runKotlinTests([], ciRun.deps)).toBe(1);
        expect(ciRun.spawned).toEqual([]);
        expect(ciRun.errors.some((e) => e.includes('strict/CI mode'))).toBe(true);

        const strictFlagRun = makeMockDeps({
            env: {},
        });
        expect(runKotlinTests(['--strict-android'], strictFlagRun.deps)).toBe(1);
        expect(strictFlagRun.spawned).toEqual([]);
        expect(strictFlagRun.errors.some((e) => e.includes('strict/CI mode'))).toBe(true);
    });

    test('uses gradlew.bat on Windows, handles --help, and propagates Gradle failures', () => {
        const helpRun = makeMockDeps();
        expect(runKotlinTests(['--help'], helpRun.deps)).toBe(0);
        expect(helpRun.spawned).toEqual([]);
        expect(helpRun.logs.some((l) => l.includes('--strict-android'))).toBe(true);

        const badFlagRun = makeMockDeps();
        expect(runKotlinTests(['--unknown'], badFlagRun.deps)).toBe(1);
        expect(badFlagRun.spawned).toEqual([]);

        const winRun = makeMockDeps({
            platform: 'win32',
            env: { ANDROID_HOME: 'C:\\Android\\Sdk' },
            dirs: { 'C:\\Android\\Sdk\\platforms': ['android-36'] },
            spawnExitCode: 2,
        });
        expect(runKotlinTests([], winRun.deps)).toBe(2);
        expect(winRun.spawned).toEqual([
            {
                cmd: [
                    'cmd.exe',
                    '/c',
                    '/repo/clients/gradlew.bat',
                    ':core:test',
                    ':desktop:test',
                    ':android:testDevDebugUnitTest',
                ],
                cwd: '/repo/clients',
            },
        ]);
    });
});
