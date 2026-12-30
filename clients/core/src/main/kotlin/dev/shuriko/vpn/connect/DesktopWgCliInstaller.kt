package dev.shuriko.vpn.connect

import java.io.File
import java.net.HttpURLConnection
import java.net.URI
import java.nio.charset.StandardCharsets
import java.util.Base64

data class DesktopWgInstallResult(
    val installed: Boolean,
    val method: String? = null,
    val message: String,
    val messageKey: String? = null,
    val messageArgs: List<Any> = emptyList(),
)

/**
 * Automatic cross-platform installer for native WireGuard CLI tools on desktop OSes:
 * - Windows: tries `winget`, then Chocolatey (`choco`), then downloads & runs the official signed
 *   `wireguard-installer.exe` (which installs Wintun + `wireguard.exe` + `wg.exe`).
 * - Linux: detects the system package manager (`apt-get`, `pacman`, `dnf`, `zypper`, `apk`,
 *   `xbps-install`) and installs `wireguard-tools` via `pkexec` (native OS auth dialog) or directly
 *   when already running as root.
 * - macOS: installs `wireguard-tools` (including `wg`, `wg-quick`, and `wireguard-go`) via Homebrew,
 *   and offers an automated Terminal bootstrap when Homebrew is not yet present.
 */
class DesktopWgCliInstaller(
    private val os: TargetOs = DesktopWgCliDriver.detectHostOs(),
    private val commandRunner: (List<String>) -> DesktopWgCliDriver.CommandOutput = DesktopWgCliDriver::defaultRunCommand,
    private val isInstalledCheck: () -> Boolean,
    private val binaryExists: (String) -> Boolean = ::defaultBinaryExists,
    private val fileDownloader: (String, File) -> Boolean = ::defaultDownloadFile,
    private val downloadDir: File? = null,
) {
    fun install(): DesktopWgInstallResult {
        if (isInstalledCheck()) {
            return DesktopWgInstallResult(
                installed = true,
                method = "existing",
                message = "WireGuard CLI is already installed.",
                messageKey = "desktop_wg_msg_already_installed",
            )
        }

        return when (os) {
            TargetOs.WINDOWS -> installWindows()
            TargetOs.MACOS -> installMacOs()
            TargetOs.LINUX -> installLinux()
            else -> DesktopWgInstallResult(
                installed = false,
                message = "Automatic WireGuard CLI installation is only supported on Windows, Linux, and macOS.",
                messageKey = "desktop_wg_msg_unsupported_os",
            )
        }
    }

    private fun installWindows(): DesktopWgInstallResult {
        val attempted = mutableListOf<String>()

        // 1. winget (pre-installed on Windows 10/11)
        if (binaryExists("winget")) {
            attempted += "winget"
            runCatching {
                commandRunner(
                    listOf(
                        "winget",
                        "install",
                        "--id",
                        "WireGuard.WireGuard",
                        "-e",
                        "--silent",
                        "--accept-package-agreements",
                        "--accept-source-agreements",
                    ),
                )
            }
            if (isInstalledCheck()) {
                return DesktopWgInstallResult(
                    installed = true,
                    method = "winget",
                    message = "WireGuard installed successfully via winget.",
                    messageKey = "desktop_wg_msg_installed_winget",
                )
            }
        }

        // 2. Chocolatey
        val chocoBin = resolveWindowsChoco()
        if (chocoBin != null) {
            attempted += "choco"
            runWindowsElevatedPowerShell("& '${escapePowerShellSingleQuoted(chocoBin)}' install wireguard -y --no-progress")
            if (isInstalledCheck()) {
                return DesktopWgInstallResult(
                    installed = true,
                    method = "choco",
                    message = "WireGuard installed successfully via Chocolatey.",
                    messageKey = "desktop_wg_msg_installed_choco",
                )
            }
        }

        // 3. Direct official signed WireGuard Windows installer
        attempted += "official-installer"
        val installerDir = downloadDir ?: File(System.getProperty("java.io.tmpdir"), "shuriko-vpn")
        installerDir.mkdirs()
        val installerFile = File(installerDir, "wireguard-installer.exe")
        val downloaded = runCatching {
            fileDownloader(WINDOWS_WIREGUARD_INSTALLER_URL, installerFile)
        }.getOrDefault(false)
        if (downloaded) {
            try {
                runWindowsElevatedPowerShell(
                    "Start-Process -FilePath '${escapePowerShellSingleQuoted(installerFile.absolutePath)}' -Wait",
                )
            } finally {
                runCatching { installerFile.delete() }
            }
            if (isInstalledCheck()) {
                return DesktopWgInstallResult(
                    installed = true,
                    method = "official-installer",
                    message = "WireGuard installed successfully via the official installer.",
                    messageKey = "desktop_wg_msg_installed_official",
                )
            }
        }

        return DesktopWgInstallResult(
            installed = false,
            message = "Could not install WireGuard automatically (tried: ${attempted.joinToString(", ")}). " +
                "Approve the administrator prompt or install manually from wireguard.com/install.",
            messageKey = "desktop_wg_msg_install_failed_windows",
            messageArgs = listOf(attempted.joinToString(", ")),
        )
    }

    private fun installLinux(): DesktopWgInstallResult {
        val isRoot = isUnixRoot()
        val pmSpec = detectLinuxPackageManager()
            ?: return DesktopWgInstallResult(
                installed = false,
                message = "No supported Linux package manager found (apt-get, pacman, dnf, zypper, apk, xbps-install). " +
                    "Install wireguard-tools manually and click Re-check.",
                messageKey = "desktop_wg_msg_linux_no_pkg_manager",
            )

        val cmd = if (isRoot) {
            pmSpec.directCmd
        } else if (binaryExists("pkexec")) {
            listOf("pkexec") + pmSpec.directCmd
        } else {
            return DesktopWgInstallResult(
                installed = false,
                message = "Administrator elevation (pkexec) is not available. Run: sudo ${pmSpec.humanCommand}",
                messageKey = "desktop_wg_msg_linux_no_pkexec",
                messageArgs = listOf(pmSpec.humanCommand),
            )
        }

        val out = runCatching { commandRunner(cmd) }.getOrNull()
        if (isInstalledCheck()) {
            return DesktopWgInstallResult(
                installed = true,
                method = pmSpec.name,
                message = "wireguard-tools installed successfully via ${pmSpec.name}.",
                messageKey = "desktop_wg_msg_installed_linux",
                messageArgs = listOf(pmSpec.name),
            )
        }

        val detail = out?.stderr?.trim()?.takeIf { it.isNotEmpty() }?.lines()?.lastOrNull()
        val hint = if (detail != null) " ($detail)" else ""
        return DesktopWgInstallResult(
            installed = false,
            message = "Automatic installation via ${pmSpec.name} did not complete$hint. " +
                "You can also run: sudo ${pmSpec.humanCommand}",
            messageKey = if (detail != null) {
                "desktop_wg_msg_linux_incomplete_detail"
            } else {
                "desktop_wg_msg_linux_incomplete"
            },
            messageArgs = if (detail != null) {
                listOf(pmSpec.name, detail, pmSpec.humanCommand)
            } else {
                listOf(pmSpec.name, pmSpec.humanCommand)
            },
        )
    }

    private fun installMacOs(): DesktopWgInstallResult {
        val brew = resolveMacHomebrew()
        if (brew != null) {
            val out = runCatching {
                commandRunner(listOf(brew, "install", "wireguard-tools"))
            }.getOrNull()
            if (isInstalledCheck()) {
                return DesktopWgInstallResult(
                    installed = true,
                    method = "homebrew",
                    message = "wireguard-tools installed successfully via Homebrew.",
                    messageKey = "desktop_wg_msg_installed_homebrew",
                )
            }
            val detail = out?.stderr?.trim()?.takeIf { it.isNotEmpty() }?.lines()?.lastOrNull()
            val hint = if (detail != null) " ($detail)" else ""
            return DesktopWgInstallResult(
                installed = false,
                message = "Homebrew installation of wireguard-tools did not complete$hint. " +
                    "Run 'brew install wireguard-tools' in Terminal and click Re-check.",
                messageKey = if (detail != null) {
                    "desktop_wg_msg_homebrew_incomplete_detail"
                } else {
                    "desktop_wg_msg_homebrew_incomplete"
                },
                messageArgs = if (detail != null) listOf(detail) else emptyList(),
            )
        }

        // Homebrew is not installed: launch Terminal with the official Homebrew + wireguard-tools one-liner
        if (binaryExists("osascript")) {
            val bootstrapCmd =
                "/bin/bash -c \"\$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)\" && " +
                    "(eval \"\$(/opt/homebrew/bin/brew shellenv)\" 2>/dev/null || eval \"\$(/usr/local/bin/brew shellenv)\" 2>/dev/null) && " +
                    "brew install wireguard-tools"
            val escaped = bootstrapCmd.replace("\\", "\\\\").replace("\"", "\\\"")
            runCatching {
                commandRunner(
                    listOf(
                        "osascript",
                        "-e",
                        "tell application \"Terminal\" to do script \"$escaped\"",
                        "-e",
                        "tell application \"Terminal\" to activate",
                    ),
                )
            }
            return DesktopWgInstallResult(
                installed = false,
                method = "homebrew-terminal",
                message = "Opened Terminal to install Homebrew and wireguard-tools. " +
                    "Complete the prompt there, then click Re-check WireGuard Engine.",
                messageKey = "desktop_wg_msg_homebrew_terminal",
            )
        }

        return DesktopWgInstallResult(
            installed = false,
            message = "Homebrew was not found. Install Homebrew from brew.sh, then run 'brew install wireguard-tools'.",
            messageKey = "desktop_wg_msg_homebrew_not_found",
        )
    }

    private data class LinuxPmSpec(
        val name: String,
        val directCmd: List<String>,
        val humanCommand: String,
    )

    private fun detectLinuxPackageManager(): LinuxPmSpec? {
        return when {
            binaryExists("apt-get") -> LinuxPmSpec(
                name = "apt-get",
                directCmd = listOf("sh", "-c", "apt-get update && apt-get install -y wireguard-tools"),
                humanCommand = "apt-get update && sudo apt-get install -y wireguard-tools",
            )
            binaryExists("pacman") -> LinuxPmSpec(
                name = "pacman",
                directCmd = listOf("pacman", "-S", "--noconfirm", "--needed", "wireguard-tools"),
                humanCommand = "pacman -S --needed wireguard-tools",
            )
            binaryExists("dnf") -> LinuxPmSpec(
                name = "dnf",
                directCmd = listOf("dnf", "install", "-y", "wireguard-tools"),
                humanCommand = "dnf install -y wireguard-tools",
            )
            binaryExists("zypper") -> LinuxPmSpec(
                name = "zypper",
                directCmd = listOf("zypper", "--non-interactive", "install", "wireguard-tools"),
                humanCommand = "zypper install -y wireguard-tools",
            )
            binaryExists("apk") -> LinuxPmSpec(
                name = "apk",
                directCmd = listOf("apk", "add", "wireguard-tools"),
                humanCommand = "apk add wireguard-tools",
            )
            binaryExists("xbps-install") -> LinuxPmSpec(
                name = "xbps-install",
                directCmd = listOf("xbps-install", "-Sy", "wireguard-tools"),
                humanCommand = "xbps-install -Sy wireguard-tools",
            )
            else -> null
        }
    }

    private fun isUnixRoot(): Boolean {
        val out = runCatching { commandRunner(listOf("id", "-u")) }.getOrNull()
        return out != null && out.exitCode == 0 && out.stdout.trim() == "0"
    }

    private fun resolveWindowsChoco(): String? {
        if (binaryExists("choco")) return "choco"
        val defaultChoco = "C:\\ProgramData\\chocolatey\\bin\\choco.exe"
        if (File(defaultChoco).isFile) return defaultChoco
        return null
    }

    private fun resolveMacHomebrew(): String? {
        val candidates = listOf("/opt/homebrew/bin/brew", "/usr/local/bin/brew")
        for (candidate in candidates) {
            if (File(candidate).canExecute()) return candidate
        }
        return if (binaryExists("brew")) "brew" else null
    }

    private fun runWindowsElevatedPowerShell(script: String): DesktopWgCliDriver.CommandOutput? {
        val encoded = Base64.getEncoder().encodeToString(script.toByteArray(StandardCharsets.UTF_16LE))
        return runCatching {
            commandRunner(
                listOf(
                    "powershell.exe",
                    "-NoProfile",
                    "-ExecutionPolicy",
                    "Bypass",
                    "-Command",
                    "Start-Process powershell.exe -Verb RunAs -Wait -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-EncodedCommand','$encoded'",
                ),
            )
        }.getOrNull()
    }

    private fun escapePowerShellSingleQuoted(value: String): String = value.replace("'", "''")

    companion object {
        const val WINDOWS_WIREGUARD_INSTALLER_URL =
            "https://download.wireguard.com/windows-client/wireguard-installer.exe"

        internal fun defaultBinaryExists(name: String): Boolean {
            val pathEnv = System.getenv("PATH") ?: System.getenv("Path") ?: return false
            val isWindows = System.getProperty("os.name").orEmpty().lowercase().contains("win")
            val extensions = if (isWindows && !name.contains('.')) {
                listOf(".exe", ".cmd", ".bat", "")
            } else {
                listOf("")
            }
            for (dir in pathEnv.split(File.pathSeparatorChar)) {
                if (dir.isBlank()) continue
                for (ext in extensions) {
                    val file = File(dir, name + ext)
                    if (file.isFile && (isWindows || file.canExecute())) {
                        return true
                    }
                }
            }
            return false
        }

        internal fun defaultDownloadFile(url: String, target: File): Boolean {
            // HttpURLConnection is on both desktop JDKs and Android. java.net.http is not
            // in the Android SDK, and R8 fails the release build when :core references it.
            val connection = URI.create(url).toURL().openConnection() as HttpURLConnection
            try {
                connection.instanceFollowRedirects = true
                connection.connectTimeout = 15_000
                connection.readTimeout = 60_000
                connection.requestMethod = "GET"
                if (connection.responseCode !in 200..299) return false
                connection.inputStream.use { input ->
                    target.outputStream().use { output -> input.copyTo(output) }
                }
                return target.length() > 0L
            } finally {
                connection.disconnect()
            }
        }
    }
}
