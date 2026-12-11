export type PackageFormat = 'appimage' | 'deb' | 'rpm' | 'exe' | 'msi' | 'dmg';
export type HostOs = 'linux' | 'windows' | 'macos';

export interface CliOptions {
    formats: PackageFormat[];
    outDir: string;
    skipTests: boolean;
    release: boolean;
    checksums: boolean;
    autoInstall: boolean;
    dryRun: boolean;
    help: boolean;
}

export interface JdkCandidate {
    home: string;
    major: number;
}

export interface DesktopMetadata {
    packageName: string;
    packageVersion: string;
    mainClass: string;
}

export interface PlatformPrepareContext {
    formats: PackageFormat[];
    desktopJdk: JdkCandidate | null;
    autoInstall: boolean;
    dryRun: boolean;
}

export interface PlatformPrepareResult {
    desktopJdk: JdkCandidate | null;
    gradleEnv: Record<string, string | undefined>;
}

export interface PlatformBuildContext {
    format: PackageFormat;
    gradleCmd: string[];
    desktopJdk: JdkCandidate | null;
    gradleEnv: Record<string, string | undefined>;
    metadata: DesktopMetadata;
    outDir: string;
    release: boolean;
    dryRun: boolean;
}

export interface PlatformPackager {
    readonly os: HostOs;
    readonly defaultFormats: readonly PackageFormat[];
    prepare(ctx: PlatformPrepareContext): Promise<PlatformPrepareResult>;
    buildFormat(ctx: PlatformBuildContext): Promise<string[]>;
}
