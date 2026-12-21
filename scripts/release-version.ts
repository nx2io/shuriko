/**
 * Resolves a Git tag (or a manual workflow version) into the versions used by
 * desktop installers and the Android release.
 *
 * Tag `v2.1.3` or `v2.1.3-rc.2`:
 * - desktop packageVersion is `2.1.3` (jpackage accepts only numbers and dots)
 * - Android versionName is `2.1.3` or `2.1.3-rc.2`
 * - Android versionCode is MAJOR*1_000_000 + MINOR*10_000 + PATCH*100 + pre
 *   where a stable tag uses 99 and a pre-release uses its trailing number (1..98).
 *   Stable therefore sorts above pre-releases of the same triple, and the next
 *   patch sorts above both. Keep this formula aligned with
 *   `automaticAndroidVersionCode` in clients/android/build.gradle.kts.
 */

import { appendFileSync } from 'node:fs';

export interface ReleaseVersion {
    packageVersion: string;
    versionName: string;
    versionCode: number;
}

const TAG_PATTERN = /^v?(\d+)\.(\d+)(?:\.(\d+))?(?:-([0-9A-Za-z.]+))?$/;

export function parseReleaseVersion(raw: string): ReleaseVersion {
    const match = TAG_PATTERN.exec(raw.trim());
    if (!match) {
        throw new Error(
            `Version "${raw}" must look like vMAJOR.MINOR.PATCH or vMAJOR.MINOR.PATCH-rc.1`,
        );
    }
    const major = Number(match[1]);
    const minor = Number(match[2]);
    const patch = match[3] ? Number(match[3]) : 0;
    const pre = match[4];
    let preCode = 99;
    if (pre) {
        const trailing = /(\d+)$/.exec(pre);
        preCode = trailing ? Number(trailing[1]) : 1;
        if (!Number.isInteger(preCode) || preCode < 1 || preCode > 98) {
            throw new Error(
                `Pre-release "${raw}" must end with a number from 1 to 98 so it stays below the stable versionCode`,
            );
        }
    }
    const versionCode = major * 1_000_000 + minor * 10_000 + patch * 100 + preCode;
    if (versionCode <= 0 || versionCode > 2_100_000_000) {
        throw new Error(`versionCode ${versionCode} is outside the Play Store range`);
    }
    const numeric = `${major}.${minor}.${patch}`;
    return {
        packageVersion: numeric,
        versionName: pre ? `${numeric}-${pre}` : numeric,
        versionCode,
    };
}

export function resolveReleaseVersion(input: {
    ref: string;
    refName: string;
    manual: string;
}): ReleaseVersion | null {
    const manual = input.manual.trim();
    if (input.ref.startsWith('refs/tags/v')) {
        return parseReleaseVersion(input.refName);
    }
    if (manual) {
        return parseReleaseVersion(manual);
    }
    return null;
}

function writeGithubOutput(values: Record<string, string>): void {
    const outputPath = process.env.GITHUB_OUTPUT;
    if (!outputPath) return;
    const body = Object.entries(values)
        .map(([key, value]) => `${key}=${value}`)
        .join('\n');
    appendFileSync(outputPath, `${body}\n`);
}

if (import.meta.main) {
    const parsed = resolveReleaseVersion({
        ref: process.env.GITHUB_REF ?? '',
        refName: process.env.GITHUB_REF_NAME ?? '',
        manual: process.env.INPUT_VERSION ?? '',
    });
    if (!parsed) {
        if (process.env.REQUIRE_VERSION === '1') {
            console.error(
                'A vMAJOR.MINOR.PATCH tag, or a workflow_dispatch version input, is required.',
            );
            process.exit(1);
        }
        console.log('No release tag; package version stays at the Gradle default.');
        writeGithubOutput({ package_version: '', version_name: '', version_code: '' });
        process.exit(0);
    }
    console.log(
        `Release version: versionName=${parsed.versionName} packageVersion=${parsed.packageVersion} versionCode=${parsed.versionCode}`,
    );
    writeGithubOutput({
        package_version: parsed.packageVersion,
        version_name: parsed.versionName,
        version_code: String(parsed.versionCode),
    });
}
