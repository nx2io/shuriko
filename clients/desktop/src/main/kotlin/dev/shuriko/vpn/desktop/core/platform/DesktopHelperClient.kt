package dev.shuriko.vpn.desktop.core.platform

import dev.shuriko.vpn.connect.DesktopWgCliDriver
import dev.shuriko.vpn.connect.TargetOs
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import java.io.BufferedReader
import java.io.BufferedWriter
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.io.RandomAccessFile
import java.nio.channels.Channels
import java.nio.channels.SocketChannel
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.nio.file.attribute.PosixFilePermission
import java.nio.charset.StandardCharsets
import java.net.StandardProtocolFamily
import java.net.UnixDomainSocketAddress
import java.security.MessageDigest
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicLong

interface DesktopEngineHelper {
    val hostOs: TargetOs
    fun isAvailable(): Boolean
    fun startEngine(configJson: String): String?
    fun switchEngine(configJson: String): String?
    fun stopEngine(): String?
    fun getStatsJson(): String?
    fun applyNftables(rules: String): Boolean?
    fun shutdown()
}

/**
 * JSON-RPC client for the privileged Go engine bundled with the desktop app.
 * Linux uses a pkexec child process, macOS a per-user launchd Unix socket,
 * and Windows a per-user named pipe owned by the helper service.
 */
class DesktopHelperClient(
    override val hostOs: TargetOs = DesktopWgCliDriver.detectHostOs(),
    private val explicitHelperPath: File? = null,
    private val linuxPrivilegeWrapper: (String) -> List<String> = { listOf("pkexec", it) },
) : DesktopEngineHelper {
    private val lock = Any()
    private val requestId = AtomicLong(1L)
    private var process: Process? = null
    private var transport: Any? = null
    private var writer: BufferedWriter? = null
    private var reader: BufferedReader? = null
    private var stderrThread: Thread? = null

    @Volatile
    private var processStderr: String = ""

    @Volatile
    private var lastError: String? = null

    init {
        Runtime.getRuntime().addShutdownHook(Thread { runCatching { shutdown() } })
    }

    override fun isAvailable(): Boolean = resolveHelperBinary() != null

    private val resolvedHelper: File? by lazy {
        val executable = if (hostOs == TargetOs.WINDOWS) "shuriko-helper.exe" else "shuriko-helper"
        val resources = System.getProperty("compose.application.resources.dir")
            ?.takeIf { it.isNotBlank() }?.let(::File)
        val candidates = buildList {
            explicitHelperPath?.let(::add)
            System.getenv("SHURIKO_HELPER_BIN")?.takeIf { it.isNotBlank() }?.let(::File)?.let(::add)
            if (resources != null) {
                add(File(resources, executable))
                add(File(resources.parentFile, executable))
            }
            if (hostOs == TargetOs.LINUX) {
                add(File("/usr/local/libexec/shuriko-helper"))
                add(File("/usr/lib/shuriko-vpn/shuriko-helper"))
            }
            add(File("engine/build/app-resources/${hostOs.resourceDirectory}/$executable"))
            add(File("clients/engine/build/app-resources/${hostOs.resourceDirectory}/$executable"))
            add(File("../engine/build/app-resources/${hostOs.resourceDirectory}/$executable"))
        }
        candidates.firstOrNull { it.isFile }?.let { prepareExecutableHelper(it, hostOs) }
    }

    fun resolveHelperBinary(): File? = resolvedHelper

    override fun startEngine(configJson: String): String? =
        callErrorOrNull("start", buildJsonObject { put("config_json", configJson) })

    override fun switchEngine(configJson: String): String? =
        callErrorOrNull("switch", buildJsonObject { put("config_json", configJson) })

    override fun stopEngine(): String? = callErrorOrNull("stop", buildJsonObject {})

    override fun getStatsJson(): String? {
        val resp = call("stats", buildJsonObject {}) ?: return null
        return if (resp.ok) resp.result?.toString() else null
    }

    override fun applyNftables(rules: String): Boolean? {
        if (hostOs != TargetOs.LINUX || !isAvailable()) return null
        return call("apply_nftables", buildJsonObject { put("rules", rules) })?.ok
    }

    override fun shutdown() {
        synchronized(lock) {
            if (writer != null && reader != null) {
                runCatching { exchangeLocked("shutdown", buildJsonObject {}) }
            }
            cleanupTransportLocked()
        }
    }

    private data class RpcResponse(val ok: Boolean, val result: JsonElement?, val error: String?)

    private fun callErrorOrNull(method: String, params: JsonObject): String? {
        val resp = call(method, params)
        if (resp == null) return lastError ?: "Go engine helper is unavailable"
        return if (resp.ok) null else resp.error ?: "$method failed"
    }

    private fun call(method: String, params: JsonObject): RpcResponse? {
        synchronized(lock) {
            if (!ensureStartedLocked()) return null
            return try {
                exchangeLocked(method, params)
            } catch (t: Throwable) {
                lastError = if (helperExited()) {
                    helperClosedMessage()
                } else {
                    t.message ?: "Go engine helper connection failed"
                }
                cleanupTransportLocked()
                null
            }
        }
    }

    private fun exchangeLocked(method: String, params: JsonObject): RpcResponse {
        val w = writer ?: error("helper writer is closed")
        val r = reader ?: error("helper reader is closed")
        val id = requestId.getAndIncrement()
        val payload = buildJsonObject {
            put("id", id)
            put("method", method)
            put("params", params)
        }.toString()
        w.write(payload)
        w.newLine()
        w.flush()
        val line = r.readLine() ?: error(helperClosedMessage())
        val obj = Json.parseToJsonElement(line).jsonObject
        return RpcResponse(
            ok = obj["ok"]?.jsonPrimitive?.booleanOrNull ?: false,
            result = obj["result"],
            error = obj["error"]?.jsonPrimitive?.contentOrNull,
        )
    }

    private fun ensureStartedLocked(): Boolean {
        if (reader != null && writer != null && process?.isAlive != false) return true
        cleanupTransportLocked()
        val binary = resolveHelperBinary()
        if (binary == null) {
            lastError = "Bundled Go engine helper is missing"
            return false
        }
        val connected = when (hostOs) {
            TargetOs.LINUX -> startLinuxProcess(binary)
            TargetOs.MACOS -> connectMacWithInstall(binary)
            TargetOs.WINDOWS -> connectWindowsWithInstall(binary)
            else -> false
        }
        if (!connected) return false
        return try {
            val ping = exchangeLocked("ping", buildJsonObject {})
            if (!ping.ok) error(ping.error ?: "helper ping failed")
            lastError = null
            true
        } catch (t: Throwable) {
            lastError = if (helperExited()) {
                helperClosedMessage()
            } else {
                t.message ?: "helper ping failed"
            }
            cleanupTransportLocked()
            false
        }
    }

    private fun startLinuxProcess(binary: File): Boolean {
        val runningAsRoot = runCatching {
            val p = ProcessBuilder("id", "-u").start()
            p.inputStream.bufferedReader().use { it.readText().trim() } == "0" && p.waitFor() == 0
        }.getOrDefault(false)
        val command = if (runningAsRoot) listOf(binary.absolutePath) else linuxPrivilegeWrapper(binary.absolutePath)
        val proc = runCatching {
            ProcessBuilder(command).start()
        }.getOrNull()
        if (proc == null) {
            lastError = "Could not start the privileged Linux helper"
            return false
        }
        process = proc
        captureProcessStderr(proc)
        installStreams(proc.inputStream, proc.outputStream, proc)
        return true
    }

    private fun captureProcessStderr(proc: Process) {
        processStderr = ""
        stderrThread = Thread({
            proc.errorStream.bufferedReader(StandardCharsets.UTF_8).use { stream ->
                while (true) {
                    val line = stream.readLine() ?: break
                    val updated = if (processStderr.isEmpty()) line else "$processStderr\n$line"
                    processStderr = updated.takeLast(4_000)
                }
            }
        }, "shuriko-helper-stderr").apply {
            isDaemon = true
            start()
        }
    }

    /** A broken pipe can surface just before the process is reported as exited. */
    private fun helperExited(): Boolean =
        runCatching { process?.waitFor(500, TimeUnit.MILLISECONDS) }.getOrNull() == true

    private fun helperClosedMessage(): String {
        runCatching { process?.waitFor(200, TimeUnit.MILLISECONDS) }
        runCatching { stderrThread?.join(200) }
        val details = processStderr.trim()
        return if (details.isEmpty()) {
            "helper closed the connection"
        } else {
            "helper closed the connection: $details"
        }
    }

    private fun connectMacWithInstall(binary: File): Boolean {
        if (connectMacSocket() && installedHelperIsCurrentLocked(binary)) return true
        val uid = commandOutput("id", "-u")?.trim()?.toIntOrNull()
        val gid = commandOutput("id", "-g")?.trim()?.toIntOrNull()
        if (uid == null || gid == null) return false
        val shellCommand = "${shellQuote(binary.absolutePath)} --install --owner-uid $uid --owner-gid $gid"
        val script = "do shell script \"${appleScriptEscape(shellCommand)}\" with administrator privileges"
        val result = runCatching {
            val p = ProcessBuilder("osascript", "-e", script).start()
            p.waitFor(2, TimeUnit.MINUTES)
            p.exitValue()
        }.getOrElse {
            lastError = "macOS administrator authorization was not completed"
            return false
        }
        if (result != 0) {
            lastError = "macOS administrator authorization was not completed"
            return false
        }
        repeat(40) {
            if (connectMacSocket()) return true
            Thread.sleep(250)
        }
        lastError = "Installed macOS helper did not respond"
        return false
    }

    /** An app update must replace the service that an earlier version installed. */
    private fun installedHelperIsCurrentLocked(binary: File): Boolean {
        val ping = runCatching { exchangeLocked("ping", buildJsonObject {}).result }.getOrNull()
        if (helperMatchesBundle(ping, binary)) return true
        cleanupTransportLocked()
        return false
    }

    private fun connectMacSocket(): Boolean {
        val uid = commandOutput("id", "-u")?.trim() ?: return false
        return runCatching {
            val channel = SocketChannel.open(StandardProtocolFamily.UNIX)
            channel.connect(UnixDomainSocketAddress.of("/var/run/shuriko-helper-$uid.sock"))
            installStreams(Channels.newInputStream(channel), Channels.newOutputStream(channel), channel)
            true
        }.getOrDefault(false)
    }

    private fun connectWindowsWithInstall(binary: File): Boolean {
        val sid = windowsUserSid()
        if (sid == null) {
            lastError = "Could not determine the Windows user"
            return false
        }
        if (connectWindowsPipe(sid) && installedHelperIsCurrentLocked(binary)) return true
        val path = binary.absolutePath.psQuote()
        val script = "\$p = Start-Process -FilePath '$path' -Verb RunAs -Wait -PassThru " +
            "-ArgumentList '--install','--user-sid','$sid'; exit \$p.ExitCode"
        val result = runCatching {
            val p = ProcessBuilder(
                "powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script,
            ).start()
            p.waitFor(2, TimeUnit.MINUTES)
            p.exitValue()
        }.getOrElse {
            lastError = "Windows administrator authorization was not completed"
            return false
        }
        if (result != 0) {
            lastError = "Windows helper installation failed or was cancelled"
            return false
        }
        repeat(40) {
            if (connectWindowsPipe(sid)) return true
            Thread.sleep(250)
        }
        lastError = "Installed Windows helper service did not respond"
        return false
    }

    private fun connectWindowsPipe(sid: String): Boolean = runCatching {
        val pipe = RandomAccessFile("\\\\.\\pipe\\ShurikoVPN-$sid", "rw")
        installStreams(FileInputStream(pipe.fd), FileOutputStream(pipe.fd), pipe)
        true
    }.getOrDefault(false)

    private fun windowsUserSid(): String? {
        val output = commandOutput("whoami", "/user", "/fo", "csv", "/nh") ?: return null
        return Regex("\"(S-\\d+(?:-\\d+)+)\"").find(output)?.groupValues?.get(1)
    }

    private fun installStreams(input: java.io.InputStream, output: java.io.OutputStream, closeable: Any) {
        reader = BufferedReader(InputStreamReader(input, StandardCharsets.UTF_8))
        writer = BufferedWriter(OutputStreamWriter(output, StandardCharsets.UTF_8))
        transport = closeable
    }

    private fun cleanupTransportLocked() {
        runCatching { writer?.close() }
        runCatching { reader?.close() }
        runCatching { (transport as? AutoCloseable)?.close() }
        process?.let { proc ->
            runCatching {
                if (!proc.waitFor(2, TimeUnit.SECONDS)) proc.destroyForcibly()
            }
        }
        runCatching { stderrThread?.join(200) }
        stderrThread = null
        processStderr = ""
        process = null
        transport = null
        writer = null
        reader = null
    }

    private fun commandOutput(vararg command: String): String? = runCatching {
        val p = ProcessBuilder(*command).start()
        val out = p.inputStream.bufferedReader().use { it.readText() }
        if (p.waitFor() == 0) out else null
    }.getOrNull()

    private fun shellQuote(value: String): String = "'" + value.replace("'", "'\\''") + "'"
    private fun appleScriptEscape(value: String): String = value.replace("\\", "\\\\").replace("\"", "\\\"")
    private fun String.psQuote(): String = replace("'", "''")
}

internal fun helperMatchesBundle(ping: JsonElement?, bundled: File): Boolean {
    val running = (ping as? JsonObject)?.get("sha256")?.jsonPrimitive?.contentOrNull ?: return false
    val expected = MessageDigest.getInstance("SHA-256").digest(bundled.readBytes()).joinToString("") { "%02x".format(it) }
    return running == expected
}

/** Make a private runnable copy when pkexec or the OS cannot run the bundled resource directly. */
internal fun prepareExecutableHelper(
    source: File,
    hostOs: TargetOs,
    userHome: File = File(System.getProperty("user.home")),
): File? {
    // Root cannot traverse an AppImage's private FUSE mount, even when the helper is executable.
    val insideAppImageMount = hostOs == TargetOs.LINUX && source.absolutePath.startsWith("/tmp/.mount_")
    if (hostOs == TargetOs.WINDOWS || (source.canExecute() && !insideAppImageMount)) return source
    return runCatching {
        val digest = MessageDigest.getInstance("SHA-256").digest(source.readBytes())
        val version = digest.take(8).joinToString("") { "%02x".format(it) }
        val directory = File(userHome, ".shuriko-vpn/bin")
        Files.createDirectories(directory.toPath())
        val target = File(directory, "${source.nameWithoutExtension}-$version")
        if (target.isFile && target.canExecute()) return@runCatching target
        val temp = Files.createTempFile(directory.toPath(), ".helper-", ".tmp")
        Files.copy(source.toPath(), temp, StandardCopyOption.REPLACE_EXISTING)
        Files.setPosixFilePermissions(
            temp,
            setOf(
                PosixFilePermission.OWNER_READ,
                PosixFilePermission.OWNER_WRITE,
                PosixFilePermission.OWNER_EXECUTE,
            ),
        )
        Files.move(temp, target.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
        target.takeIf { it.canExecute() }
    }.getOrNull()
}

private val TargetOs.resourceDirectory: String
    get() = when (this) {
        TargetOs.LINUX -> "linux"
        TargetOs.MACOS -> "macos"
        TargetOs.WINDOWS -> "windows"
        else -> "unknown"
    }
