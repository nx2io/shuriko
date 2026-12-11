import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { HOST_DEFAULT_FORMATS, REPO_ROOT, WIX_CACHE_DIR } from '../config';
import type {
    PlatformBuildContext,
    PlatformPackager,
    PlatformPrepareContext,
    PlatformPrepareResult,
} from '../types';
import { runCommandCapture, tryRunCommand } from '../utils/command';
import { buildGradleInstaller } from '../utils/gradle';
import { isValidPackagingJdk, resolveDesktopJdk } from '../utils/jdk';

const WIX_PORTABLE_ZIP_URL =
    'https://github.com/wixtoolset/wix3/releases/download/wix3141rtm/wix314-binaries.zip';

export function resolveChocolateyBin(): string | null {
    const onPath = Bun.which('choco');
    if (onPath) return onPath;
    const defaultPath = 'C:\\ProgramData\\chocolatey\\bin\\choco.exe';
    if (existsSync(defaultPath)) return defaultPath;
    const chocoInstall = process.env.ChocolateyInstall?.trim();
    if (chocoInstall) {
        const candidate = join(chocoInstall, 'bin', 'choco.exe');
        if (existsSync(candidate)) return candidate;
    }
    return null;
}

export function resolveWindowsWixBinDir(): string | null {
    const candleOnPath = Bun.which('candle');
    if (candleOnPath && Bun.which('light')) {
        return dirname(candleOnPath);
    }
    const programFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
    const candidates = [
        process.env.WIX ? join(process.env.WIX, 'bin') : null,
        WIX_CACHE_DIR,
        join(programFilesX86, 'WiX Toolset v3.14', 'bin'),
        join(programFilesX86, 'WiX Toolset v3.11', 'bin'),
        join(programFiles, 'WiX Toolset v3.14', 'bin'),
    ].filter((d): d is string => Boolean(d));

    for (const dir of candidates) {
        if (existsSync(join(dir, 'candle.exe')) && existsSync(join(dir, 'light.exe'))) {
            return dir;
        }
    }
    return null;
}

function isWindowsAdmin(): boolean {
    const probe = runCommandCapture([
        'powershell.exe',
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        '([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)',
    ]);
    return probe.exitCode === 0 && probe.stdout.trim().toLowerCase() === 'true';
}

function runPowerShellElevatedOrDirect(script: string, dryRun: boolean): boolean {
    if (dryRun) {
        console.log(`$ (powershell) ${script}`);
        return true;
    }
    if (isWindowsAdmin()) {
        return tryRunCommand([
            'powershell.exe',
            '-NoProfile',
            '-ExecutionPolicy',
            'Bypass',
            '-Command',
            script,
        ]);
    }
    // Launch an elevated PowerShell window via UAC and wait for completion
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    return tryRunCommand([
        'powershell.exe',
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-Command',
        `Start-Process powershell.exe -Verb RunAs -Wait -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-EncodedCommand','${encoded}'`,
    ]);
}

function ensureChocolateyInstalled(dryRun: boolean): string | null {
    const existing = resolveChocolateyBin();
    if (existing) return existing;

    console.log('\n==> Chocolatey not found — installing Chocolatey automatically...');
    const installScript = [
        'Set-ExecutionPolicy Bypass -Scope Process -Force;',
        '[System.Net.ServicePointManager]::SecurityProtocol = [System.Net.ServicePointManager]::SecurityProtocol -bor 3072;',
        "iex ((New-Object System.Net.WebClient).DownloadString('https://community.chocolatey.org/install.ps1'))",
    ].join(' ');

    const ok = runPowerShellElevatedOrDirect(installScript, dryRun);
    if (dryRun) return 'C:\\ProgramData\\chocolatey\\bin\\choco.exe';
    if (!ok) {
        console.warn('[WARN] Automatic Chocolatey installation did not succeed.');
        return null;
    }
    return resolveChocolateyBin();
}

function installWindowsJdk(dryRun: boolean): void {
    const winget = Bun.which('winget');
    if (winget) {
        console.log('\n==> Auto-installing Temurin JDK 21 via winget...');
        const ok = tryRunCommand(
            [
                winget,
                'install',
                '--id',
                'EclipseAdoptium.Temurin.21.JDK',
                '-e',
                '--silent',
                '--accept-package-agreements',
                '--accept-source-agreements',
            ],
            { dryRun },
        );
        if (ok) return;
    }

    const choco = ensureChocolateyInstalled(dryRun);
    if (choco) {
        console.log('\n==> Auto-installing Temurin JDK 21 via Chocolatey...');
        runPowerShellElevatedOrDirect(`& '${choco}' install temurin21 -y --no-progress`, dryRun);
    }
}

async function downloadPortableWixFallback(dryRun: boolean): Promise<string | null> {
    console.log(
        `\n==> Downloading portable WiX Toolset 3.14.1 binaries into ${WIX_CACHE_DIR} (no admin required)...`,
    );
    if (dryRun) return WIX_CACHE_DIR;

    const response = await fetch(WIX_PORTABLE_ZIP_URL, { redirect: 'follow' });
    if (!response.ok) {
        console.warn(
            `[WARN] Failed to download portable WiX (${response.status} ${response.statusText}).`,
        );
        return null;
    }

    mkdirSync(WIX_CACHE_DIR, { recursive: true });
    const zipPath = join(WIX_CACHE_DIR, 'wix314-binaries.zip');
    writeFileSync(zipPath, new Uint8Array(await response.arrayBuffer()));

    const extracted = tryRunCommand([
        'powershell.exe',
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-Command',
        `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${WIX_CACHE_DIR.replace(/'/g, "''")}' -Force`,
    ]);
    rmSync(zipPath, { force: true });

    if (
        extracted &&
        existsSync(join(WIX_CACHE_DIR, 'candle.exe')) &&
        existsSync(join(WIX_CACHE_DIR, 'light.exe'))
    ) {
        return WIX_CACHE_DIR;
    }
    return null;
}

async function ensureWindowsWix(dryRun: boolean): Promise<string | null> {
    const existing = resolveWindowsWixBinDir();
    if (existing) return existing;

    const choco = ensureChocolateyInstalled(dryRun);
    if (choco) {
        console.log('\n==> Auto-installing WiX Toolset 3.14.1 via Chocolatey...');
        runPowerShellElevatedOrDirect(
            `& '${choco}' install wixtoolset --version=3.14.1 -y --no-progress`,
            dryRun,
        );
        if (dryRun) return 'C:\\Program Files (x86)\\WiX Toolset v3.14\\bin';
        const afterChoco = resolveWindowsWixBinDir();
        if (afterChoco) return afterChoco;
    }

    // Fallback: portable WiX v3.14.1 ZIP extracted locally into .cache/wix314
    return downloadPortableWixFallback(dryRun);
}

export const windowsPackager: PlatformPackager = {
    os: 'windows',
    defaultFormats: HOST_DEFAULT_FORMATS.windows,

    async prepare(ctx: PlatformPrepareContext): Promise<PlatformPrepareResult> {
        const extraEnv: Record<string, string | undefined> = {};
        const missing: string[] = [];
        let desktopJdk = ctx.desktopJdk;

        if (!desktopJdk && ctx.autoInstall) {
            installWindowsJdk(ctx.dryRun);
            if (!ctx.dryRun) {
                desktopJdk = resolveDesktopJdk('windows');
            }
        }

        if (!desktopJdk) {
            missing.push(
                'JDK 17+ with jlink.exe and jpackage.exe (install via: winget install EclipseAdoptium.Temurin.21.JDK, choco install temurin21, or set JAVA_HOME / DESKTOP_JAVA_HOME)',
            );
        } else if (
            !process.env.JAVA_HOME?.trim() ||
            !isValidPackagingJdk(process.env.JAVA_HOME.trim())
        ) {
            extraEnv.JAVA_HOME = desktopJdk.home;
        }

        const needsWix = ctx.formats.includes('exe') || ctx.formats.includes('msi');
        if (needsWix) {
            let wixBinDir = resolveWindowsWixBinDir();
            if (!wixBinDir && ctx.autoInstall) {
                wixBinDir = await ensureWindowsWix(ctx.dryRun);
            }
            if (!wixBinDir) {
                missing.push(
                    'WiX Toolset v3.x (candle.exe & light.exe — required by jpackage for .exe/.msi; install via: choco install wixtoolset --version=3.14.1 or WiX v3.14 release)',
                );
            } else if (!Bun.which('candle') || !Bun.which('light')) {
                const currentPath = process.env.PATH ?? process.env.Path ?? '';
                extraEnv.PATH = `${wixBinDir};${currentPath}`;
            }
        }

        if (!ctx.dryRun && missing.length > 0) {
            throw new Error(
                `Missing required Windows packaging tools:\n  - ${missing.join('\n  - ')}`,
            );
        }
        return { desktopJdk, gradleEnv: extraEnv };
    },

    async buildFormat(ctx: PlatformBuildContext): Promise<string[]> {
        if (ctx.format === 'appimage') {
            throw new Error('AppImage is a Linux-only format.');
        }
        return buildGradleInstaller({
            format: ctx.format,
            gradleCmd: ctx.gradleCmd,
            desktopJdk: ctx.desktopJdk,
            gradleEnv: ctx.gradleEnv,
            outDir: ctx.outDir,
            release: ctx.release,
            dryRun: ctx.dryRun,
        });
    },
};

export { REPO_ROOT };
