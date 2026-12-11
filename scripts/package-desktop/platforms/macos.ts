import { existsSync } from 'node:fs';
import { HOST_DEFAULT_FORMATS } from '../config';
import type {
    PlatformBuildContext,
    PlatformPackager,
    PlatformPrepareContext,
    PlatformPrepareResult,
} from '../types';
import { tryRunCommand } from '../utils/command';
import { buildGradleInstaller } from '../utils/gradle';
import { isValidPackagingJdk, resolveDesktopJdk } from '../utils/jdk';

export function resolveHomebrewBin(): string | null {
    const candidates = ['/opt/homebrew/bin/brew', '/usr/local/bin/brew'];
    for (const candidate of candidates) {
        if (existsSync(candidate)) return candidate;
    }
    return Bun.which('brew');
}

function ensureHomebrewInstalled(dryRun: boolean): string | null {
    const existing = resolveHomebrewBin();
    if (existing) return existing;

    console.log('\n==> Homebrew not found — installing Homebrew automatically...');
    const ok = tryRunCommand(
        [
            '/bin/bash',
            '-c',
            'NONINTERACTIVE=1 /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"',
        ],
        { dryRun },
    );
    if (dryRun) return '/opt/homebrew/bin/brew';
    if (!ok) {
        console.warn('[WARN] Automatic Homebrew installation did not succeed.');
        return null;
    }
    return resolveHomebrewBin();
}

function installMacOsJdk(dryRun: boolean): void {
    const brew = ensureHomebrewInstalled(dryRun);
    if (!brew) return;
    console.log('\n==> Auto-installing Temurin JDK 21 via Homebrew...');
    tryRunCommand([brew, 'install', '--cask', 'temurin@21'], {
        env: { HOMEBREW_NO_AUTO_UPDATE: '1' },
        dryRun,
    });
}

export const macosPackager: PlatformPackager = {
    os: 'macos',
    defaultFormats: HOST_DEFAULT_FORMATS.macos,

    async prepare(ctx: PlatformPrepareContext): Promise<PlatformPrepareResult> {
        const extraEnv: Record<string, string | undefined> = {};
        const missing: string[] = [];
        let desktopJdk = ctx.desktopJdk;

        if (!desktopJdk && ctx.autoInstall) {
            installMacOsJdk(ctx.dryRun);
            if (!ctx.dryRun) {
                desktopJdk = resolveDesktopJdk('macos');
            }
        }

        if (!desktopJdk) {
            missing.push(
                'JDK 17+ with jlink & jpackage (install via: brew install --cask temurin@21, or set JAVA_HOME / DESKTOP_JAVA_HOME)',
            );
        } else if (
            !process.env.JAVA_HOME?.trim() ||
            !isValidPackagingJdk(process.env.JAVA_HOME.trim())
        ) {
            extraEnv.JAVA_HOME = desktopJdk.home;
        }

        if (!Bun.which('hdiutil')) {
            missing.push('hdiutil (macOS disk image utility — required by jpackage for .dmg)');
        }

        if (!ctx.dryRun && missing.length > 0) {
            throw new Error(
                `Missing required macOS packaging tools:\n  - ${missing.join('\n  - ')}`,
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
