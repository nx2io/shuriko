import { describe, expect, test } from 'bun:test';
import { checkTools, type InstallDeps, javaMajor, phoneProblem } from './install-android-dev';

const SDK = '/home/dev/Android/Sdk';
const JAVA = '/opt/android-studio/jbr';
const PHONE = 'List of devices attached\nABC123\tdevice\n\n';

function makeDeps(options: {
    platform?: NodeJS.Platform;
    home?: string;
    env?: Record<string, string>;
    files?: Record<string, string>;
    dirs?: Record<string, string[]>;
    go?: 'ok' | 'old' | 'missing';
    adb?: string;
}): InstallDeps {
    const files = options.files ?? {
        [`${JAVA}/bin/javac`]: '',
        [`${JAVA}/release`]: 'JAVA_VERSION="21.0.8"\n',
        [`${SDK}/platform-tools/adb`]: '',
    };
    const dirs = options.dirs ?? {
        [SDK]: ['ndk', 'platforms'],
        [`${SDK}/platforms`]: ['android-36'],
        [`${SDK}/ndk`]: ['27.3.13750724'],
    };
    return {
        platform: options.platform ?? 'linux',
        clientsDir: '/repo/clients',
        home: options.home ?? '/home/dev',
        env: options.env ?? {},
        exists: (path) => path in files || path in dirs,
        isDirectory: (path) => path in dirs,
        readFile: (path) => files[path] ?? '',
        readDir: (path) => dirs[path] ?? [],
        which: (command) => (command === 'go' && options.go !== 'missing' ? '/bin/go' : null),
        capture: (cmd) => {
            if (cmd[0] === 'go') return options.go === 'old' ? null : 'go version go1.26.0';
            return cmd[1] === 'devices' ? (options.adb ?? PHONE) : null;
        },
        spawn: () => 0,
        log: () => {},
        warn: () => {},
        error: () => {},
    };
}

describe('install-android-dev', () => {
    test('finds the usual Linux and Mac locations without any setting', () => {
        expect(checkTools(makeDeps({}), true)).toEqual({
            tools: { sdkDir: SDK, javaHome: JAVA },
            problems: [],
        });

        const macSdk = '/Users/dev/Library/Android/sdk';
        const macJava = '/Applications/Android Studio.app/Contents/jbr/Contents/Home';
        const mac = makeDeps({
            platform: 'darwin',
            home: '/Users/dev',
            files: {
                [`${macJava}/bin/javac`]: '',
                [`${macJava}/release`]: 'JAVA_VERSION="21.0.8"\n',
                [`${macSdk}/platform-tools/adb`]: '',
            },
            dirs: {
                [macSdk]: ['ndk'],
                [`${macSdk}/platforms`]: ['android-36'],
                [`${macSdk}/ndk`]: ['27.3.13750724'],
            },
        });
        expect(checkTools(mac, true)).toEqual({
            tools: { sdkDir: macSdk, javaHome: macJava },
            problems: [],
        });
    });

    test('lists every missing part in one run', () => {
        const { tools, problems } = checkTools(
            makeDeps({ files: {}, dirs: { [SDK]: [] }, go: 'missing' }),
            true,
        );
        expect(tools).toBeNull();
        const text = problems.join('\n');
        for (const part of ['Go 1.26', 'Java 21', 'Android platform is', 'NDK', 'adb']) {
            expect(text).toContain(part);
        }
        expect(checkTools(makeDeps({ dirs: {} }), true).problems.join()).toContain('Android SDK');
    });

    test('reports an old Go, another Java version, and a wrong ANDROID_NDK_HOME', () => {
        expect(checkTools(makeDeps({ go: 'old' }), true).problems.join()).toContain('too old');
        expect(
            checkTools(
                makeDeps({
                    files: {
                        [`${JAVA}/bin/javac`]: '',
                        [`${JAVA}/release`]: 'JAVA_VERSION="17.0.1"\n',
                        [`${SDK}/platform-tools/adb`]: '',
                    },
                }),
                true,
            ).problems.join(),
        ).toContain('Java 21');
        expect(
            checkTools(makeDeps({ env: { ANDROID_NDK_HOME: '/gone' } }), true).problems.join(),
        ).toContain('/gone');
    });

    test('explains a missing or locked phone, and skips the phone for --no-install', () => {
        expect(phoneProblem(PHONE)).toBeNull();
        expect(phoneProblem('List of devices attached\nABC123\tunauthorized\n')).toContain('Allow');
        expect(phoneProblem('List of devices attached\n\n')).toContain('No phone found');
        const noPhone = makeDeps({ adb: 'List of devices attached\n\n' });
        expect(checkTools(noPhone, true).problems).toHaveLength(1);
        expect(checkTools(noPhone, false).problems).toEqual([]);
    });

    test('reads the major version from a JDK release file', () => {
        expect(javaMajor('IMPLEMENTOR="x"\nJAVA_VERSION="21.0.8"\n')).toBe(21);
        expect(javaMajor('')).toBeNull();
    });
});
