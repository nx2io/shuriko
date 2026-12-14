import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix, resolve, win32 } from 'node:path';

function joinForPlatform(platform: NodeJS.Platform, ...parts: string[]): string {
    return platform === 'win32' ? win32.join(...parts) : posix.join(...parts);
}

export interface KotlinCliArgs {
    strictAndroid: boolean;
    help: boolean;
}

export interface AndroidSdkDetection {
    sdkDir: string | null;
    source:
        | 'local.properties'
        | 'android/local.properties'
        | 'ANDROID_HOME'
        | 'ANDROID_SDK_ROOT'
        | null;
    hasAndroidPlatforms: boolean;
    platformsDir: string | null;
}

export interface KotlinRunnerDeps {
    platform: NodeJS.Platform;
    clientsDir: string;
    env: Record<string, string | undefined>;
    exists: (path: string) => boolean;
    isDirectory: (path: string) => boolean;
    readFile: (path: string) => string;
    readDir: (path: string) => string[];
    spawn: (cmd: string[], cwd: string) => number;
    log: (message: string) => void;
    warn: (message: string) => void;
    error: (message: string) => void;
}

export function parseArgs(args: string[]): KotlinCliArgs {
    let strictAndroid = false;
    let help = false;

    for (const arg of args) {
        if (arg === '--strict-android') {
            strictAndroid = true;
        } else if (arg === '--help' || arg === '-h') {
            help = true;
        } else {
            throw new Error(`Unknown argument: ${arg}`);
        }
    }

    return { strictAndroid, help };
}

export function parseSdkDirFromProperties(content: string): string | null {
    for (const rawLine of content.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#') || line.startsWith('!')) {
            continue;
        }
        const sepIdx = line.search(/[=:]/);
        if (sepIdx <= 0) {
            continue;
        }
        const key = line.slice(0, sepIdx).trim();
        if (key !== 'sdk.dir') {
            continue;
        }
        const rawValue = line.slice(sepIdx + 1).trim();
        if (!rawValue) {
            return null;
        }
        // Unescape Java .properties backslashes (e.g. Windows C\:\\Android\\Sdk)
        const unescaped = rawValue.replace(/\\([:\\ ])/g, '$1').replace(/\\\\/g, '\\');
        return unescaped.trim() || null;
    }
    return null;
}

function readSdkFromPropertiesFile(
    filePath: string,
    deps: Pick<KotlinRunnerDeps, 'exists' | 'isDirectory' | 'readFile'>,
): string | null {
    if (!deps.exists(filePath) || deps.isDirectory(filePath)) {
        return null;
    }
    try {
        return parseSdkDirFromProperties(deps.readFile(filePath));
    } catch {
        return null;
    }
}

export function detectAndroidSdk(deps: KotlinRunnerDeps): AndroidSdkDetection {
    const candidates: Array<{
        source: Exclude<AndroidSdkDetection['source'], null>;
        value: string | null;
    }> = [
        {
            source: 'local.properties',
            value: readSdkFromPropertiesFile(join(deps.clientsDir, 'local.properties'), deps),
        },
        {
            source: 'android/local.properties',
            value: readSdkFromPropertiesFile(
                join(deps.clientsDir, 'android', 'local.properties'),
                deps,
            ),
        },
        {
            source: 'ANDROID_HOME',
            value: deps.env.ANDROID_HOME?.trim() || null,
        },
        {
            source: 'ANDROID_SDK_ROOT',
            value: deps.env.ANDROID_SDK_ROOT?.trim() || null,
        },
    ];

    const chosen = candidates.find((c) => c.value !== null) ?? null;
    if (!chosen?.value) {
        return {
            sdkDir: null,
            source: null,
            hasAndroidPlatforms: false,
            platformsDir: null,
        };
    }

    const platformsDir = joinForPlatform(deps.platform, chosen.value, 'platforms');
    let hasAndroidPlatforms = false;
    if (deps.exists(platformsDir) && deps.isDirectory(platformsDir)) {
        try {
            hasAndroidPlatforms = deps.readDir(platformsDir).length > 0;
        } catch {
            hasAndroidPlatforms = false;
        }
    }

    return {
        sdkDir: chosen.value,
        source: chosen.source,
        hasAndroidPlatforms,
        platformsDir,
    };
}

export function isCiEnv(env: Record<string, string | undefined>): boolean {
    const raw = (env.CI ?? '').trim().toLowerCase();
    return raw === 'true' || raw === '1' || raw === 'yes';
}

export function createDefaultDeps(): KotlinRunnerDeps {
    const repoRoot = resolve(import.meta.dir, '..');
    const clientsDir = join(repoRoot, 'clients');

    return {
        platform: process.platform,
        clientsDir,
        env: process.env,
        exists: (target) => existsSync(target),
        isDirectory: (target) => {
            try {
                return statSync(target).isDirectory();
            } catch {
                return false;
            }
        },
        readFile: (target) => readFileSync(target, 'utf8'),
        readDir: (target) => readdirSync(target),
        spawn: (cmd, cwd) => {
            const res = Bun.spawnSync(cmd, {
                cwd,
                env: process.env,
                stdout: 'inherit',
                stderr: 'inherit',
                stdin: 'inherit',
            });
            return res.exitCode ?? 1;
        },
        log: (msg) => console.log(msg),
        warn: (msg) => console.warn(msg),
        error: (msg) => console.error(msg),
    };
}

export function resolveGradleWrapper(deps: KotlinRunnerDeps): string[] {
    if (deps.platform === 'win32') {
        const wrapperBat = join(deps.clientsDir, 'gradlew.bat');
        if (!deps.exists(wrapperBat)) {
            throw new Error(`Missing Gradle wrapper: ${wrapperBat}`);
        }
        return ['cmd.exe', '/c', wrapperBat];
    }
    const wrapper = join(deps.clientsDir, 'gradlew');
    if (!deps.exists(wrapper)) {
        throw new Error(`Missing Gradle wrapper: ${wrapper}`);
    }
    return ['sh', wrapper];
}

export function runKotlinTests(
    argv: string[],
    deps: KotlinRunnerDeps = createDefaultDeps(),
): number {
    let parsed: KotlinCliArgs;
    try {
        parsed = parseArgs(argv);
    } catch (err) {
        deps.error(err instanceof Error ? err.message : String(err));
        return 1;
    }

    if (parsed.help) {
        deps.log('Usage: bun run scripts/test-kotlin.ts [--strict-android]');
        deps.log(
            '  --strict-android  Fail if Android SDK platforms are missing (also enforced when CI=true)',
        );
        return 0;
    }

    const sdk = detectAndroidSdk(deps);
    const strict = parsed.strictAndroid || isCiEnv(deps.env);
    const tasks = [':core:test', ':desktop:test'];

    if (sdk.hasAndroidPlatforms) {
        deps.log(
            `Android SDK detected via ${sdk.source} (${sdk.sdkDir}); running :core:test :desktop:test :android:testDevDebugUnitTest.`,
        );
        tasks.push(':android:testDevDebugUnitTest');
    } else {
        const reason = sdk.sdkDir
            ? `Android SDK (${sdk.source}=${sdk.sdkDir}) has no installed platforms under ${sdk.platformsDir}`
            : 'No Android SDK configured (checked clients/local.properties, clients/android/local.properties, ANDROID_HOME, ANDROID_SDK_ROOT)';
        if (strict) {
            deps.error(
                `Android unit tests cannot be skipped in strict/CI mode: ${reason}. Install an Android SDK platform (e.g. platforms;android-36) or set ANDROID_HOME.`,
            );
            return 1;
        }
        deps.warn(
            `Warning: ${reason}; running :core:test and :desktop:test only (skipping :android:testDevDebugUnitTest).`,
        );
    }

    let gradleCmd: string[];
    try {
        gradleCmd = resolveGradleWrapper(deps);
    } catch (err) {
        deps.error(err instanceof Error ? err.message : String(err));
        return 1;
    }

    return deps.spawn([...gradleCmd, ...tasks], deps.clientsDir);
}

if (import.meta.main) {
    process.exit(runKotlinTests(process.argv.slice(2)));
}
