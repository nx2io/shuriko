package dev.shuriko.vpn.core.tunnel

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import java.lang.reflect.Proxy

/**
 * Runtime bridge to the Clean Pure Go `clients/engine` gomobile AAR (`dev.shuriko.vpn.engine.Mobile`).
 *
 * Uses dynamic class lookup + Proxy so Android builds cleanly both before and after running
 * `make android-aar` in `clients/engine`, while keeping ProGuard/R8 rules minimal and safe.
 * Sensitive config fields (keys, UUIDs, auth tokens) are never logged.
 */
object ShurikoEngineBridge {
    private val MOBILE_CLASS_CANDIDATES = listOf(
        "dev.shuriko.vpn.engine.mobile.Mobile",
        "dev.shuriko.vpn.engine.Mobile",
    )
    private val PROTECTOR_INTERFACE_CANDIDATES = listOf(
        "dev.shuriko.vpn.engine.mobile.SocketProtector",
        "dev.shuriko.vpn.engine.SocketProtector",
    )

    data class EngineStats(
        val running: Boolean,
        val protocol: String?,
        val rxBytes: Long,
        val txBytes: Long,
        val switches: Long,
    )

    interface Backend {
        fun isAvailable(): Boolean
        fun start(configJson: String, protectFd: (Int) -> Boolean): Boolean
        fun switchProtocol(configJson: String): Boolean
        fun stop(): Boolean
        fun stats(): EngineStats?
    }

    @Volatile
    var backend: Backend = ReflectionGomobileBackend

    fun isAvailable(): Boolean = backend.isAvailable()

    fun start(configJson: String, protectFd: (Int) -> Boolean): Boolean =
        backend.start(configJson, protectFd)

    fun switchProtocol(configJson: String): Boolean =
        backend.switchProtocol(configJson)

    fun stop(): Boolean = backend.stop()

    fun stats(): EngineStats? = backend.stats()

    internal fun parseStatsJson(raw: String?): EngineStats? {
        if (raw.isNullOrBlank()) return null
        return runCatching {
            val obj = Json.parseToJsonElement(raw).jsonObject
            EngineStats(
                running = obj["running"]?.jsonPrimitive?.booleanOrNull ?: false,
                protocol = obj["protocol"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() },
                rxBytes = obj["rx_bytes"]?.jsonPrimitive?.longOrNull ?: 0L,
                txBytes = obj["tx_bytes"]?.jsonPrimitive?.longOrNull ?: 0L,
                switches = obj["switches"]?.jsonPrimitive?.longOrNull ?: 0L,
            )
        }.getOrNull()
    }

    private object ReflectionGomobileBackend : Backend {
        private val mobileClass: Class<*>? by lazy {
            MOBILE_CLASS_CANDIDATES.firstNotNullOfOrNull { name ->
                runCatching { Class.forName(name) }.getOrNull()
            }
        }
        private val protectorClass: Class<*>? by lazy {
            PROTECTOR_INTERFACE_CANDIDATES.firstNotNullOfOrNull { name ->
                runCatching { Class.forName(name) }.getOrNull()
            }
        }

        override fun isAvailable(): Boolean = mobileClass != null && protectorClass != null

        override fun start(configJson: String, protectFd: (Int) -> Boolean): Boolean {
            val mCls = mobileClass ?: return false
            val pCls = protectorClass ?: return false
            return runCatching {
                val proxy = Proxy.newProxyInstance(pCls.classLoader, arrayOf(pCls)) { _, method, args ->
                    if (method.name == "protect" && args != null && args.isNotEmpty()) {
                        val fd = (args[0] as? Number)?.toInt() ?: -1
                        fd >= 0 && protectFd(fd)
                    } else {
                        false
                    }
                }
                val startMethod = mCls.getMethod("start", String::class.java, pCls)
                startMethod.invoke(null, configJson, proxy)
                true
            }.getOrDefault(false)
        }

        override fun switchProtocol(configJson: String): Boolean {
            val mCls = mobileClass ?: return false
            return runCatching {
                val switchMethod = mCls.getMethod("switch_", String::class.java)
                switchMethod.invoke(null, configJson)
                true
            }.getOrElse {
                runCatching {
                    val altMethod = mCls.getMethod("switch", String::class.java)
                    altMethod.invoke(null, configJson)
                    true
                }.getOrDefault(false)
            }
        }

        override fun stop(): Boolean {
            val mCls = mobileClass ?: return false
            return runCatching {
                mCls.getMethod("stop").invoke(null)
                true
            }.getOrDefault(false)
        }

        override fun stats(): EngineStats? {
            val mCls = mobileClass ?: return null
            val raw = runCatching {
                mCls.getMethod("getStatsJSON").invoke(null) as? String
            }.getOrNull()
            return parseStatsJson(raw)
        }
    }
}
