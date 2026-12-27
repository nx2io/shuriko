import {
    copyFileSync,
    cpSync,
    existsSync,
    mkdirSync,
    readdirSync,
    readFileSync,
    realpathSync,
    rmSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, delimiter, dirname, join, resolve } from 'node:path';
import {
    createDefaultDeps,
    detectAndroidSdk,
    type KotlinRunnerDeps,
    resolveGradleWrapper,
} from './test-kotlin';

// Pinned so that every checkout builds the engine with the same tool.
const GOMOBILE_VERSION = 'v0.0.0-20261210021432-8278c22f72ca';
const JAVA_MAJOR = 21;

const SIGN_IN_NOTE = [
    'In the app, sign in with an email and password. Guest mode does not work in this build:',
    'the live service only accepts guests from the Google Play version.',
].join('\n');

export interface Tools {
    sdkDir: string;
    javaHome: string;
}

export interface InstallDeps extends KotlinRunnerDeps {
    home: string;
    which: (command: string) => string | null;
    /** Runs a command and returns its output, or null when it fails. */
    capture: (cmd: string[], cwd: string) => string | null;
}

/** Turns `adb devices` output into a problem to show, or null when a phone is ready. */
export function phoneProblem(adbOutput: string): string | null {
    const states = adbOutput
        .split(/\r?\n/)
        .slice(1)
        .map((line) => line.trim().split(/\s+/)[1])
        .filter((state) => state !== undefined);
    if (states.includes('device')) {
        return null;
    }
    if (states.includes('unauthorized')) {
        return 'Your phone is connected but not allowed yet. Unlock it and accept "Allow USB debugging".';
    }
    return 'No phone found. Connect it by cable and turn on USB debugging (Settings > Developer options).';
}

export function javaMajor(releaseFile: string): number | null {
    const match = /^JAVA_VERSION="?(\d+)/m.exec(releaseFile);
    return match ? Number(match[1]) : null;
}

function findJavaHome(deps: InstallDeps): string | null {
    const candidates = [deps.env.JAVA_HOME?.trim() ?? ''];
    if (deps.platform === 'darwin') {
        candidates.push(
            '/Applications/Android Studio.app/Contents/jbr/Contents/Home',
            join(deps.home, 'Applications/Android Studio.app/Contents/jbr/Contents/Home'),
            deps.capture(['/usr/libexec/java_home', '-v', String(JAVA_MAJOR)], '/')?.trim() ?? '',
        );
    } else if (deps.platform === 'linux') {
        candidates.push(
            join(deps.home, 'android-studio/jbr'),
            '/opt/android-studio/jbr',
            '/usr/local/android-studio/jbr',
            '/snap/android-studio/current/jbr',
        );
        if (deps.isDirectory('/usr/lib/jvm')) {
            candidates.push(...deps.readDir('/usr/lib/jvm').map((n) => join('/usr/lib/jvm', n)));
        }
    } else if (deps.platform === 'win32') {
        candidates.push('C:\\Program Files\\Android\\Android Studio\\jbr');
    }
    const javac = deps.which('javac');
    if (javac) {
        candidates.push(dirname(dirname(javac)));
    }
    const exe = deps.platform === 'win32' ? 'javac.exe' : 'javac';
    return (
        candidates.find(
            (dir) =>
                dir !== '' &&
                deps.exists(join(dir, 'bin', exe)) &&
                deps.exists(join(dir, 'release')) &&
                javaMajor(deps.readFile(join(dir, 'release'))) === JAVA_MAJOR,
        ) ?? null
    );
}

function findSdkDir(deps: InstallDeps): string | null {
    const configured = detectAndroidSdk(deps).sdkDir;
    if (configured) {
        return deps.isDirectory(configured) ? configured : null;
    }
    const usual = {
        darwin: 'Library/Android/sdk',
        linux: 'Android/Sdk',
        win32: 'AppData/Local/Android/Sdk',
    }[deps.platform as string];
    const dir = usual ? join(deps.home, usual) : null;
    return dir && deps.isDirectory(dir) ? dir : null;
}

/** Looks for everything the build needs, so that one run lists all missing parts. */
export function checkTools(
    deps: InstallDeps,
    needPhone: boolean,
): { tools: Tools | null; problems: string[] } {
    const problems: string[] = [];
    const isFilled = (dir: string) => deps.isDirectory(dir) && deps.readDir(dir).length > 0;

    if (!deps.which('go')) {
        problems.push('Go 1.26 or newer is missing. Install it from https://go.dev/dl/');
    } else if (!deps.capture(['go', 'version'], join(deps.clientsDir, 'engine'))) {
        // go.mod asks for 1.26, and `go` fails here when it can neither meet nor download that.
        problems.push('Your Go is too old. Install Go 1.26 or newer from https://go.dev/dl/');
    }

    const javaHome = findJavaHome(deps);
    if (!javaHome) {
        problems.push(
            `Java ${JAVA_MAJOR} (JDK) is missing. Install Android Studio, which usually includes it, or set JAVA_HOME to a JDK ${JAVA_MAJOR}.`,
        );
    }

    const sdkDir = findSdkDir(deps);
    if (!sdkDir) {
        problems.push(
            'The Android SDK is missing. Install Android Studio and open it once, or set ANDROID_HOME to the SDK folder.',
        );
        return { tools: null, problems };
    }
    if (!isFilled(join(sdkDir, 'platforms'))) {
        problems.push(
            'The Android platform is missing. In Android Studio: SDK Manager > SDK Platforms > Android API 36.',
        );
    }
    const ndkHome = deps.env.ANDROID_NDK_HOME?.trim();
    if (ndkHome ? !isFilled(ndkHome) : !isFilled(join(sdkDir, 'ndk'))) {
        problems.push(
            ndkHome
                ? `ANDROID_NDK_HOME points to ${ndkHome}, which is empty or missing. Fix it or unset it.`
                : 'The Android NDK is missing. In Android Studio: SDK Manager > SDK Tools > NDK (Side by side).',
        );
    }
    if (needPhone) {
        const adb = join(sdkDir, 'platform-tools', deps.platform === 'win32' ? 'adb.exe' : 'adb');
        if (!deps.exists(adb)) {
            problems.push(
                'Android platform tools (adb) are missing. In Android Studio: SDK Manager > SDK Tools > Android SDK Platform-Tools.',
            );
        } else {
            const problem = phoneProblem(deps.capture([adb, 'devices'], sdkDir) ?? '');
            if (problem) {
                problems.push(problem);
            }
        }
    }
    return { tools: javaHome ? { sdkDir, javaHome } : null, problems };
}

/**
 * Builds the engine from a copy, because gomobile needs an extra entry in go.mod. The tracked
 * go.mod and go.sum stay as they are, also when the build is stopped halfway.
 */
function buildEngine(clientsDir: string, workDir: string, env: Record<string, string>): boolean {
    const source = join(clientsDir, 'engine');
    const copy = join(workDir, 'engine');
    const bin = join(workDir, 'bin');
    rmSync(copy, { recursive: true, force: true });
    cpSync(source, copy, {
        recursive: true,
        filter: (path) => path !== join(source, 'build') && basename(path) !== '.git',
    });
    mkdirSync(join(copy, 'build', 'android'), { recursive: true });

    const goEnv = { ...env, GOBIN: bin, PATH: `${bin}${delimiter}${env.PATH}` };
    const aar = join('build', 'android', 'shuriko-engine.aar');
    const steps = [
        ['go', 'install', `golang.org/x/mobile/cmd/gomobile@${GOMOBILE_VERSION}`],
        ['go', 'install', `golang.org/x/mobile/cmd/gobind@${GOMOBILE_VERSION}`],
        ['go', 'get', `golang.org/x/mobile/bind@${GOMOBILE_VERSION}`],
        // Keep in line with the android-aar target in clients/engine/Makefile.
        [
            join(bin, process.platform === 'win32' ? 'gomobile.exe' : 'gomobile'),
            'bind',
            '-target=android/arm64,android/amd64',
            '-androidapi=26',
            '-trimpath',
            '-ldflags=-s -w',
            '-javapkg=dev.shuriko.vpn.engine',
            '-o',
            aar,
            './pkg/mobile',
        ],
    ];
    if (!steps.every((cmd) => run(cmd, copy, goEnv))) {
        return false;
    }
    const libs = join(clientsDir, 'android', 'libs');
    mkdirSync(libs, { recursive: true });
    copyFileSync(join(copy, aar), join(libs, 'shuriko-engine.aar'));
    return true;
}

function run(cmd: string[], cwd: string, env: Record<string, string>): boolean {
    const result = Bun.spawnSync(cmd, {
        cwd,
        env,
        stdout: 'inherit',
        stderr: 'inherit',
        stdin: 'inherit',
    });
    return result.exitCode === 0;
}

function main(args: string[]): number {
    const unknown = args.filter((arg) => arg !== '--no-install');
    if (unknown.length > 0) {
        console.error(`Unknown argument: ${unknown.join(' ')}`);
        console.error('Usage: bun run app:install:dev [--no-install]');
        return 1;
    }
    const install = !args.includes('--no-install');
    const deps: InstallDeps = {
        ...createDefaultDeps(),
        exists: existsSync,
        readDir: (path) => readdirSync(path),
        readFile: (path) => readFileSync(path, 'utf8'),
        home: homedir(),
        which: (command) => {
            const path = Bun.which(command);
            return path && realpathSync(path);
        },
        capture: (cmd, cwd) => {
            try {
                const result = Bun.spawnSync(cmd, { cwd, stderr: 'ignore' });
                return result.exitCode === 0 ? result.stdout.toString() : null;
            } catch {
                return null;
            }
        },
    };

    const { tools, problems } = checkTools(deps, install);
    if (!tools || problems.length > 0) {
        console.error('Not ready to build yet:');
        for (const problem of problems) {
            console.error(`  - ${problem}`);
        }
        return 1;
    }
    const env = {
        ...(process.env as Record<string, string>),
        ANDROID_HOME: tools.sdkDir,
        JAVA_HOME: tools.javaHome,
        PATH: `${join(tools.javaHome, 'bin')}${delimiter}${process.env.PATH}`,
    };

    console.log('1/2 Building the VPN engine. The first run also downloads its parts.');
    const workDir = join(resolve(import.meta.dir, '..'), '.cache', 'android-engine');
    if (!buildEngine(deps.clientsDir, workDir, env)) {
        console.error('The VPN engine did not build. The reason is in the lines above.');
        return 1;
    }
    console.log(`2/2 Building the app${install ? ' and installing it on your phone' : ''}.`);
    const task = install ? ':android:installDevDebug' : ':android:assembleDevDebug';
    if (!run([...resolveGradleWrapper(deps), task], deps.clientsDir, env)) {
        console.error('The app did not build or install. The reason is in the lines above.');
        return 1;
    }
    console.log(
        install
            ? '\nInstalled as a separate test app, next to the Google Play version.'
            : '\nBuilt: clients/android/build/outputs/apk/dev/debug/android-dev-debug.apk',
    );
    console.log(SIGN_IN_NOTE);
    return 0;
}

if (import.meta.main) {
    process.exit(main(process.argv.slice(2)));
}
