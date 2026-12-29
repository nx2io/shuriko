#!/usr/bin/env bun
/**
 * Cross-platform OS-aware packager entry point for Shuriko VPN Desktop.
 *
 * Routes packaging tasks to the matching OS module (`platforms/linux.ts`,
 * `platforms/windows.ts`, `platforms/macos.ts`) — each responsible for
 * verifying / auto-installing OS prerequisites and producing native installers:
 *
 * - Linux   : .deb, .rpm (via Gradle jpackage), and .AppImage (via createDistributable + jlink + appimagetool)
 * - Windows : .exe and .msi (via Gradle jpackage; auto-installs Chocolatey, Temurin JDK, and WiX 3.14.1)
 * - macOS   : .dmg (via Gradle jpackage; auto-installs Homebrew and Temurin JDK when missing)
 *
 * Usage:
 *   bun run scripts/package-desktop/index.ts
 *   bun run scripts/package-desktop/index.ts --format appimage
 *   bun run scripts/package-desktop/index.ts --format exe,msi --skip-tests
 *   bun run scripts/package-desktop/index.ts --dry-run
 */

import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs, printHelp } from './cli';
import { CLIENTS_DIR, detectHostOs, readDesktopMetadata } from './config';
import { linuxPackager } from './platforms/linux';
import { macosPackager } from './platforms/macos';
import { windowsPackager } from './platforms/windows';
import type { HostOs, PlatformPackager } from './types';
import { formatBytes, writeSha256Sums } from './utils/checksums';
import { runCommand } from './utils/command';
import { ensureDesktopEngine } from './utils/engine';
import { resolveGradleCommand } from './utils/gradle';
import { resolveDesktopJdk } from './utils/jdk';

const PLATFORM_ROUTERS: Record<HostOs, PlatformPackager> = {
    linux: linuxPackager,
    windows: windowsPackager,
    macos: macosPackager,
};

export async function runPackager(argv: string[] = process.argv.slice(2)): Promise<void> {
    const hostOs = detectHostOs();
    const options = parseArgs(argv, hostOs);

    if (options.help) {
        printHelp(hostOs);
        return;
    }

    const platform = PLATFORM_ROUTERS[hostOs];
    const metadata = readDesktopMetadata();
    const gradleCmd = resolveGradleCommand(hostOs);
    let desktopJdk = resolveDesktopJdk(hostOs);

    console.log(`Shuriko VPN Desktop Packager`);
    console.log(`  Host OS      : ${hostOs} (${process.arch})`);
    console.log(`  App          : ${metadata.packageName} v${metadata.packageVersion}`);
    console.log(`  Formats      : ${options.formats.map((f) => `.${f}`).join(', ')}`);
    console.log(`  Output       : ${options.outDir}`);
    console.log(`  Auto-install : ${options.autoInstall ? 'enabled' : 'disabled'}`);
    if (desktopJdk) {
        console.log(`  JDK          : ${desktopJdk.home} (Java ${desktopJdk.major})`);
    }
    if (options.dryRun) {
        console.log(`  Mode         : DRY RUN`);
    }

    console.log(`\n==> Building required Go engine helper...`);
    await ensureDesktopEngine(hostOs, options.dryRun);

    const prepared = await platform.prepare({
        formats: options.formats,
        desktopJdk,
        autoInstall: options.autoInstall,
        dryRun: options.dryRun,
    });
    desktopJdk = prepared.desktopJdk;
    const gradleEnv = prepared.gradleEnv;

    if (!options.skipTests) {
        console.log(`\n==> Running core & desktop unit tests...`);
        runCommand([...gradleCmd, ':core:test', ':desktop:test'], {
            cwd: CLIENTS_DIR,
            env: gradleEnv,
            dryRun: options.dryRun,
        });
    }

    const artifacts: string[] = [];
    for (const format of options.formats) {
        const produced = await platform.buildFormat({
            format,
            gradleCmd,
            desktopJdk,
            gradleEnv,
            metadata,
            outDir: options.outDir,
            release: options.release,
            dryRun: options.dryRun,
        });
        artifacts.push(...produced);
    }

    let sumsPath: string | null = null;
    if (options.checksums) {
        if (options.dryRun) {
            sumsPath = join(options.outDir, 'SHA256SUMS.txt');
            console.log(`\n==> [DRY RUN] Would generate ${sumsPath}`);
        } else if (artifacts.length > 0) {
            sumsPath = writeSha256Sums(options.outDir, artifacts);
            console.log(`\n==> Wrote SHA-256 checksums -> ${sumsPath}`);
        }
    }

    console.log(`\n==> Packaging complete!`);
    for (const artifact of artifacts) {
        const sizeLabel =
            !options.dryRun && existsSync(artifact)
                ? ` (${formatBytes(statSync(artifact).size)})`
                : '';
        console.log(`  • ${artifact}${sizeLabel}`);
    }
    if (sumsPath) {
        console.log(`  • ${sumsPath}`);
    }
}

if (import.meta.main) {
    runPackager().catch((err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`\n[package-desktop] ERROR: ${message}`);
        process.exit(1);
    });
}
