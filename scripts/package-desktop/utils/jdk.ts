import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { HostOs, JdkCandidate } from '../types';

export function readJdkMajorVersion(javaHome: string): number | null {
    const releaseFile = join(javaHome, 'release');
    if (existsSync(releaseFile)) {
        const content = readFileSync(releaseFile, 'utf8');
        const match = content.match(/JAVA_VERSION="(\d+)/);
        if (match) return Number.parseInt(match[1], 10);
    }
    const javaBin = join(javaHome, 'bin', process.platform === 'win32' ? 'java.exe' : 'java');
    if (!existsSync(javaBin)) return null;
    const probe = Bun.spawnSync([javaBin, '-version'], { stdout: 'pipe', stderr: 'pipe' });
    const output = `${probe.stdout.toString()} ${probe.stderr.toString()}`;
    const match = output.match(/version "(\d+)/);
    return match ? Number.parseInt(match[1], 10) : null;
}

export function isValidPackagingJdk(javaHome: string): boolean {
    const ext = process.platform === 'win32' ? '.exe' : '';
    return (
        existsSync(join(javaHome, 'bin', `jlink${ext}`)) &&
        existsSync(join(javaHome, 'bin', `jpackage${ext}`))
    );
}

/**
 * Resolves the JDK home to use for Compose Desktop jpackage and AppImage jlink.
 * - Linux: prefers JDK 22+ automatically when DESKTOP_JAVA_HOME is unset so native jpackage
 *   launchers (.deb/.rpm) avoid OpenJDK 21's JDK-8348560 exit SIGABRT bug.
 * - Windows: scans common Adoptium/Java/Microsoft/BellSoft/Zulu/Corretto/Android Studio dirs.
 * - macOS: scans /Library/Java/JavaVirtualMachines and Homebrew openjdk locations.
 */
export function resolveDesktopJdk(hostOs: HostOs): JdkCandidate | null {
    const explicit = process.env.DESKTOP_JAVA_HOME?.trim();
    if (explicit && isValidPackagingJdk(explicit)) {
        const major = readJdkMajorVersion(explicit) ?? 0;
        return { home: explicit, major };
    }

    const candidates: JdkCandidate[] = [];
    const seen = new Set<string>();
    const addCandidate = (dir: string | undefined) => {
        if (!dir) return;
        const normalized = resolve(dir);
        if (seen.has(normalized) || !isValidPackagingJdk(normalized)) return;
        seen.add(normalized);
        const major = readJdkMajorVersion(normalized);
        if (major !== null && major >= 17) {
            candidates.push({ home: normalized, major });
        }
    };

    addCandidate(process.env.JAVA_HOME?.trim());
    const javaOnPath = Bun.which('java');
    if (javaOnPath) {
        addCandidate(dirname(dirname(javaOnPath)));
    }

    if (hostOs === 'linux' && existsSync('/usr/lib/jvm')) {
        for (const entry of readdirSync('/usr/lib/jvm', { withFileTypes: true })) {
            if (entry.isDirectory() || entry.isSymbolicLink()) {
                addCandidate(join('/usr/lib/jvm', entry.name));
            }
        }
    }

    if (hostOs === 'macos') {
        const jvmDirs = [
            '/Library/Java/JavaVirtualMachines',
            ...(process.env.HOME
                ? [join(process.env.HOME, 'Library', 'Java', 'JavaVirtualMachines')]
                : []),
        ];
        for (const root of jvmDirs) {
            if (!existsSync(root)) continue;
            for (const entry of readdirSync(root, { withFileTypes: true })) {
                if (entry.isDirectory() || entry.isSymbolicLink()) {
                    addCandidate(join(root, entry.name, 'Contents', 'Home'));
                }
            }
        }
        const brewRoots = ['/opt/homebrew/opt', '/usr/local/opt'];
        for (const root of brewRoots) {
            if (!existsSync(root)) continue;
            for (const entry of readdirSync(root, { withFileTypes: true })) {
                if (entry.name.startsWith('openjdk')) {
                    addCandidate(
                        join(root, entry.name, 'libexec', 'openjdk.jdk', 'Contents', 'Home'),
                    );
                }
            }
        }
    }

    if (hostOs === 'windows') {
        const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
        const localAppData = process.env.LOCALAPPDATA;
        const vendorRoots = [
            join(programFiles, 'Eclipse Adoptium'),
            join(programFiles, 'Java'),
            join(programFiles, 'Microsoft'),
            join(programFiles, 'BellSoft'),
            join(programFiles, 'Zulu'),
            join(programFiles, 'Amazon Corretto'),
            ...(localAppData ? [join(localAppData, 'Programs', 'Eclipse Adoptium')] : []),
        ];
        for (const root of vendorRoots) {
            if (!existsSync(root)) continue;
            for (const entry of readdirSync(root, { withFileTypes: true })) {
                if (entry.isDirectory() || entry.isSymbolicLink()) {
                    addCandidate(join(root, entry.name));
                }
            }
        }
        addCandidate(join(programFiles, 'Android', 'Android Studio', 'jbr'));
    }

    if (candidates.length === 0) return null;

    const jdk22Plus = candidates.filter((c) => c.major >= 22).sort((a, b) => b.major - a.major);
    if (hostOs === 'linux' && jdk22Plus.length > 0) {
        return jdk22Plus[0];
    }
    return candidates.sort((a, b) => b.major - a.major)[0];
}
