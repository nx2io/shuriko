#!/usr/bin/env bun
/**
 * Cross-platform OS-aware packager for Shuriko VPN Desktop.
 *
 * Automatically detects the host OS and builds native installers:
 *
 * - Linux : .deb, .rpm (via Gradle jpackage), and .AppImage (via createDistributable + jlink + appimagetool)
 * - Windows : .exe and .msi (via Gradle jpackage)
 * - MacOS : .dmg (via Gradle jpackage)
 *
 * Also writes SHA256SUMS.txt in the output directory unless --no-checksums is passed.
 *
 * Note on Linux .AppImage & OpenJDK 21 (JDK-8348560): OpenJDK 21's jpackage native launcher
 * (libapplauncher.so) aborts with SIGABRT on exit due to JDK-8348560. To avoid this completely, the
 * Linux AppImage strips libapplauncher.so, embeds a jlink runtime that retains bin/java, and
 * launches the bundled JVM directly from AppRun using the generated ShurikoVPN.cfg options and
 * classpath. For .deb and .rpm builds, the script automatically prefers an installed JDK 22+
 * jpackage toolchain when available.
 *
 * Usage: bun run scripts/package-desktop.ts bun run scripts/package-desktop.ts --format appimage
 * bun run scripts/package-desktop.ts --format deb,appimage --skip-tests bun run
 * scripts/package-desktop.ts --format exe --out-dir dist/desktop bun run scripts/package-desktop.ts
 * --dry-run
 */

import { createHash } from 'node:crypto'
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'

type PackageFormat = 'appimage' | 'deb' | 'rpm' | 'exe' | 'msi' | 'dmg'
type HostOs = 'linux' | 'windows' | 'macos'

interface CliOptions {
  formats: PackageFormat[]
  outDir: string
  skipTests: boolean
  release: boolean
  checksums: boolean
  dryRun: boolean
  help: boolean
}

interface JdkCandidate {
  home: string
  major: number
}

const ALL_FORMATS: readonly PackageFormat[] = ['appimage', 'deb', 'rpm', 'exe', 'msi', 'dmg']

const HOST_DEFAULT_FORMATS: Record<HostOs, PackageFormat[]> = {
  linux: ['deb', 'rpm', 'appimage'],
  windows: ['exe', 'msi'],
  macos: ['dmg'],
}

const FORMAT_REQUIRED_OS: Record<PackageFormat, HostOs> = {
  appimage: 'linux',
  deb: 'linux',
  rpm: 'linux',
  exe: 'windows',
  msi: 'windows',
  dmg: 'macos',
}

const APPIMAGE_RUNTIME_MODULES = [
  'java.base',
  'java.desktop',
  'java.logging',
  'java.management',
  'java.naming',
  'java.net.http',
  'java.prefs',
  'java.xml',
  'jdk.charsets',
  'jdk.crypto.ec',
  'jdk.unsupported',
]

const REPO_ROOT = resolve(import.meta.dir, '..')
const CLIENTS_DIR = join(REPO_ROOT, 'clients')
const DESKTOP_BUILD_GRADLE = join(CLIENTS_DIR, 'desktop', 'build.gradle.kts')
const ICON_PNG_SOURCE = join(
  CLIENTS_DIR,
  'android',
  'src',
  'main',
  'res',
  'mipmap-xxxhdpi',
  'ic_launcher.png',
)
const APPIMAGE_TOOL_CACHE_DIR = join(REPO_ROOT, '.cache', 'appimagetool')

function detectHostOs(): HostOs {
  switch (process.platform) {
    case 'linux':
      return 'linux'
    case 'win32':
      return 'windows'
    case 'darwin':
      return 'macos'
    default:
      throw new Error(`Unsupported operating system: ${process.platform}`)
  }
}

function readDesktopMetadata(): { packageName: string; packageVersion: string; mainClass: string } {
  const fallback = {
    packageName: 'ShurikoVPN',
    packageVersion: '2.0.0',
    mainClass: 'dev.shuriko.vpn.desktop.MainKt',
  }
  if (!existsSync(DESKTOP_BUILD_GRADLE)) return fallback
  const content = readFileSync(DESKTOP_BUILD_GRADLE, 'utf8')
  const nameMatch = content.match(/packageName\s*=\s*"([^"]+)"/)
  const versionMatch = content.match(/packageVersion\s*=\s*"([^"]+)"/)
  const mainMatch = content.match(/mainClass\s*=\s*"([^"]+)"/)
  return {
    packageName: nameMatch?.[1] ?? fallback.packageName,
    packageVersion: versionMatch?.[1] ?? fallback.packageVersion,
    mainClass: mainMatch?.[1] ?? fallback.mainClass,
  }
}

function printHelp(hostOs: HostOs): void {
  const defaults = HOST_DEFAULT_FORMATS[hostOs].join(', ')
  console.log(`Shuriko VPN Desktop Packager

Usage:
  bun run scripts/package-desktop.ts [options]

Options:
  --format <list>   Target format(s): auto | all | appimage | deb | rpm | exe | msi | dmg
                    Comma-separated lists are supported (e.g. --format deb,rpm,appimage).
                    Default on ${hostOs}: ${defaults}
  --out-dir <path>  Output directory for final artifacts (default: dist/desktop)
  --skip-tests      Skip running :core:test and :desktop:test before packaging
  --release         Use ProGuard-minified Compose Desktop release tasks
  --no-checksums    Skip generating SHA256SUMS.txt in the output directory
  --dry-run         Print resolved OS, targets, and commands without executing builds
  -h, --help        Show this help message

Environment:
  DESKTOP_JAVA_HOME Override JDK used by Compose jpackage / AppImage jlink (JDK 22+ recommended for .deb/.rpm)
  APPIMAGETOOL      Path to a pre-installed appimagetool binary on Linux
`)
}

function parseArgs(argv: string[], hostOs: HostOs): CliOptions {
  let rawFormat: string | null = null
  let outDir = join(REPO_ROOT, 'dist', 'desktop')
  let skipTests = false
  let release = false
  let checksums = true
  let dryRun = false
  let help = false

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '-h' || arg === '--help') {
      help = true
    } else if (arg === '--skip-tests') {
      skipTests = true
    } else if (arg === '--release') {
      release = true
    } else if (arg === '--no-checksums') {
      checksums = false
    } else if (arg === '--dry-run') {
      dryRun = true
    } else if (arg === '--format' || arg.startsWith('--format=')) {
      const value = arg.includes('=') ? arg.slice('--format='.length) : argv[++i]
      if (!value) {
        throw new Error('Missing value for --format')
      }
      rawFormat = value
    } else if (arg === '--out-dir' || arg.startsWith('--out-dir=')) {
      const value = arg.includes('=') ? arg.slice('--out-dir='.length) : argv[++i]
      if (!value) {
        throw new Error('Missing value for --out-dir')
      }
      outDir = resolve(REPO_ROOT, value)
    } else {
      throw new Error(`Unknown argument: ${arg}. Pass --help for usage.`)
    }
  }

  const formats = resolveRequestedFormats(rawFormat, hostOs)
  return { formats, outDir, skipTests, release, checksums, dryRun, help }
}

function resolveRequestedFormats(rawFormat: string | null, hostOs: HostOs): PackageFormat[] {
  if (
    !rawFormat ||
    rawFormat.trim().toLowerCase() === 'auto' ||
    rawFormat.trim().toLowerCase() === 'all'
  ) {
    return [...HOST_DEFAULT_FORMATS[hostOs]]
  }

  const requested: PackageFormat[] = []
  for (const token of rawFormat
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)) {
    const normalized = token.replace(/^\./, '') as PackageFormat
    if (!ALL_FORMATS.includes(normalized)) {
      throw new Error(
        `Unsupported format "${token}". Valid formats: ${ALL_FORMATS.join(', ')}, auto, all.`,
      )
    }
    const requiredOs = FORMAT_REQUIRED_OS[normalized]
    if (requiredOs !== hostOs) {
      throw new Error(
        `Format ".${normalized}" must be built on ${requiredOs} (current host OS: ${hostOs}). ` +
          `Compose Desktop's jpackage requires native OS tooling for each installer type.`,
      )
    }
    if (!requested.includes(normalized)) {
      requested.push(normalized)
    }
  }

  if (requested.length === 0) {
    return [...HOST_DEFAULT_FORMATS[hostOs]]
  }
  return requested
}

function resolveGradleCommand(hostOs: HostOs): string[] {
  if (hostOs === 'windows') {
    const wrapper = join(CLIENTS_DIR, 'gradlew.bat')
    if (existsSync(wrapper)) return ['cmd.exe', '/c', wrapper]
    const systemGradleBat = Bun.which('gradle.bat')
    if (systemGradleBat) return ['cmd.exe', '/c', systemGradleBat]
    const systemGradle = Bun.which('gradle')
    if (systemGradle) {
      return /\.(bat|cmd)$/i.test(systemGradle) ? ['cmd.exe', '/c', systemGradle] : [systemGradle]
    }
    throw new Error('Neither clients/gradlew.bat nor a system `gradle` binary was found on PATH.')
  }
  const wrapper = join(CLIENTS_DIR, 'gradlew')
  if (existsSync(wrapper)) {
    return ['sh', wrapper]
  }
  const systemGradle = Bun.which('gradle')
  if (systemGradle) {
    return [systemGradle]
  }
  throw new Error('Neither clients/gradlew nor a system `gradle` binary was found on PATH.')
}

function readJdkMajorVersion(javaHome: string): number | null {
  const releaseFile = join(javaHome, 'release')
  if (existsSync(releaseFile)) {
    const content = readFileSync(releaseFile, 'utf8')
    const match = content.match(/JAVA_VERSION="(\d+)/)
    if (match) return Number.parseInt(match[1], 10)
  }
  const javaBin = join(javaHome, 'bin', process.platform === 'win32' ? 'java.exe' : 'java')
  if (!existsSync(javaBin)) return null
  const probe = Bun.spawnSync([javaBin, '-version'], { stdout: 'pipe', stderr: 'pipe' })
  const output = `${probe.stdout.toString()} ${probe.stderr.toString()}`
  const match = output.match(/version "(\d+)/)
  return match ? Number.parseInt(match[1], 10) : null
}

function isValidPackagingJdk(javaHome: string): boolean {
  const ext = process.platform === 'win32' ? '.exe' : ''
  return (
    existsSync(join(javaHome, 'bin', `jlink${ext}`)) &&
    existsSync(join(javaHome, 'bin', `jpackage${ext}`))
  )
}

/**
 * Resolves the JDK home to use for Compose Desktop jpackage and AppImage jlink. On Linux, prefers
 * an installed JDK 22+ automatically when DESKTOP_JAVA_HOME is unset so native jpackage launchers
 * (.deb) avoid OpenJDK 21's JDK-8348560 exit SIGABRT bug.
 */
function resolveDesktopJdk(hostOs: HostOs): JdkCandidate | null {
  const explicit = process.env.DESKTOP_JAVA_HOME?.trim()
  if (explicit && isValidPackagingJdk(explicit)) {
    const major = readJdkMajorVersion(explicit) ?? 0
    return { home: explicit, major }
  }

  const candidates: JdkCandidate[] = []
  const seen = new Set<string>()
  const addCandidate = (dir: string | undefined) => {
    if (!dir) return
    const normalized = resolve(dir)
    if (seen.has(normalized) || !isValidPackagingJdk(normalized)) return
    seen.add(normalized)
    const major = readJdkMajorVersion(normalized)
    if (major !== null && major >= 17) {
      candidates.push({ home: normalized, major })
    }
  }

  addCandidate(process.env.JAVA_HOME?.trim())
  const javaOnPath = Bun.which('java')
  if (javaOnPath) {
    addCandidate(dirname(dirname(javaOnPath)))
  }

  if (hostOs === 'linux' && existsSync('/usr/lib/jvm')) {
    for (const entry of readdirSync('/usr/lib/jvm', { withFileTypes: true })) {
      if (entry.isDirectory() || entry.isSymbolicLink()) {
        addCandidate(join('/usr/lib/jvm', entry.name))
      }
    }
  }

  if (hostOs === 'windows') {
    const programFiles = process.env.ProgramFiles || 'C:\\Program Files'
    const localAppData = process.env.LOCALAPPDATA
    const vendorRoots = [
      join(programFiles, 'Eclipse Adoptium'),
      join(programFiles, 'Java'),
      join(programFiles, 'Microsoft'),
      join(programFiles, 'BellSoft'),
      join(programFiles, 'Zulu'),
      join(programFiles, 'Amazon Corretto'),
      ...(localAppData ? [join(localAppData, 'Programs', 'Eclipse Adoptium')] : []),
    ]
    for (const root of vendorRoots) {
      if (!existsSync(root)) continue
      for (const entry of readdirSync(root, { withFileTypes: true })) {
        if (entry.isDirectory() || entry.isSymbolicLink()) {
          addCandidate(join(root, entry.name))
        }
      }
    }
    addCandidate(join(programFiles, 'Android', 'Android Studio', 'jbr'))
  }

  if (candidates.length === 0) return null

  // Prefer JDK 22+ on Linux (fixes JDK-8348560 in jpackage libapplauncher.so); pick newest valid JDK.
  const jdk22Plus = candidates.filter((c) => c.major >= 22).sort((a, b) => b.major - a.major)
  if (hostOs === 'linux' && jdk22Plus.length > 0) {
    return jdk22Plus[0]
  }
  return candidates.sort((a, b) => b.major - a.major)[0]
}

function runCommand(
  cmd: string[],
  opts: { cwd?: string; env?: Record<string, string | undefined>; dryRun?: boolean } = {},
): void {
  const cwd = opts.cwd ?? REPO_ROOT
  console.log(`$ (${cwd}) ${cmd.join(' ')}`)
  if (opts.dryRun) return

  const mergedEnv: Record<string, string | undefined> = { ...process.env }
  if (opts.env) {
    for (const [k, v] of Object.entries(opts.env)) {
      if (v !== undefined) {
        if (process.platform === 'win32') {
          const existingKey = Object.keys(mergedEnv).find(
            (key) => key.toLowerCase() === k.toLowerCase(),
          )
          if (existingKey && existingKey !== k) {
            delete mergedEnv[existingKey]
          }
        }
        mergedEnv[k] = v
      }
    }
  }

  const result = Bun.spawnSync(cmd, {
    cwd,
    env: mergedEnv,
    stdout: 'inherit',
    stderr: 'inherit',
  })
  if (result.exitCode !== 0) {
    throw new Error(`Command failed with exit code ${result.exitCode}: ${cmd.join(' ')}`)
  }
}

function findFilesWithExtensions(dir: string, extensions: string[]): string[] {
  if (!existsSync(dir)) return []
  const results: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...findFilesWithExtensions(fullPath, extensions))
    } else if (extensions.some((ext) => entry.name.toLowerCase().endsWith(ext))) {
      results.push(fullPath)
    }
  }
  return results
}

function linuxAppImageArch(): { appImageArch: string; fileArch: string } {
  switch (process.arch) {
    case 'x64':
      return { appImageArch: 'x86_64', fileArch: 'x86_64' }
    case 'arm64':
      return { appImageArch: 'aarch64', fileArch: 'aarch64' }
    default:
      throw new Error(`Unsupported Linux CPU architecture for AppImage: ${process.arch}`)
  }
}

async function resolveAppImageTool(
  dryRun: boolean,
): Promise<{ path: string; isAppImageBinary: boolean }> {
  const fromEnv = process.env.APPIMAGETOOL?.trim()
  if (fromEnv && existsSync(fromEnv)) {
    return { path: fromEnv, isAppImageBinary: fromEnv.endsWith('.AppImage') }
  }

  const onPath = Bun.which('appimagetool')
  if (onPath) {
    return { path: onPath, isAppImageBinary: onPath.endsWith('.AppImage') }
  }

  const { appImageArch } = linuxAppImageArch()
  const cachedTool = join(APPIMAGE_TOOL_CACHE_DIR, `appimagetool-${appImageArch}.AppImage`)
  if (existsSync(cachedTool)) {
    return { path: cachedTool, isAppImageBinary: true }
  }

  const downloadUrl = `https://github.com/AppImage/appimagetool/releases/download/continuous/appimagetool-${appImageArch}.AppImage`
  console.log(`Downloading appimagetool from ${downloadUrl}...`)
  if (dryRun) {
    return { path: cachedTool, isAppImageBinary: true }
  }

  mkdirSync(APPIMAGE_TOOL_CACHE_DIR, { recursive: true })
  const response = await fetch(downloadUrl, { redirect: 'follow' })
  if (!response.ok) {
    throw new Error(
      `Failed to download appimagetool (${response.status} ${response.statusText}) from ${downloadUrl}. ` +
        `Install appimagetool manually or set APPIMAGETOOL=/path/to/appimagetool.`,
    )
  }
  const bytes = new Uint8Array(await response.arrayBuffer())
  writeFileSync(cachedTool, bytes)
  chmodSync(cachedTool, 0o755)
  return { path: cachedTool, isAppImageBinary: true }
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
    LOG_DIR="\${XDG_STATE_HOME:-\$HOME/.local/state}/shuriko-vpn"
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
`
}

async function buildLinuxAppImage(params: {
  gradleCmd: string[]
  desktopJdk: JdkCandidate | null
  packageName: string
  packageVersion: string
  mainClass: string
  outDir: string
  release: boolean
  dryRun: boolean
}): Promise<string> {
  const { gradleCmd, desktopJdk, packageName, packageVersion, mainClass, outDir, release, dryRun } =
    params
  const task = release ? ':desktop:createReleaseDistributable' : ':desktop:createDistributable'
  const variantDir = release ? 'main-release' : 'main'
  const distributableDir = join(
    CLIENTS_DIR,
    'desktop',
    'build',
    'compose',
    'binaries',
    variantDir,
    'app',
    packageName,
  )

  const gradleArgs = [...gradleCmd, task]
  if (desktopJdk) {
    gradleArgs.push(`-PdesktopJavaHome=${desktopJdk.home}`)
  }

  console.log(`\n==> Building Linux distributable (${task})...`)
  runCommand(gradleArgs, { cwd: CLIENTS_DIR, dryRun })

  const { appImageArch, fileArch } = linuxAppImageArch()
  const appDir = join(CLIENTS_DIR, 'desktop', 'build', 'appimage', `${packageName}.AppDir`)
  const appLibTarget = join(appDir, 'usr', 'lib', 'app')
  const runtimeTarget = join(appDir, 'usr', 'lib', 'runtime')
  const outputFile = join(outDir, `${packageName}-${packageVersion}-${fileArch}.AppImage`)

  console.log(
    `==> Staging AppDir at ${appDir} (direct bundled JVM launcher, no libapplauncher.so)...`,
  )
  if (!dryRun) {
    const distributableAppDir = join(distributableDir, 'lib', 'app')
    if (!existsSync(distributableAppDir)) {
      throw new Error(`Expected Compose Desktop app directory not found at ${distributableAppDir}`)
    }
    rmSync(appDir, { recursive: true, force: true })
    mkdirSync(join(appDir, 'usr', 'bin'), { recursive: true })
    mkdirSync(join(appDir, 'usr', 'lib'), { recursive: true })

    // Copy only lib/app (JARs, Skiko native libs, resources, ShurikoVPN.cfg);
    // intentionally exclude jpackage's bin/ShurikoVPN and lib/libapplauncher.so (JDK-8348560).
    cpSync(distributableAppDir, appLibTarget, { recursive: true, verbatimSymlinks: true })

    // Build a self-contained JRE with bin/java intact (Compose's createRuntimeImage strips bin/java).
    const jlinkBin = desktopJdk
      ? join(desktopJdk.home, 'bin', 'jlink')
      : (Bun.which('jlink') ?? 'jlink')
    const jlinkArgs = [
      jlinkBin,
      '--add-modules',
      APPIMAGE_RUNTIME_MODULES.join(','),
      '--no-header-files',
      '--no-man-pages',
      '--output',
      runtimeTarget,
    ]
    if (Bun.which('objcopy')) {
      jlinkArgs.push('--strip-debug')
    }
    console.log(`==> Building AppImage bundled JRE via jlink (retaining bin/java)...`)
    runCommand(jlinkArgs, { cwd: REPO_ROOT, dryRun })

    const launcherScript = buildAppImageLauncherScript(packageName, mainClass)
    const appRunPath = join(appDir, 'AppRun')
    const usrBinLauncherPath = join(appDir, 'usr', 'bin', packageName)
    writeFileSync(appRunPath, launcherScript, 'utf8')
    chmodSync(appRunPath, 0o755)
    writeFileSync(usrBinLauncherPath, launcherScript, 'utf8')
    chmodSync(usrBinLauncherPath, 0o755)

    const desktopEntry = `[Desktop Entry]
Type=Application
Name=Shuriko VPN
Comment=Privacy-first WireGuard VPN client with unlinkable blind-token authentication
Exec=${packageName}
Icon=shuriko-vpn
Categories=Network;Security;
Terminal=false
StartupWMClass=dev-shuriko-vpn-desktop-MainKt
`
    writeFileSync(join(appDir, 'shuriko-vpn.desktop'), desktopEntry, 'utf8')

    if (existsSync(ICON_PNG_SOURCE)) {
      cpSync(ICON_PNG_SOURCE, join(appDir, 'shuriko-vpn.png'))
      cpSync(ICON_PNG_SOURCE, join(appDir, '.DirIcon'))
    } else {
      throw new Error(`App icon PNG not found at ${ICON_PNG_SOURCE}`)
    }

    mkdirSync(outDir, { recursive: true })
    if (existsSync(outputFile)) {
      rmSync(outputFile, { force: true })
    }
  }

  const tool = await resolveAppImageTool(dryRun)
  const hasFuse = existsSync('/dev/fuse')
  const toolArgs =
    tool.isAppImageBinary && !hasFuse
      ? [tool.path, '--appimage-extract-and-run', appDir, outputFile]
      : [tool.path, appDir, outputFile]

  const toolEnv: Record<string, string> = { ARCH: appImageArch }
  if (!hasFuse) {
    toolEnv.APPIMAGE_EXTRACT_AND_RUN = '1'
  }

  console.log(`==> Packaging AppImage -> ${outputFile}...`)
  runCommand(toolArgs, {
    cwd: REPO_ROOT,
    env: toolEnv,
    dryRun,
  })

  if (!dryRun && existsSync(outputFile)) {
    chmodSync(outputFile, 0o755)
  }
  return outputFile
}

function buildGradleInstaller(params: {
  format: Exclude<PackageFormat, 'appimage'>
  gradleCmd: string[]
  desktopJdk: JdkCandidate | null
  gradleEnv?: Record<string, string | undefined>
  outDir: string
  release: boolean
  dryRun: boolean
}): string[] {
  const { format, gradleCmd, desktopJdk, gradleEnv, outDir, release, dryRun } = params
  const cap = format.charAt(0).toUpperCase() + format.slice(1)
  const task = release ? `:desktop:packageRelease${cap}` : `:desktop:package${cap}`
  const variantDir = release ? 'main-release' : 'main'
  const binariesDir = join(
    CLIENTS_DIR,
    'desktop',
    'build',
    'compose',
    'binaries',
    variantDir,
    format,
  )

  const gradleArgs = [...gradleCmd, task]
  if (desktopJdk) {
    gradleArgs.push(`-PdesktopJavaHome=${desktopJdk.home}`)
  }

  console.log(`\n==> Building .${format} installer (${task})...`)
  runCommand(gradleArgs, { cwd: CLIENTS_DIR, env: gradleEnv, dryRun })

  if (dryRun) {
    return [join(outDir, `<generated>.${format}`)]
  }

  const produced = findFilesWithExtensions(binariesDir, [`.${format}`])
  if (produced.length === 0) {
    throw new Error(`No .${format} artifact found under ${binariesDir}`)
  }

  mkdirSync(outDir, { recursive: true })
  const copied: string[] = []
  for (const src of produced) {
    const dest = join(outDir, basename(src))
    cpSync(src, dest)
    copied.push(dest)
  }
  return copied
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const mb = bytes / (1024 * 1024)
  if (mb >= 1) return `${mb.toFixed(1)} MB`
  return `${(bytes / 1024).toFixed(1)} KB`
}

function sha256File(filePath: string): string {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex')
}

function writeSha256Sums(outDir: string, artifacts: string[]): string {
  const sumsPath = join(outDir, 'SHA256SUMS.txt')
  const entries = new Map<string, string>()

  if (existsSync(sumsPath)) {
    for (const line of readFileSync(sumsPath, 'utf8').split(/\r?\n/)) {
      const match = line.match(/^([a-f0-9]{64})\s+\*?(.+)$/i)
      if (!match) continue
      const [, hash, fileName] = match
      if (existsSync(join(outDir, fileName))) {
        entries.set(fileName, hash.toLowerCase())
      }
    }
  }

  for (const artifact of artifacts) {
    if (!existsSync(artifact)) continue
    entries.set(basename(artifact), sha256File(artifact))
  }

  const lines = [...entries.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([fileName, hash]) => `${hash}  ${fileName}`)

  writeFileSync(sumsPath, `${lines.join('\n')}\n`, 'utf8')
  return sumsPath
}

function resolveWindowsWixBinDir(): string | null {
  const candleOnPath = Bun.which('candle')
  if (candleOnPath && Bun.which('light')) {
    return dirname(candleOnPath)
  }
  const programFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)'
  const programFiles = process.env.ProgramFiles || 'C:\\Program Files'
  const candidates = [
    process.env.WIX ? join(process.env.WIX, 'bin') : null,
    join(programFilesX86, 'WiX Toolset v3.14', 'bin'),
    join(programFilesX86, 'WiX Toolset v3.11', 'bin'),
    join(programFiles, 'WiX Toolset v3.14', 'bin'),
  ].filter((d): d is string => Boolean(d))

  for (const dir of candidates) {
    if (existsSync(join(dir, 'candle.exe')) && existsSync(join(dir, 'light.exe'))) {
      return dir
    }
  }
  return null
}

function checkWindowsPrerequisites(
  formats: PackageFormat[],
  desktopJdk: JdkCandidate | null,
  dryRun: boolean,
): Record<string, string | undefined> {
  const extraEnv: Record<string, string | undefined> = {}
  const missing: string[] = []

  if (!desktopJdk) {
    missing.push(
      'JDK 17+ with jlink.exe and jpackage.exe (install via: winget install EclipseAdoptium.Temurin.21.JDK, or set JAVA_HOME / DESKTOP_JAVA_HOME)',
    )
  } else if (!process.env.JAVA_HOME?.trim() || !isValidPackagingJdk(process.env.JAVA_HOME.trim())) {
    extraEnv.JAVA_HOME = desktopJdk.home
  }

  const needsWix = formats.includes('exe') || formats.includes('msi')
  if (needsWix) {
    const wixBinDir = resolveWindowsWixBinDir()
    if (!wixBinDir) {
      missing.push(
        'WiX Toolset v3.x (candle.exe & light.exe — required by jpackage for .exe/.msi; install via: choco install wixtoolset --version=3.14.1 or WiX v3.14 release)',
      )
    } else if (!Bun.which('candle') || !Bun.which('light')) {
      const currentPath = process.env.PATH ?? process.env.Path ?? ''
      extraEnv.PATH = `${wixBinDir};${currentPath}`
    }
  }

  if (!dryRun && missing.length > 0) {
    throw new Error(`Missing required Windows packaging tools:\n  - ${missing.join('\n  - ')}`)
  }
  return extraEnv
}

function checkLinuxPrerequisites(formats: PackageFormat[], dryRun: boolean): void {
  if (dryRun) return
  const missing: string[] = []
  if (!Bun.which('objcopy')) {
    missing.push('objcopy (package: binutils — required by Compose jlink --strip-debug)')
  }
  if (formats.includes('deb')) {
    if (!Bun.which('dpkg-deb')) {
      missing.push('dpkg-deb (package: dpkg — required for .deb packaging)')
    }
    if (!Bun.which('fakeroot')) {
      missing.push('fakeroot (package: fakeroot — required for .deb packaging)')
    }
  }
  if (formats.includes('rpm')) {
    if (!Bun.which('rpmbuild')) {
      missing.push('rpmbuild (package: rpm-tools on Arch / rpm on Debian/Ubuntu — required for .rpm packaging)')
    }
  }
  if (missing.length > 0) {
    throw new Error(
      `Missing required Linux packaging tools:\n  - ${missing.join('\n  - ')}\n` +
        `Install them (e.g. 'sudo pacman -S binutils dpkg fakeroot rpm-tools' or 'sudo apt install binutils dpkg fakeroot rpm') and retry.`,
    )
  }
}

async function main(): Promise<void> {
  const hostOs = detectHostOs()
  const options = parseArgs(process.argv.slice(2), hostOs)

  if (options.help) {
    printHelp(hostOs)
    return
  }

  const { packageName, packageVersion, mainClass } = readDesktopMetadata()
  const gradleCmd = resolveGradleCommand(hostOs)
  const desktopJdk = resolveDesktopJdk(hostOs)

  console.log(`Shuriko VPN Desktop Packager`)
  console.log(`  Host OS  : ${hostOs} (${process.arch})`)
  console.log(`  App      : ${packageName} v${packageVersion}`)
  console.log(`  Formats  : ${options.formats.map((f) => `.${f}`).join(', ')}`)
  console.log(`  Output   : ${options.outDir}`)
  if (desktopJdk) {
    console.log(`  JDK      : ${desktopJdk.home} (Java ${desktopJdk.major})`)
  }
  if (options.dryRun) {
    console.log(`  Mode     : DRY RUN`)
  }

  let gradleEnv: Record<string, string | undefined> = {}
  if (hostOs === 'windows') {
    gradleEnv = checkWindowsPrerequisites(options.formats, desktopJdk, options.dryRun)
  } else if (hostOs === 'linux') {
    checkLinuxPrerequisites(options.formats, options.dryRun)
    if (
      options.formats.some((f) => f === 'deb' || f === 'rpm') &&
      desktopJdk &&
      desktopJdk.major === 21
    ) {
      console.warn(
        `\n[WARN] Building .deb/.rpm with JDK 21 (${desktopJdk.home}). OpenJDK 21 jpackage launchers suffer from JDK-8348560 (SIGABRT on exit). ` +
          `Install JDK 22+ (or set DESKTOP_JAVA_HOME=/path/to/jdk-22+) for .deb/.rpm builds. ` +
          `The .AppImage build bypasses libapplauncher.so and is unaffected.\n`,
      )
    }
  }

  if (!options.skipTests) {
    console.log(`\n==> Running core & desktop unit tests...`)
    runCommand([...gradleCmd, ':core:test', ':desktop:test'], {
      cwd: CLIENTS_DIR,
      env: gradleEnv,
      dryRun: options.dryRun,
    })
  }

  const artifacts: string[] = []
  for (const format of options.formats) {
    if (format === 'appimage') {
      const appImagePath = await buildLinuxAppImage({
        gradleCmd,
        desktopJdk,
        packageName,
        packageVersion,
        mainClass,
        outDir: options.outDir,
        release: options.release,
        dryRun: options.dryRun,
      })
      artifacts.push(appImagePath)
    } else {
      const files = buildGradleInstaller({
        format,
        gradleCmd,
        desktopJdk,
        gradleEnv,
        outDir: options.outDir,
        release: options.release,
        dryRun: options.dryRun,
      })
      artifacts.push(...files)
    }
  }

  let sumsPath: string | null = null
  if (options.checksums) {
    if (options.dryRun) {
      sumsPath = join(options.outDir, 'SHA256SUMS.txt')
      console.log(`\n==> [DRY RUN] Would generate ${sumsPath}`)
    } else if (artifacts.length > 0) {
      sumsPath = writeSha256Sums(options.outDir, artifacts)
      console.log(`\n==> Wrote SHA-256 checksums -> ${sumsPath}`)
    }
  }

  console.log(`\n==> Packaging complete!`)
  for (const artifact of artifacts) {
    const sizeLabel =
      !options.dryRun && existsSync(artifact) ? ` (${formatBytes(statSync(artifact).size)})` : ''
    console.log(`  • ${artifact}${sizeLabel}`)
  }
  if (sumsPath) {
    console.log(`  • ${sumsPath}`)
  }
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err)
  console.error(`\n[package-desktop] ERROR: ${message}`)
  process.exit(1)
})
