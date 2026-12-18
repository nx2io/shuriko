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
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.nio.charset.StandardCharsets
import java.util.concurrent.atomic.AtomicLong

/**
 * Manages a single persistent privileged `shuriko-helper` child process on Linux
 * over newline-delimited JSON-RPC, avoiding repeated `pkexec` password prompts
 * and enabling Go engine TUN/routing/DNS configuration for VLESS, Hysteria 2, and WireGuard.
 */
class LinuxHelperClient(
    private val hostOs: TargetOs = DesktopWgCliDriver.detectHostOs(),
    private val explicitHelperPath: File? = null,
) {
    private val lock = Any()
    private val requestId = AtomicLong(1L)

    @Volatile
    private var process: Process? = null
    private var writer: BufferedWriter? = null
    private var reader: BufferedReader? = null

    init {
        Runtime.getRuntime().addShutdownHook(
            Thread {
                runCatching { shutdown() }
            },
        )
    }

    fun isAvailable(): Boolean = hostOs == TargetOs.LINUX && resolveHelperBinary() != null

    fun resolveHelperBinary(): File? {
        if (hostOs != TargetOs.LINUX) return null
        if (explicitHelperPath != null && explicitHelperPath.isFile && explicitHelperPath.canExecute()) {
            return explicitHelperPath
        }
        val envPath = System.getenv("SHURIKO_HELPER_BIN")?.takeIf { it.isNotBlank() }?.let(::File)
        if (envPath != null && envPath.isFile && envPath.canExecute()) return envPath

        val appResourcesDir = System.getProperty("compose.application.resources.dir")
            ?.takeIf { it.isNotBlank() }
            ?.let(::File)
        val candidates = buildList {
            add(File("/usr/local/libexec/shuriko-helper"))
            add(File("/usr/lib/shuriko-vpn/shuriko-helper"))
            if (appResourcesDir != null) {
                add(File(appResourcesDir, "shuriko-helper"))
                add(File(appResourcesDir.parentFile, "shuriko-helper"))
            }
            add(File("engine/build/linux/shuriko-helper"))
            add(File("clients/engine/build/linux/shuriko-helper"))
            add(File("../engine/build/linux/shuriko-helper"))
        }
        return candidates.firstOrNull { it.isFile && it.canExecute() }
    }

    fun startEngine(configJson: String): String? =
        callErrorOrNull("start", buildJsonObject { put("config_json", configJson) })

    fun switchEngine(configJson: String): String? =
        callErrorOrNull("switch", buildJsonObject { put("config_json", configJson) })

    fun stopEngine(): String? =
        callErrorOrNull("stop", buildJsonObject {})

    fun getStatsJson(): String? {
        val resp = call("stats", buildJsonObject {}) ?: return null
        if (!resp.ok) return null
        return resp.result?.toString()
    }

    fun wgUp(interfaceName: String, configText: String): String? =
        callErrorOrNull(
            "wg_up",
            buildJsonObject {
                put("interface_name", interfaceName)
                put("config_text", configText)
            },
        )

    fun wgDown(interfaceName: String): String? =
        callErrorOrNull(
            "wg_down",
            buildJsonObject {
                put("interface_name", interfaceName)
            },
        )

    fun wgShowTransfer(interfaceName: String): String? {
        val resp = call("wg_show_transfer", buildJsonObject { put("interface_name", interfaceName) })
        if (resp == null || !resp.ok) return null
        return resp.result?.jsonObject?.get("stdout")?.jsonPrimitive?.contentOrNull
    }

    fun wgShowLatestHandshakes(interfaceName: String): String? {
        val resp = call("wg_show_latest_handshakes", buildJsonObject { put("interface_name", interfaceName) })
        if (resp == null || !resp.ok) return null
        return resp.result?.jsonObject?.get("stdout")?.jsonPrimitive?.contentOrNull
    }

    fun applyNftables(rules: String): Boolean? {
        if (!isAvailable()) return null
        val resp = call("apply_nftables", buildJsonObject { put("rules", rules) }) ?: return null
        return resp.ok
    }

    fun shutdown() {
        synchronized(lock) {
            val proc = process ?: return
            runCatching {
                val id = requestId.getAndIncrement()
                val req = buildJsonObject {
                    put("id", id)
                    put("method", "shutdown")
                }.toString()
                writer?.apply {
                    write(req)
                    newLine()
                    flush()
                }
            }
            runCatching { writer?.close() }
            runCatching { reader?.close() }
            runCatching {
                if (!proc.waitFor(2, java.util.concurrent.TimeUnit.SECONDS)) {
                    proc.destroyForcibly()
                }
            }
            process = null
            writer = null
            reader = null
        }
    }

    private data class RpcResponse(
        val ok: Boolean,
        val result: JsonElement?,
        val error: String?,
    )

    private fun callErrorOrNull(method: String, params: JsonObject): String? {
        val resp = call(method, params) ?: return "privileged Linux helper failed to start"
        return if (resp.ok) null else (resp.error ?: "$method failed")
    }

    private fun call(method: String, params: JsonObject): RpcResponse? {
        synchronized(lock) {
            if (!ensureStartedLocked()) return null
            val w = writer ?: return null
            val r = reader ?: return null
            val id = requestId.getAndIncrement()
            val payload = buildJsonObject {
                put("id", id)
                put("method", method)
                put("params", params)
            }.toString()

            return try {
                w.write(payload)
                w.newLine()
                w.flush()
                val line = r.readLine()
                if (line == null) {
                    cleanupDeadProcessLocked()
                    null
                } else {
                    val obj = Json.parseToJsonElement(line).jsonObject
                    RpcResponse(
                        ok = obj["ok"]?.jsonPrimitive?.booleanOrNull ?: false,
                        result = obj["result"],
                        error = obj["error"]?.jsonPrimitive?.contentOrNull,
                    )
                }
            } catch (_: Throwable) {
                cleanupDeadProcessLocked()
                null
            }
        }
    }

    private fun ensureStartedLocked(): Boolean {
        if (process?.isAlive == true) return true
        cleanupDeadProcessLocked()
        val bin = resolveHelperBinary() ?: return false
        val isRoot = isRunningAsRoot()
        val cmd = if (isRoot) {
            listOf(bin.absolutePath)
        } else {
            listOf("pkexec", bin.absolutePath)
        }
        val proc = runCatching {
            ProcessBuilder(cmd)
                .redirectError(ProcessBuilder.Redirect.INHERIT)
                .start()
        }.getOrNull() ?: return false

        val w = BufferedWriter(OutputStreamWriter(proc.outputStream, StandardCharsets.UTF_8))
        val r = BufferedReader(InputStreamReader(proc.inputStream, StandardCharsets.UTF_8))
        process = proc
        writer = w
        reader = r

        val pingId = requestId.getAndIncrement()
        val pingPayload = buildJsonObject {
            put("id", pingId)
            put("method", "ping")
        }.toString()
        val pingOk = runCatching {
            w.write(pingPayload)
            w.newLine()
            w.flush()
            val line = r.readLine() ?: return@runCatching false
            val obj = Json.parseToJsonElement(line).jsonObject
            obj["ok"]?.jsonPrimitive?.booleanOrNull == true
        }.getOrDefault(false)

        if (!pingOk) {
            cleanupDeadProcessLocked()
            return false
        }
        return true
    }

    private fun cleanupDeadProcessLocked() {
        runCatching { writer?.close() }
        runCatching { reader?.close() }
        runCatching { process?.destroyForcibly() }
        process = null
        writer = null
        reader = null
    }

    private fun isRunningAsRoot(): Boolean = runCatching {
        val proc = ProcessBuilder("id", "-u").start()
        val out = proc.inputStream.bufferedReader().use { it.readText() }.trim()
        proc.waitFor() == 0 && out == "0"
    }.getOrDefault(false)
}
