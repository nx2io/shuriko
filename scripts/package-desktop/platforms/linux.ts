import { chmodSync, cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
    APPIMAGE_RUNTIME_MODULES,
    APPIMAGE_TOOL_CACHE_DIR,
    CLIENTS_DIR,
    HOST_DEFAULT_FORMATS,
    ICON_PNG_SOURCE,
    REPO_ROOT,
} from '../config';
import type {
    JdkCandidate,
    PackageFormat,
    PlatformBuildContext,
    PlatformPackager,
    PlatformPrepareContext,
    PlatformPrepareResult,
} from '../types';
import { runCommand, tryRunCommand } from '../utils/command';
import { appendDesktopPackageArgs, buildGradleInstaller } from '../utils/gradle';
import { resolveDesktopJdk } from '../utils/jdk';

type LinuxPkgManager = 'apt' | 'pacman' | 'dnf' | 'zypper' | 'apk';

interface LinuxToolRequirement {
    binary: string;
    label: string;
    packages: Record<LinuxPkgManager, string[]>;
}

const LINUX_TOOLS: Record<
    'objcopy' | 'dpkg' | 'fakeroot' | 'rpmbuild' | 'jdk',
    LinuxToolRequirement
> = {
    objcopy: {
        binary: 'objcopy',
        label: 'objcopy (binutils — required by Compose jlink --strip-debug)',
        packages: {
            apt: ['binutils'],
            pacman: ['binutils'],
            dnf: ['binutils'],
            zypper: ['binutils'],
            apk: ['binutils'],
        },
    },
    dpkg: {
        binary: 'dpkg-deb',
        label: 'dpkg-deb (dpkg — required for .deb packaging)',
        packages: {
            apt: ['dpkg'],
            pacman: ['dpkg'],
            dnf: ['dpkg'],
            zypper: ['dpkg'],
            apk: ['dpkg'],
        },
    },
    fakeroot: {
        binary: 'fakeroot',
        label: 'fakeroot (required for .deb packaging)',
        packages: {
            apt: ['fakeroot'],
            pacman: ['fakeroot'],
            dnf: ['fakeroot'],
            zypper: ['fakeroot'],
            apk: ['fakeroot'],
        },
    },
    rpmbuild: {
        binary: 'rpmbuild',
        label: 'rpmbuild (rpm-tools / rpm — required for .rpm packaging)',
        packages: {
            apt: ['rpm'],
            pacman: ['rpm-tools'],
            dnf: ['rpm-build'],
            zypper: ['rpm-build'],
            apk: ['rpm'],
        },
    },
    jdk: {
        binary: 'jpackage',
        label: 'JDK 17+ with jlink & jpackage',
        packages: {
            apt: ['openjdk-21-jdk'],
            pacman: ['jdk-openjdk'],
            dnf: ['java-21-openjdk-devel'],
            zypper: ['java-21-openjdk-devel'],
            apk: ['openjdk21'],
        },
    },
};

export function detectLinuxPackageManager(
    whichFn: (bin: string) => string | null = (bin) => Bun.which(bin),
): LinuxPkgManager | null {
    if (whichFn('apt-get')) return 'apt';
    if (whichFn('pacman')) return 'pacman';
    if (whichFn('dnf')) return 'dnf';
    if (whichFn('zypper')) return 'zypper';
    if (whichFn('apk')) return 'apk';
    return null;
}

export function buildLinuxInstallCommands(
    pm: LinuxPkgManager,
    packages: string[],
    isRoot: boolean,
): string[][] {
    const uniquePkgs = [...new Set(packages)];
    if (uniquePkgs.length === 0) return [];
    const sudo = isRoot ? [] : ['sudo'];
    switch (pm) {
        case 'apt':
            return [
                [...sudo, 'apt-get', 'update'],
                [...sudo, 'apt-get', 'install', '-y', ...uniquePkgs],
            ];
        case 'pacman':
            return [[...sudo, 'pacman', '-S', '--noconfirm', '--needed', ...uniquePkgs]];
        case 'dnf':
            return [[...sudo, 'dnf', 'install', '-y', ...uniquePkgs]];
        case 'zypper':
            return [[...sudo, 'zypper', '--non-interactive', 'install', ...uniquePkgs]];
        case 'apk':
            return [[...sudo, 'apk', 'add', ...uniquePkgs]];
    }
}

function collectMissingLinuxTools(
    formats: PackageFormat[],
    desktopJdk: JdkCandidate | null,
): LinuxToolRequirement[] {
    const missing: LinuxToolRequirement[] = [];
    if (!desktopJdk) {
        missing.push(LINUX_TOOLS.jdk);
    }
    if (!Bun.which('objcopy')) {
        missing.push(LINUX_TOOLS.objcopy);
    }
    if (formats.includes('deb')) {
        if (!Bun.which('dpkg-deb')) missing.push(LINUX_TOOLS.dpkg);
        if (!Bun.which('fakeroot')) missing.push(LINUX_TOOLS.fakeroot);
    }
    if (formats.includes('rpm')) {
        if (!Bun.which('rpmbuild')) missing.push(LINUX_TOOLS.rpmbuild);
    }
    return missing;
}

function linuxAppImageArch(): { appImageArch: string; fileArch: string } {
    switch (process.arch) {
        case 'x64':
            return { appImageArch: 'x86_64', fileArch: 'x86_64' };
        case 'arm64':
            return { appImageArch: 'aarch64', fileArch: 'aarch64' };
        default:
            throw new Error(`Unsupported Linux CPU architecture for AppImage: ${process.arch}`);
    }
}

async function resolveAppImageTool(
    dryRun: boolean,
): Promise<{ path: string; isAppImageBinary: boolean }> {
    const fromEnv = process.env.APPIMAGETOOL?.trim();
    if (fromEnv && existsSync(fromEnv)) {
        return { path: fromEnv, isAppImageBinary: fromEnv.endsWith('.AppImage') };
    }

    const onPath = Bun.which('appimagetool');
    if (onPath) {
        return { path: onPath, isAppImageBinary: onPath.endsWith('.AppImage') };
    }

    const { appImageArch } = linuxAppImageArch();
    const cachedTool = join(APPIMAGE_TOOL_CACHE_DIR, `appimagetool-${appImageArch}.AppImage`);
    if (existsSync(cachedTool)) {
        return { path: cachedTool, isAppImageBinary: true };
    }

    const downloadUrl = `https://github.com/AppImage/appimagetool/releases/download/continuous/appimagetool-${appImageArch}.AppImage`;
    console.log(`Downloading appimagetool from ${downloadUrl}...`);
    if (dryRun) {
        return { path: cachedTool, isAppImageBinary: true };
    }

    mkdirSync(APPIMAGE_TOOL_CACHE_DIR, { recursive: true });
    const response = await fetch(downloadUrl, { redirect: 'follow' });
    if (!response.ok) {
        throw new Error(
            `Failed to download appimagetool (${response.status} ${response.statusText}) from ${downloadUrl}. ` +
                `Install appimagetool manually or set APPIMAGETOOL=/path/to/appimagetool.`,
        );
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    writeFileSync(cachedTool, bytes);
    chmodSync(cachedTool, 0o755);
    return { path: cachedTool, isAppImageBinary: true };
}

/**
 * Generates a direct JVM launcher script for the AppImage that bypasses jpackage's native
 * libapplauncher.so entirely (eliminating JDK-8348560 SIGABRT crashes on JDK 21).
 */
function buildAppImageLauncherScript(packageName: string, defaultMainClass: string): string {
    return `#!/usr/bin/env bash
set -euo pipefail

HERE="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
if [[ "$HERE" == */usr/bin ]]; then
    HERE="$(cd "$HERE/../.." && pwd)"
fi

RUNTIME_JAVA="$HERE/usr/lib/runtime/bin/java"
APP_DIR="$HERE/usr/lib/app"
CFG_FILE="$APP_DIR/${packageName}.cfg"

# Preserve stderr diagnostics when launched from Nautilus / AppImageLauncher (no TTY)
if [[ ! -t 2 ]]; then
    LOG_DIR="\${XDG_STATE_HOME:-$HOME/.local/state}/shuriko-vpn"
    mkdir -p "$LOG_DIR" 2>/dev/null || true
    exec >>"$LOG_DIR/appimage.log" 2>&1
    printf '\\n=== ShurikoVPN AppImage launch %s ===\\n' "$(date -Is 2>/dev/null || date)"
fi

if [[ ! -x "$RUNTIME_JAVA" ]]; then
    echo "[ShurikoVPN] Bundled Java runtime not found at: $RUNTIME_JAVA" >&2
    exit 1
fi

# Improve Compose/AWT window rendering under tiling Wayland/XWayland compositors (Hyprland, Sway, Omarchy)
export _JAVA_AWT_WM_NONREPARENTING="\${_JAVA_AWT_WM_NONREPARENTING:-1}"

MAIN_CLASS="${defaultMainClass}"
CLASSPATH=""
JVM_OPTS=()

expand_cfg_tokens() {
    local val="$1"
    val="\${val//\\$APPDIR/$APP_DIR}"
    val="\${val//\\$ROOTDIR/$HERE/usr}"
    printf '%s' "$val"
}

if [[ -f "$CFG_FILE" ]]; then
    while IFS= read -r raw_line || [[ -n "$raw_line" ]]; do
        line="\${raw_line%$'\\r'}"
        [[ -z "$line" || "$line" == \\[* || "$line" == \\#* ]] && continue
        case "$line" in
            app.mainclass=*)
                MAIN_CLASS="\${line#app.mainclass=}"
                ;;
            app.classpath=*)
                entry="$(expand_cfg_tokens "\${line#app.classpath=}")"
                if [[ -n "$entry" ]]; then
                    CLASSPATH="\${CLASSPATH:+$CLASSPATH:}$entry"
                fi
                ;;
            app.mainjar=*)
                entry="$(expand_cfg_tokens "\${line#app.mainjar=}")"
                if [[ -n "$entry" ]]; then
                    [[ "$entry" != /* ]] && entry="$APP_DIR/$entry"
                    CLASSPATH="\${CLASSPATH:+$CLASSPATH:}$entry"
                fi
                ;;
            java-options=*)
                opt="$(expand_cfg_tokens "\${line#java-options=}")"
                if [[ -n "$opt" ]]; then
                    JVM_OPTS+=("$opt")
                fi
                ;;
        esac
    done < "$CFG_FILE"
fi

if [[ -z "$CLASSPATH" ]]; then
    shopt -s nullglob
    for jar in "$APP_DIR"/*.jar; do
        CLASSPATH="\${CLASSPATH:+$CLASSPATH:}$jar"
    done
    shopt -u nullglob
fi

if [[ -z "$CLASSPATH" ]]; then
    echo "[ShurikoVPN] No application JARs found under: $APP_DIR" >&2
    exit 1
fi

# Ensure Skiko and Compose resources properties point at the mounted AppDir
has_skiko_opt=0
has_res_opt=0
for opt in "\${JVM_OPTS[@]}"; do
    [[ "$opt" == -Dskiko.library.path=* ]] && has_skiko_opt=1
    [[ "$opt" == -Dcompose.application.resources.dir=* ]] && has_res_opt=1
done
if [[ "$has_skiko_opt" -eq 0 ]]; then
    JVM_OPTS+=("-Dskiko.library.path=$APP_DIR")
fi
if [[ "$has_res_opt" -eq 0 && -d "$APP_DIR/resources" ]]; then
    JVM_OPTS+=("-Dcompose.application.resources.dir=$APP_DIR/resources")
fi

exec "$RUNTIME_JAVA" "\${JVM_OPTS[@]}" -cp "$CLASSPATH" "$MAIN_CLASS" "$@"
`;
}

async function buildLinuxAppImage(ctx: PlatformBuildContext): Promise<string> {
    const { gradleCmd, desktopJdk, gradleEnv, metadata, outDir, release, dryRun } = ctx;
    const { packageName, packageVersion, mainClass } = metadata;
    const task = release ? ':desktop:createReleaseDistributable' : ':desktop:createDistributable';
    const variantDir = release ? 'main-release' : 'main';
    const distributableDir = join(
        CLIENTS_DIR,
        'desktop',
        'build',
        'compose',
        'binaries',
        variantDir,
        'app',
        packageName,
    );

    const gradleArgs = [...gradleCmd, task];
    appendDesktopPackageArgs(gradleArgs, desktopJdk);

    console.log(`\n==> Building Linux distributable (${task})...`);
    runCommand(gradleArgs, { cwd: CLIENTS_DIR, env: gradleEnv, dryRun });

    const { appImageArch, fileArch } = linuxAppImageArch();
    const appDir = join(CLIENTS_DIR, 'desktop', 'build', 'appimage', `${packageName}.AppDir`);
    const appLibTarget = join(appDir, 'usr', 'lib', 'app');
    const runtimeTarget = join(appDir, 'usr', 'lib', 'runtime');
    const outputFile = join(outDir, `${packageName}-${packageVersion}-${fileArch}.AppImage`);

    console.log(
        `==> Staging AppDir at ${appDir} (direct bundled JVM launcher, no libapplauncher.so)...`,
    );
    if (!dryRun) {
        const distributableAppDir = join(distributableDir, 'lib', 'app');
        if (!existsSync(distributableAppDir)) {
            throw new Error(
                `Expected Compose Desktop app directory not found at ${distributableAppDir}`,
            );
        }
        rmSync(appDir, { recursive: true, force: true });
        mkdirSync(join(appDir, 'usr', 'bin'), { recursive: true });
        mkdirSync(join(appDir, 'usr', 'lib'), { recursive: true });

        cpSync(distributableAppDir, appLibTarget, { recursive: true, verbatimSymlinks: true });

        const helperBin = join(CLIENTS_DIR, 'engine', 'build', 'app-resources', 'linux', 'shuriko-helper');
        if (!existsSync(helperBin)) {
            throw new Error(`Required Go engine helper is missing: ${helperBin}`);
        }
        const helperTarget = join(appDir, 'usr', 'lib', 'shuriko-helper');
        cpSync(helperBin, helperTarget);
        chmodSync(helperTarget, 0o755);

        const jlinkBin = desktopJdk
            ? join(desktopJdk.home, 'bin', 'jlink')
            : (Bun.which('jlink') ?? 'jlink');
        const jlinkArgs = [
            jlinkBin,
            '--add-modules',
            APPIMAGE_RUNTIME_MODULES.join(','),
            '--no-header-files',
            '--no-man-pages',
            '--output',
            runtimeTarget,
        ];
        if (Bun.which('objcopy')) {
            jlinkArgs.push('--strip-debug');
        }
        console.log(`==> Building AppImage bundled JRE via jlink (retaining bin/java)...`);
        runCommand(jlinkArgs, { cwd: REPO_ROOT, dryRun });

        const launcherScript = buildAppImageLauncherScript(packageName, mainClass);
        const appRunPath = join(appDir, 'AppRun');
        const usrBinLauncherPath = join(appDir, 'usr', 'bin', packageName);
        writeFileSync(appRunPath, launcherScript, 'utf8');
        chmodSync(appRunPath, 0o755);
        writeFileSync(usrBinLauncherPath, launcherScript, 'utf8');
        chmodSync(usrBinLauncherPath, 0o755);

        const desktopEntry = `[Desktop Entry]
Type=Application
Name=Shuriko VPN
Comment=Privacy-first WireGuard VPN client with unlinkable blind-token authentication
Exec=${packageName}
Icon=shuriko-vpn
Categories=Network;Security;
Terminal=false
StartupWMClass=dev-shuriko-vpn-desktop-MainKt
`;

        writeFileSync(join(appDir, 'shuriko-vpn.desktop'), desktopEntry, 'utf8');

        if (existsSync(ICON_PNG_SOURCE)) {
            cpSync(ICON_PNG_SOURCE, join(appDir, 'shuriko-vpn.png'));
            cpSync(ICON_PNG_SOURCE, join(appDir, '.DirIcon'));
        } else {
            throw new Error(`App icon PNG not found at ${ICON_PNG_SOURCE}`);
        }

        mkdirSync(outDir, { recursive: true });
        if (existsSync(outputFile)) {
            rmSync(outputFile, { force: true });
        }
    }

    const tool = await resolveAppImageTool(dryRun);
    const hasFuse = existsSync('/dev/fuse');
    const toolArgs =
        tool.isAppImageBinary && !hasFuse
            ? [tool.path, '--appimage-extract-and-run', appDir, outputFile]
            : [tool.path, appDir, outputFile];

    const toolEnv: Record<string, string> = { ARCH: appImageArch };
    if (!hasFuse) {
        toolEnv.APPIMAGE_EXTRACT_AND_RUN = '1';
    }

    console.log(`==> Packaging AppImage -> ${outputFile}...`);
    runCommand(toolArgs, {
        cwd: REPO_ROOT,
        env: toolEnv,
        dryRun,
    });

    if (!dryRun && existsSync(outputFile)) {
        chmodSync(outputFile, 0o755);
    }
    return outputFile;
}

export const linuxPackager: PlatformPackager = {
    os: 'linux',
    defaultFormats: HOST_DEFAULT_FORMATS.linux,

    async prepare(ctx: PlatformPrepareContext): Promise<PlatformPrepareResult> {
        let desktopJdk = ctx.desktopJdk;
        let missing = collectMissingLinuxTools(ctx.formats, desktopJdk);

        if (missing.length > 0 && ctx.autoInstall) {
            const pm = detectLinuxPackageManager();
            if (pm) {
                const packages = missing.flatMap((m) => m.packages[pm]);
                const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;
                const cmds = buildLinuxInstallCommands(pm, packages, isRoot);
                console.log(
                    `\n==> Auto-installing missing Linux build tools via ${pm}: ${[...new Set(packages)].join(', ')}...`,
                );
                for (const cmd of cmds) {
                    const ok = tryRunCommand(cmd, { dryRun: ctx.dryRun });
                    if (!ok) {
                        console.warn(`[WARN] Auto-install command failed: ${cmd.join(' ')}`);
                        break;
                    }
                }
                if (!ctx.dryRun) {
                    desktopJdk = desktopJdk ?? resolveDesktopJdk('linux');
                    missing = collectMissingLinuxTools(ctx.formats, desktopJdk);
                }
            }
        }

        if (!ctx.dryRun && missing.length > 0) {
            throw new Error(
                `Missing required Linux packaging tools:\n  - ${missing.map((m) => m.label).join('\n  - ')}\n` +
                    `Install them (e.g. 'sudo pacman -S binutils dpkg fakeroot rpm-tools' or 'sudo apt install binutils dpkg fakeroot rpm') and retry.`,
            );
        }

        if (
            ctx.formats.some((f) => f === 'deb' || f === 'rpm') &&
            desktopJdk &&
            desktopJdk.major === 21
        ) {
            console.warn(
                `\n[WARN] Building .deb/.rpm with JDK 21 (${desktopJdk.home}). OpenJDK 21 jpackage launchers suffer from JDK-8348560 (SIGABRT on exit). ` +
                    `Install JDK 22+ (or set DESKTOP_JAVA_HOME=/path/to/jdk-22+) for .deb/.rpm builds. ` +
                    `The .AppImage build bypasses libapplauncher.so and is unaffected.\n`,
            );
        }

        return { desktopJdk, gradleEnv: {} };
    },

    async buildFormat(ctx: PlatformBuildContext): Promise<string[]> {
        if (ctx.format === 'appimage') {
            return [await buildLinuxAppImage(ctx)];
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
