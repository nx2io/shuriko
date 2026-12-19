import { join, resolve } from 'node:path';
import { ALL_FORMATS, FORMAT_REQUIRED_OS, HOST_DEFAULT_FORMATS, REPO_ROOT } from './config';
import type { CliOptions, HostOs, PackageFormat } from './types';

export function printHelp(hostOs: HostOs): void {
    const defaults = HOST_DEFAULT_FORMATS[hostOs].join(', ');
    console.log(`Shuriko VPN Desktop Packager

Usage:
  bun run scripts/package-desktop/index.ts [options]
  bun run scripts/package-desktop.ts [options]

Options:
  --format <list>     Target format(s): auto | all | appimage | deb | rpm | exe | msi | dmg
                      Comma-separated lists are supported (e.g. --format deb,rpm,appimage).
                      Default on ${hostOs}: ${defaults}
  --out-dir <path>    Output directory for final artifacts (default: dist/desktop)
  --skip-tests        Skip running :core:test and :desktop:test before packaging
  --release           Use ProGuard-minified Compose Desktop release tasks
  --no-checksums      Skip generating SHA256SUMS.txt in the output directory
  --no-auto-install   Fail instead of automatically installing missing OS build prerequisites
  --dry-run           Print resolved OS, targets, and commands without executing builds
  -h, --help          Show this help message

Environment:
  DESKTOP_JAVA_HOME   Override JDK used by Compose jpackage / AppImage jlink (JDK 22+ recommended for .deb/.rpm)
  PACKAGE_VERSION     Override packageVersion with MAJOR.MINOR.PATCH (set from the git tag in CI)
  APPIMAGETOOL        Path to a pre-installed appimagetool binary on Linux
`);
}

export function resolveRequestedFormats(rawFormat: string | null, hostOs: HostOs): PackageFormat[] {
    if (
        !rawFormat ||
        rawFormat.trim().toLowerCase() === 'auto' ||
        rawFormat.trim().toLowerCase() === 'all'
    ) {
        return [...HOST_DEFAULT_FORMATS[hostOs]];
    }

    const requested: PackageFormat[] = [];
    for (const token of rawFormat
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)) {
        const normalized = token.replace(/^\./, '') as PackageFormat;
        if (!ALL_FORMATS.includes(normalized)) {
            throw new Error(
                `Unsupported format "${token}". Valid formats: ${ALL_FORMATS.join(', ')}, auto, all.`,
            );
        }
        const requiredOs = FORMAT_REQUIRED_OS[normalized];
        if (requiredOs !== hostOs) {
            throw new Error(
                `Format ".${normalized}" must be built on ${requiredOs} (current host OS: ${hostOs}). ` +
                    `Compose Desktop's jpackage requires native OS tooling for each installer type.`,
            );
        }
        if (!requested.includes(normalized)) {
            requested.push(normalized);
        }
    }

    if (requested.length === 0) {
        return [...HOST_DEFAULT_FORMATS[hostOs]];
    }
    return requested;
}

export function parseArgs(argv: string[], hostOs: HostOs): CliOptions {
    let rawFormat: string | null = null;
    let outDir = join(REPO_ROOT, 'dist', 'desktop');
    let skipTests = false;
    let release = false;
    let checksums = true;
    let autoInstall = true;
    let dryRun = false;
    let help = false;

    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '-h' || arg === '--help') {
            help = true;
        } else if (arg === '--skip-tests') {
            skipTests = true;
        } else if (arg === '--release') {
            release = true;
        } else if (arg === '--no-checksums') {
            checksums = false;
        } else if (arg === '--no-auto-install') {
            autoInstall = false;
        } else if (arg === '--dry-run') {
            dryRun = true;
        } else if (arg === '--format' || arg.startsWith('--format=')) {
            const value = arg.includes('=') ? arg.slice('--format='.length) : argv[++i];
            if (!value) {
                throw new Error('Missing value for --format');
            }
            rawFormat = value;
        } else if (arg === '--out-dir' || arg.startsWith('--out-dir=')) {
            const value = arg.includes('=') ? arg.slice('--out-dir='.length) : argv[++i];
            if (!value) {
                throw new Error('Missing value for --out-dir');
            }
            outDir = resolve(REPO_ROOT, value);
        } else {
            throw new Error(`Unknown argument: ${arg}. Pass --help for usage.`);
        }
    }

    const formats = resolveRequestedFormats(rawFormat, hostOs);
    return { formats, outDir, skipTests, release, checksums, autoInstall, dryRun, help };
}
