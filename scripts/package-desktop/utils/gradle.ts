import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { CLIENTS_DIR } from '../config';
import type { HostOs, JdkCandidate, PackageFormat } from '../types';
import { findFilesWithExtensions } from './checksums';
import { runCommand } from './command';

export function appendDesktopPackageArgs(
    gradleArgs: string[],
    desktopJdk: JdkCandidate | null,
): void {
    if (desktopJdk) {
        gradleArgs.push(`-PdesktopJavaHome=${desktopJdk.home}`);
    }
    const version = process.env.PACKAGE_VERSION?.trim();
    if (!version) return;
    if (!/^\d+\.\d+\.\d+$/.test(version)) {
        throw new Error(
            `PACKAGE_VERSION must be MAJOR.MINOR.PATCH (jpackage accepts only numbers and dots), got "${version}"`,
        );
    }
    gradleArgs.push(`-PpackageVersion=${version}`);
}

export function resolveGradleCommand(hostOs: HostOs): string[] {
    if (hostOs === 'windows') {
        const wrapper = join(CLIENTS_DIR, 'gradlew.bat');
        if (existsSync(wrapper)) return ['cmd.exe', '/c', wrapper];
        const systemGradleBat = Bun.which('gradle.bat');
        if (systemGradleBat) return ['cmd.exe', '/c', systemGradleBat];
        const systemGradle = Bun.which('gradle');
        if (systemGradle) {
            return /\.(bat|cmd)$/i.test(systemGradle)
                ? ['cmd.exe', '/c', systemGradle]
                : [systemGradle];
        }
        throw new Error(
            'Neither clients/gradlew.bat nor a system `gradle` binary was found on PATH.',
        );
    }
    const wrapper = join(CLIENTS_DIR, 'gradlew');
    if (existsSync(wrapper)) {
        return ['sh', wrapper];
    }
    const systemGradle = Bun.which('gradle');
    if (systemGradle) {
        return [systemGradle];
    }
    throw new Error('Neither clients/gradlew nor a system `gradle` binary was found on PATH.');
}

export function buildGradleInstaller(params: {
    format: Exclude<PackageFormat, 'appimage'>;
    gradleCmd: string[];
    desktopJdk: JdkCandidate | null;
    gradleEnv?: Record<string, string | undefined>;
    outDir: string;
    release: boolean;
    dryRun: boolean;
}): string[] {
    const { format, gradleCmd, desktopJdk, gradleEnv, outDir, release, dryRun } = params;
    const cap = format.charAt(0).toUpperCase() + format.slice(1);
    const task = release ? `:desktop:packageRelease${cap}` : `:desktop:package${cap}`;
    const variantDir = release ? 'main-release' : 'main';
    const binariesDir = join(
        CLIENTS_DIR,
        'desktop',
        'build',
        'compose',
        'binaries',
        variantDir,
        format,
    );

    const gradleArgs = [...gradleCmd, task];
    appendDesktopPackageArgs(gradleArgs, desktopJdk);

    console.log(`\n==> Building .${format} installer (${task})...`);
    runCommand(gradleArgs, { cwd: CLIENTS_DIR, env: gradleEnv, dryRun });

    if (dryRun) {
        return [join(outDir, `<generated>.${format}`)];
    }

    const produced = findFilesWithExtensions(binariesDir, [`.${format}`]);
    if (produced.length === 0) {
        throw new Error(`No .${format} artifact found under ${binariesDir}`);
    }

    mkdirSync(outDir, { recursive: true });
    const copied: string[] = [];
    for (const src of produced) {
        const dest = join(outDir, basename(src));
        cpSync(src, dest);
        copied.push(dest);
    }
    return copied;
}
