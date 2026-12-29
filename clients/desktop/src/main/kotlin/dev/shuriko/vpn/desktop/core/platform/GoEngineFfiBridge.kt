package dev.shuriko.vpn.desktop.core.platform

import dev.shuriko.vpn.connect.DesktopWgCliDriver
import dev.shuriko.vpn.connect.TargetOs
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import java.io.File
import java.lang.invoke.MethodHandle
import java.nio.file.Path

/**
 * Pure-JDK Foreign Function & Memory (FFM) bridge to the Clean Pure Go shared library
 * (`libshuriko_engine.so` / `libshuriko_engine.dylib` / `shuriko_engine.dll`) built by
 * `clients/engine/Makefile` (`cmd/cshared`).
 *
 * Zero third-party FFI dependencies (no LGPL JNA), compiled cleanly on Java 17 target bytecode
 * via reflective `java.lang.foreign` lookup on JDK 21+/22+ runtimes.
 */
interface GoEngineFfi {
    fun isLibraryLoaded(): Boolean
    fun start(configJson: String): String?
    fun switchProtocol(configJson: String): String?
    fun stop(): String?
    fun getStatsJson(): String?
}

data class GoEngineStatsSnapshot(
    val running: Boolean,
    val protocol: String?,
    val tunName: String?,
    val rxBytes: Long,
    val txBytes: Long,
    val switches: Long,
) {
    companion object {
        fun parse(raw: String?): GoEngineStatsSnapshot? {
            if (raw.isNullOrBlank()) return null
            return runCatching {
                val obj = Json.parseToJsonElement(raw).jsonObject
                GoEngineStatsSnapshot(
                    running = obj["running"]?.jsonPrimitive?.booleanOrNull ?: false,
                    protocol = obj["protocol"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() },
                    tunName = obj["tun_name"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() },
                    rxBytes = obj["rx_bytes"]?.jsonPrimitive?.longOrNull ?: 0L,
                    txBytes = obj["tx_bytes"]?.jsonPrimitive?.longOrNull ?: 0L,
                    switches = obj["switches"]?.jsonPrimitive?.longOrNull ?: 0L,
                )
            }.getOrNull()
        }
    }
}

class PanamaGoEngineFfiBridge(
    private val explicitLibraryPath: File? = null,
    private val hostOs: TargetOs = DesktopWgCliDriver.detectHostOs(),
) : GoEngineFfi {

    private data class BoundSymbols(
        val arenaClass: Class<*>,
        val memorySegmentClass: Class<*>,
        val ofConfinedMethod: java.lang.reflect.Method,
        val allocateUtf8Method: java.lang.reflect.Method,
        val getUtf8Method: java.lang.reflect.Method,
        val addressMethod: java.lang.reflect.Method,
        val reinterpretMethod: java.lang.reflect.Method,
        val startHandle: MethodHandle,
        val switchHandle: MethodHandle,
        val stopHandle: MethodHandle,
        val statsHandle: MethodHandle,
        val freeHandle: MethodHandle,
    )

    private val symbols: BoundSymbols? by lazy { loadSymbols() }

    override fun isLibraryLoaded(): Boolean = symbols != null

    override fun start(configJson: String): String? = invokeWithStringArg(configJson) { s, seg ->
        s.startHandle.invoke(seg)
    }

    override fun switchProtocol(configJson: String): String? = invokeWithStringArg(configJson) { s, seg ->
        s.switchHandle.invoke(seg)
    }

    override fun stop(): String? {
        val s = symbols ?: return "native Go engine library not loaded"
        return runCatching {
            val resSeg = s.stopHandle.invoke()
            readAndFreeCString(s, resSeg)
        }.getOrElse { it.message ?: "engine stop failed" }
    }

    override fun getStatsJson(): String? {
        val s = symbols ?: return null
        return runCatching {
            val resSeg = s.statsHandle.invoke()
            readAndFreeCString(s, resSeg)
        }.getOrNull()
    }

    private fun invokeWithStringArg(
        arg: String,
        call: (BoundSymbols, Any) -> Any?,
    ): String? {
        val s = symbols ?: return "native Go engine library not loaded"
        return runCatching {
            val arena = s.ofConfinedMethod.invoke(null) as AutoCloseable
            arena.use {
                val cArg = s.allocateUtf8Method.invoke(arena, arg)
                val resSeg = call(s, cArg)
                readAndFreeCString(s, resSeg)
            }
        }.getOrElse { it.message ?: "engine FFI error" }
    }

    private fun readAndFreeCString(s: BoundSymbols, rawSeg: Any?): String? {
        if (rawSeg == null) return null
        val addr = s.addressMethod.invoke(rawSeg) as Long
        if (addr == 0L) return null
        return try {
            val bounded = s.reinterpretMethod.invoke(rawSeg, 65536L)
            s.getUtf8Method.invoke(bounded, 0L) as? String
        } finally {
            runCatching { s.freeHandle.invoke(rawSeg) }
        }
    }

    private fun resolveLibraryFile(): File? {
        if (explicitLibraryPath != null && explicitLibraryPath.isFile) return explicitLibraryPath
        val envPath = System.getenv("SHURIKO_ENGINE_LIB")?.takeIf { it.isNotBlank() }?.let(::File)
        if (envPath != null && envPath.isFile) return envPath

        val (subDir, fileName) = when (hostOs) {
            TargetOs.LINUX -> "linux" to "libshuriko_engine.so"
            TargetOs.MACOS -> "macos" to "libshuriko_engine.dylib"
            TargetOs.WINDOWS -> "windows" to "shuriko_engine.dll"
            else -> return null
        }
        val candidates = listOf(
            File("engine/build/$subDir/$fileName"),
            File("clients/engine/build/$subDir/$fileName"),
            File("../engine/build/$subDir/$fileName"),
            File(System.getProperty("user.dir"), fileName),
        )
        return candidates.firstOrNull { it.isFile }
    }

    private fun loadSymbols(): BoundSymbols? = runCatching {
        val libFile = resolveLibraryFile() ?: return@runCatching null
        val linkerClass = Class.forName("java.lang.foreign.Linker")
        val symbolLookupClass = Class.forName("java.lang.foreign.SymbolLookup")
        val arenaClass = Class.forName("java.lang.foreign.Arena")
        val memorySegmentClass = Class.forName("java.lang.foreign.MemorySegment")
        val valueLayoutClass = Class.forName("java.lang.foreign.ValueLayout")
        val memoryLayoutClass = Class.forName("java.lang.foreign.MemoryLayout")
        val functionDescriptorClass = Class.forName("java.lang.foreign.FunctionDescriptor")

        val nativeLinker = linkerClass.getMethod("nativeLinker").invoke(null)
        val globalArena = arenaClass.getMethod("global").invoke(null)
        val lookup = symbolLookupClass
            .getMethod("libraryLookup", Path::class.java, arenaClass)
            .invoke(null, libFile.toPath().toAbsolutePath(), globalArena)

        val linkerOptionClass = Class.forName("java.lang.foreign.Linker\$Option")
        val linkerOptionArray = java.lang.reflect.Array.newInstance(linkerOptionClass, 0)
        val addressLayout = valueLayoutClass.getField("ADDRESS").get(null)
        val layoutArrayClass = java.lang.reflect.Array.newInstance(memoryLayoutClass, 0).javaClass
        val fdOfMethod = functionDescriptorClass.getMethod("of", memoryLayoutClass, layoutArrayClass)
        val fdOfVoidMethod = functionDescriptorClass.getMethod("ofVoid", layoutArrayClass)
        val downcallMethod = linkerClass.getMethod(
            "downcallHandle",
            memorySegmentClass,
            functionDescriptorClass,
            linkerOptionArray.javaClass,
        )
        val findMethod = symbolLookupClass.getMethod("find", String::class.java)

        fun layouts(vararg items: Any): Any {
            val arr = java.lang.reflect.Array.newInstance(memoryLayoutClass, items.size)
            items.forEachIndexed { idx, item -> java.lang.reflect.Array.set(arr, idx, item) }
            return arr
        }

        fun bind(name: String, descriptor: Any): MethodHandle {
            val opt = findMethod.invoke(lookup, name) as java.util.Optional<*>
            val sym = opt.orElseThrow { IllegalStateException("Missing symbol $name") }
            return downcallMethod.invoke(nativeLinker, sym, descriptor, linkerOptionArray) as MethodHandle
        }

        val ptrToPtr = fdOfMethod.invoke(null, addressLayout, layouts(addressLayout))
        val voidToPtr = fdOfMethod.invoke(null, addressLayout, layouts())
        val ptrToVoid = fdOfVoidMethod.invoke(null, layouts(addressLayout))

        val allocateUtf8Method = runCatching {
            arenaClass.getMethod("allocateFrom", String::class.java)
        }.getOrElse {
            arenaClass.getMethod("allocateUtf8String", String::class.java)
        }
        val getUtf8Method = runCatching {
            memorySegmentClass.getMethod("getString", Long::class.javaPrimitiveType)
        }.getOrElse {
            memorySegmentClass.getMethod("getUtf8String", Long::class.javaPrimitiveType)
        }

        BoundSymbols(
            arenaClass = arenaClass,
            memorySegmentClass = memorySegmentClass,
            ofConfinedMethod = arenaClass.getMethod("ofConfined"),
            allocateUtf8Method = allocateUtf8Method,
            getUtf8Method = getUtf8Method,
            addressMethod = memorySegmentClass.getMethod("address"),
            reinterpretMethod = memorySegmentClass.getMethod("reinterpret", Long::class.javaPrimitiveType),
            startHandle = bind("ShurikoEngineStart", ptrToPtr),
            switchHandle = bind("ShurikoEngineSwitch", ptrToPtr),
            stopHandle = bind("ShurikoEngineStop", voidToPtr),
            statsHandle = bind("ShurikoEngineGetStatsJSON", voidToPtr),
            freeHandle = bind("ShurikoEngineFreeString", ptrToVoid),
        )
    }.getOrNull()
}
