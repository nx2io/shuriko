package dev.shuriko.vpn.connect

import java.io.File
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.attribute.PosixFilePermission

/**
 * Native System WireGuard CLI tunnel driver for Windows, Linux, and macOS desktops.
 * - Linux: writes an ephemeral 0600 `/tmp/shuriko-vpn/shuriko0.conf` (zero-wiped on disconnect)
 *   and invokes `wg-quick up/down` (with `pkexec` elevation fallback) + `wg show shuriko0 transfer`.
 * - macOS: writes an ephemeral 0600 `/tmp/shuriko-vpn/shuriko0.conf` and invokes
 *   `wg-quick up/down` (resolving `/opt/homebrew/bin` & `/usr/local/bin` on Apple Silicon/Intel)
 *   with `osascript` administrator elevation fallback + `wg show` transfer counters.
 * - Windows: writes an ephemeral `shuriko0.conf` in the user's restricted local temp dir
 *   and invokes `wireguard.exe /installtunnelservice` / `/uninstalltunnelservice` + `wg.exe show`.
 */
class DesktopWgCliDriver(
    val interfaceName: String = "shuriko0",
    val os: TargetOs = detectHostOs(),
    private val commandRunner: (List<String>) -> CommandOutput = ::defaultRunCommand,
    private val linuxInterfaceExists: ((String) -> Boolean)? = null,
    private val configDir: File? = null,
) {
    data class CommandOutput(val exitCode: Int, val stdout: String, val stderr: String)

    @Volatile
    private var activeConfigFile: File? = null

    init {
        Runtime.getRuntime().addShutdownHook(
            Thread {
                runCatching { stop() }
            },
        )
    }

    fun isWireGuardInstalled(): Boolean {
        val checkCmd = when (os) {
            TargetOs.WINDOWS -> listOf(resolveWindowsBinary("wg.exe"), "--version")
            TargetOs.MACOS -> listOf(resolveMacBinary("wg"), "--version")
            else -> listOf("wg", "--version")
        }
        return runCatching { commandRunner(checkCmd).exitCode == 0 }.getOrDefault(false)
    }

    fun installWireGuard(): DesktopWgInstallResult {
        return DesktopWgCliInstaller(
            os = os,
            commandRunner = commandRunner,
            isInstalledCheck = ::isWireGuardInstalled,
            downloadDir = configDir,
        ).install()
    }

    /**
     * Probes whether the WireGuard OS interface is currently active.
     * Returns `true` if confirmed active, `false` if confirmed absent/down,
     * or `null` if the probe could not be determined without elevated privileges.
     */
    fun isTunnelActive(): Boolean? {
        return when (os) {
            TargetOs.LINUX -> {
                if (linuxInterfaceExists != null) {
                    return linuxInterfaceExists.invoke(interfaceName)
                }
                val sysClassNet = File("/sys/class/net")
                if (sysClassNet.isDirectory) {
                    return File(sysClassNet, interfaceName).exists()
                }
                probeWithWgShow("wg")
            }
            TargetOs.MACOS -> probeWithWgShow(resolveMacBinary("wg"), resolveMacInterfaceName())
            TargetOs.WINDOWS -> probeWithWgShow(resolveWindowsBinary("wg.exe"), interfaceName)
                ?: probeWindowsAdapterActive()
            else -> null
        }
    }

    fun start(configText: String): Boolean {
        val confFile = writeSecureConfigFile(configText)
        activeConfigFile = confFile
        val upCmd = when (os) {
            TargetOs.WINDOWS -> listOf(resolveWindowsBinary("wireguard.exe"), "/installtunnelservice", confFile.absolutePath)
            TargetOs.MACOS -> listOf(resolveMacBinary("wg-quick"), "up", confFile.absolutePath)
            else -> listOf("pkexec", "wg-quick", "up", confFile.absolutePath)
        }
        val result = runCatching { commandRunner(upCmd) }.getOrNull()
        if (result != null && result.exitCode == 0) {
            return true
        }
        if (os == TargetOs.LINUX) {
            val direct = runCatching {
                commandRunner(listOf("wg-quick", "up", confFile.absolutePath))
            }.getOrNull()
            if (direct != null && direct.exitCode == 0) {
                return true
            }
        } else if (os == TargetOs.MACOS) {
            val wgQuick = resolveMacBinary("wg-quick")
            val escapedPath = confFile.absolutePath.replace("\"", "\\\"")
            val osa = runCatching {
                commandRunner(
                    listOf(
                        "osascript",
                        "-e",
                        "do shell script \"PATH=$MACOS_EXTRA_PATH:\$PATH '$wgQuick' up '$escapedPath'\" with administrator privileges",
                    ),
                )
            }.getOrNull()
            if (osa != null && osa.exitCode == 0) {
                return true
            }
        } else if (os == TargetOs.WINDOWS) {
            val elevated = runWindowsElevatedWireGuard(
                listOf("/installtunnelservice", confFile.absolutePath),
            )
            if (elevated != null && elevated.exitCode == 0) {
                return true
            }
        }
        shredConfigFile(confFile)
        activeConfigFile = null
        return false
    }

    fun reconfigure(configText: String): Boolean {
        if (!stop()) return false
        return start(configText)
    }

    /**
     * Tears down the active WireGuard interface using symmetric privilege elevation
     * fallbacks on Linux (`pkexec`) and macOS (`osascript`). Only shreds the ephemeral
     * config file once teardown succeeds or the interface is confirmed inactive.
     */
    fun stop(): Boolean {
        val confFile = activeConfigFile ?: defaultConfigFile().takeIf { it.exists() }
        val target = confFile?.absolutePath ?: interfaceName

        val stopped = when (os) {
            TargetOs.WINDOWS -> stopWindows()

            TargetOs.MACOS -> stopMacOs(target)

            else -> stopLinux(target)
        }

        val confirmedDown = stopped || isTunnelActive() == false
        if (confirmedDown && confFile != null) {
            shredConfigFile(confFile)
            activeConfigFile = null
        }
        return confirmedDown
    }

    /**
     * Cleans up any orphaned WireGuard interface or leftover ephemeral config file
     * remaining from a previous crash or abrupt termination.
     */
    fun cleanupOrphanedTunnel(): Boolean {
        val staleConf = activeConfigFile ?: defaultConfigFile().takeIf { it.exists() }
        val active = isTunnelActive() == true
        if (active) {
            return stop()
        }
        if (staleConf != null && staleConf.exists()) {
            shredConfigFile(staleConf)
            activeConfigFile = null
            return true
        }
        return false
    }

    /**
     * Queries tunnel transfer counters `(rxBytes, txBytes)` across all desktop OSes without
     * requiring root/administrator privileges:
     * - Linux: reads `/sys/class/net/<interface>/statistics/{rx,tx}_bytes`, falling back to `wg show`.
     * - macOS: tries `wg show <utun> transfer`, falling back to unprivileged `netstat -ibn -I <utun>`.
     * - Windows: tries `wg.exe show <interface> transfer`, falling back to unprivileged PowerShell
     *   `Get-NetAdapterStatistics -Name <interface>`.
     */
    fun trafficTotals(): Pair<Long, Long>? {
        return when (os) {
            TargetOs.LINUX -> {
                readLinuxSysfsTransfer(interfaceName)
                    ?: queryWgShowTransfer("wg", interfaceName)
            }
            TargetOs.MACOS -> {
                val resolvedIf = resolveMacInterfaceName()
                queryWgShowTransfer(resolveMacBinary("wg"), resolvedIf)
                    ?: queryMacNetstatTransfer(resolvedIf)
            }
            TargetOs.WINDOWS -> {
                queryWgShowTransfer(resolveWindowsBinary("wg.exe"), interfaceName)
                    ?: queryWindowsAdapterTransfer()
            }
            else -> null
        }
    }

    /**
     * Returns the newest peer handshake epoch timestamp (milliseconds), or `null` if unavailable
     * or no handshake has completed yet.
     */
    fun latestHandshakeEpochMillis(): Long? {
        val (wgBin, targetIf) = when (os) {
            TargetOs.LINUX -> "wg" to interfaceName
            TargetOs.MACOS -> resolveMacBinary("wg") to resolveMacInterfaceName()
            TargetOs.WINDOWS -> resolveWindowsBinary("wg.exe") to interfaceName
            else -> return null
        }
        val out = runCatching {
            commandRunner(listOf(wgBin, "show", targetIf, "latest-handshakes"))
        }.getOrNull() ?: return null
        if (out.exitCode != 0 || out.stdout.isBlank()) return null
        return parseWgLatestHandshakeOutput(out.stdout)
    }

    fun resolvedTunnelInterfaceName(): String = when (os) {
        TargetOs.MACOS -> resolveMacInterfaceName()
        else -> interfaceName
    }

    private fun queryWgShowTransfer(wgBin: String, targetInterface: String): Pair<Long, Long>? {
        val out = runCatching {
            commandRunner(listOf(wgBin, "show", targetInterface, "transfer"))
        }.getOrNull() ?: return null
        if (out.exitCode != 0 || out.stdout.isBlank()) return null
        return parseWgTransferOutput(out.stdout)
    }

    private fun readLinuxSysfsTransfer(targetInterface: String): Pair<Long, Long>? {
        val statsDir = File("/sys/class/net/$targetInterface/statistics")
        val rxFile = File(statsDir, "rx_bytes")
        val txFile = File(statsDir, "tx_bytes")
        if (!rxFile.isFile || !txFile.isFile) return null
        val rx = runCatching { rxFile.readText().trim().toLongOrNull() }.getOrNull() ?: return null
        val tx = runCatching { txFile.readText().trim().toLongOrNull() }.getOrNull() ?: return null
        return rx to tx
    }

    private fun queryMacNetstatTransfer(targetInterface: String): Pair<Long, Long>? {
        val out = runCatching {
            commandRunner(listOf("netstat", "-ibn", "-I", targetInterface))
        }.getOrNull() ?: return null
        if (out.exitCode != 0 || out.stdout.isBlank()) return null
        return parseMacNetstatOutput(out.stdout)
    }

    private fun queryWindowsAdapterTransfer(): Pair<Long, Long>? {
        val escapedIf = interfaceName.replace("'", "''")
        val script =
            "\$s = Get-NetAdapterStatistics -Name '$escapedIf' -ErrorAction SilentlyContinue | Select-Object -First 1; " +
                "if (\$s) { Write-Output \"\$(\$s.ReceivedBytes) \$(\$s.SentBytes)\" }"
        val out = runCatching {
            commandRunner(
                listOf(
                    "powershell.exe",
                    "-NoProfile",
                    "-NonInteractive",
                    "-ExecutionPolicy",
                    "Bypass",
                    "-Command",
                    script,
                ),
            )
        }.getOrNull() ?: return null
        if (out.exitCode != 0 || out.stdout.isBlank()) return null
        return parseWindowsAdapterStatsOutput(out.stdout)
    }

    private fun probeWindowsAdapterActive(): Boolean? {
        val escapedIf = interfaceName.replace("'", "''")
        val script =
            "(Get-NetAdapter -Name '$escapedIf' -ErrorAction SilentlyContinue | Select-Object -First 1).Status"
        val out = runCatching {
            commandRunner(
                listOf(
                    "powershell.exe",
                    "-NoProfile",
                    "-NonInteractive",
                    "-ExecutionPolicy",
                    "Bypass",
                    "-Command",
                    script,
                ),
            )
        }.getOrNull() ?: return null
        if (out.exitCode != 0) return null
        val status = out.stdout.trim().lowercase()
        return when {
            status == "up" -> true
            status.isEmpty() || status == "disconnected" || status == "disabled" || status == "not present" -> false
            else -> null
        }
    }

    private fun resolveMacInterfaceName(): String {
        val nameFile = File("/var/run/wireguard/$interfaceName.name")
        val resolved = runCatching {
            if (nameFile.isFile) nameFile.readText().trim() else null
        }.getOrNull()
        return resolved?.takeIf { it.isNotEmpty() } ?: interfaceName
    }

    private fun stopWindows(): Boolean {
        val direct = runCatching {
            commandRunner(listOf(resolveWindowsBinary("wireguard.exe"), "/uninstalltunnelservice", interfaceName))
        }.getOrNull()
        if (direct != null && direct.exitCode == 0) return true
        if (isTunnelActive() == false) return true

        val elevated = runWindowsElevatedWireGuard(
            listOf("/uninstalltunnelservice", interfaceName),
        )
        return (elevated != null && elevated.exitCode == 0) || isTunnelActive() == false
    }

    private fun runWindowsElevatedWireGuard(args: List<String>): CommandOutput? {
        val wgExe = resolveWindowsBinary("wireguard.exe").replace("'", "''")
        val psArgs = args.joinToString(", ") { arg ->
            val escaped = arg.replace("'", "''")
            if (escaped.any { it.isWhitespace() }) "'\"$escaped\"'" else "'$escaped'"
        }
        val script =
            "try { \$p = Start-Process -FilePath '$wgExe' -ArgumentList @($psArgs) -Verb RunAs -WindowStyle Hidden -Wait -PassThru; " +
                "if (\$null -eq \$p) { exit 1 }; exit \$p.ExitCode } catch { exit 1 }"
        return runCatching {
            commandRunner(
                listOf(
                    "powershell.exe",
                    "-NoProfile",
                    "-NonInteractive",
                    "-ExecutionPolicy",
                    "Bypass",
                    "-Command",
                    script,
                ),
            )
        }.getOrNull()
    }

    private fun stopLinux(target: String): Boolean {
        val direct = runCatching {
            commandRunner(listOf("wg-quick", "down", target))
        }.getOrNull()
        if (direct != null && direct.exitCode == 0) return true
        if (isTunnelActive() == false) return true

        val elevated = runCatching {
            commandRunner(listOf("pkexec", "wg-quick", "down", target))
        }.getOrNull()
        if (elevated != null && elevated.exitCode == 0) return true
        if (isTunnelActive() == false) return true

        // Fallback if interface exists without a matching config file
        val ipLinkDirect = runCatching {
            commandRunner(listOf("ip", "link", "delete", "dev", interfaceName))
        }.getOrNull()
        if (ipLinkDirect != null && ipLinkDirect.exitCode == 0) return true

        val ipLinkElevated = runCatching {
            commandRunner(listOf("pkexec", "ip", "link", "delete", "dev", interfaceName))
        }.getOrNull()
        return (ipLinkElevated != null && ipLinkElevated.exitCode == 0) || isTunnelActive() == false
    }

    private fun stopMacOs(target: String): Boolean {
        val wgQuick = resolveMacBinary("wg-quick")
        val direct = runCatching {
            commandRunner(listOf(wgQuick, "down", target))
        }.getOrNull()
        if (direct != null && direct.exitCode == 0) return true
        if (isTunnelActive() == false) return true

        val escapedTarget = target.replace("\"", "\\\"")
        val osa = runCatching {
            commandRunner(
                listOf(
                    "osascript",
                    "-e",
                    "do shell script \"PATH=$MACOS_EXTRA_PATH:\$PATH '$wgQuick' down '$escapedTarget'\" with administrator privileges",
                ),
            )
        }.getOrNull()
        return (osa != null && osa.exitCode == 0) || isTunnelActive() == false
    }

    private fun probeWithWgShow(wgBin: String, targetInterface: String = interfaceName): Boolean? {
        val out = runCatching {
            commandRunner(listOf(wgBin, "show", targetInterface))
        }.getOrNull() ?: return null
        if (out.exitCode == 0) return true
        val err = out.stderr.lowercase()
        if (
            err.contains("operation not permitted") ||
            err.contains("permission denied") ||
            err.contains("access is denied") ||
            err.contains("privilege")
        ) {
            return null
        }
        return false
    }

    private fun resolveMacBinary(name: String): String {
        val candidates = listOf(
            "/opt/homebrew/bin/$name",
            "/usr/local/bin/$name",
            "/usr/bin/$name",
        )
        return candidates.firstOrNull { File(it).canExecute() } ?: name
    }

    private fun resolveWindowsBinary(name: String): String {
        val programFiles = System.getenv("ProgramFiles")?.takeIf { it.isNotBlank() } ?: "C:\\Program Files"
        val programFilesX86 = System.getenv("ProgramFiles(x86)")?.takeIf { it.isNotBlank() } ?: "C:\\Program Files (x86)"
        val candidates = listOf(
            File(File(programFiles, "WireGuard"), name),
            File(File(programFilesX86, "WireGuard"), name),
        )
        return candidates.firstOrNull { it.isFile }?.absolutePath ?: name
    }

    private fun defaultConfigFile(): File {
        val dir = configDir ?: File(System.getProperty("java.io.tmpdir"), "shuriko-vpn")
        return File(dir, "$interfaceName.conf")
    }

    private fun writeSecureConfigFile(configText: String): File {
        val file = defaultConfigFile()
        file.parentFile?.mkdirs()
        file.writeText(configText, StandardCharsets.UTF_8)
        runCatching {
            Files.setPosixFilePermissions(
                file.toPath(),
                setOf(PosixFilePermission.OWNER_READ, PosixFilePermission.OWNER_WRITE),
            )
        }
        return file
    }

    private fun shredConfigFile(file: File) {
        runCatching {
            if (file.exists()) {
                val len = file.length().toInt().coerceAtLeast(64)
                file.writeBytes(ByteArray(len))
                file.delete()
            }
        }
    }

    companion object {
        fun detectHostOs(): TargetOs {
            val name = System.getProperty("os.name").orEmpty().lowercase()
            return when {
                name.contains("win") -> TargetOs.WINDOWS
                name.contains("mac") || name.contains("darwin") -> TargetOs.MACOS
                name.contains("ios") -> TargetOs.IOS
                else -> TargetOs.LINUX
            }
        }

        fun parseWgTransferOutput(stdout: String): Pair<Long, Long>? {
            var totalRx = 0L
            var totalTx = 0L
            var matched = false
            for (line in stdout.lineSequence()) {
                val parts = line.trim().split(Regex("\\s+"))
                if (parts.size >= 3) {
                    val rx = parts[1].toLongOrNull()
                    val tx = parts[2].toLongOrNull()
                    if (rx != null && tx != null) {
                        totalRx += rx
                        totalTx += tx
                        matched = true
                    }
                }
            }
            return if (matched) totalRx to totalTx else null
        }

        fun parseWgLatestHandshakeOutput(stdout: String): Long? {
            var newestSec = 0L
            for (line in stdout.lineSequence()) {
                val parts = line.trim().split(Regex("\\s+"))
                if (parts.size >= 2) {
                    val sec = parts[1].toLongOrNull() ?: continue
                    if (sec > newestSec) newestSec = sec
                }
            }
            return if (newestSec > 0L) newestSec * 1000L else null
        }

        /**
         * Parses BSD/macOS `netstat -ibn -I <utun>` output and extracts `(Ibytes, Obytes)`
         * from the `<Link#...>` row (or the first valid interface data row).
         */
        fun parseMacNetstatOutput(stdout: String): Pair<Long, Long>? {
            var fallback: Pair<Long, Long>? = null
            for (line in stdout.lineSequence()) {
                val trimmed = line.trim()
                if (trimmed.isEmpty() || trimmed.startsWith("Name")) continue
                val parts = trimmed.split(Regex("\\s+"))
                // Trailing columns are always: Ipkts Ierrs Ibytes Opkts Oerrs Obytes Coll (7 columns)
                if (parts.size < 9) continue
                val rx = parts[parts.size - 5].toLongOrNull() ?: continue
                val tx = parts[parts.size - 2].toLongOrNull() ?: continue
                if (parts.any { it.startsWith("<Link#") }) {
                    return rx to tx
                }
                if (fallback == null) {
                    fallback = rx to tx
                }
            }
            return fallback
        }

        /**
         * Parses `<receivedBytes> <sentBytes>` emitted by Windows `Get-NetAdapterStatistics`.
         */
        fun parseWindowsAdapterStatsOutput(stdout: String): Pair<Long, Long>? {
            for (line in stdout.lineSequence()) {
                val parts = line.trim().split(Regex("\\s+"))
                if (parts.size >= 2) {
                    val rx = parts[0].toLongOrNull()
                    val tx = parts[1].toLongOrNull()
                    if (rx != null && tx != null) {
                        return rx to tx
                    }
                }
            }
            return null
        }

        internal const val MACOS_EXTRA_PATH = "/opt/homebrew/bin:/usr/local/bin"

        internal fun defaultRunCommand(command: List<String>): CommandOutput {
            val pb = ProcessBuilder(command)
            if (detectHostOs() == TargetOs.MACOS) {
                val env = pb.environment()
                val existingPath = env["PATH"].orEmpty()
                if (!existingPath.contains("/opt/homebrew/bin")) {
                    env["PATH"] = if (existingPath.isBlank()) MACOS_EXTRA_PATH else "$MACOS_EXTRA_PATH:$existingPath"
                }
            }
            val process = pb.start()
            val stdout = process.inputStream.bufferedReader().use { it.readText() }
            val stderr = process.errorStream.bufferedReader().use { it.readText() }
            val code = process.waitFor()
            return CommandOutput(code, stdout, stderr)
        }
    }
}
