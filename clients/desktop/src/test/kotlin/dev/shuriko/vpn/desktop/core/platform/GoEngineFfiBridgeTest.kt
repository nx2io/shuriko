package dev.shuriko.vpn.desktop.core.platform

import dev.shuriko.vpn.connect.TargetOs
import org.junit.Assume.assumeTrue
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class GoEngineFfiBridgeTest {

    @Test
    fun `panama FFI loads real compiled libshuriko_engine so on Linux when present`() {
        val libFile = listOf(
            File("../engine/build/linux/libshuriko_engine.so"),
            File("clients/engine/build/linux/libshuriko_engine.so"),
        ).firstOrNull { it.isFile }
        assumeTrue("[STAGING] libshuriko_engine.so not built; skipping native FFI test", libFile != null)

        val ffi = PanamaGoEngineFfiBridge(explicitLibraryPath = requireNotNull(libFile), hostOs = TargetOs.LINUX)
        assertTrue(ffi.isLibraryLoaded(), "Expected Panama FFM bridge to load ${libFile.absolutePath}")
        val statsJson = ffi.getStatsJson()
        assertNotNull(statsJson)
        val parsed = GoEngineStatsSnapshot.parse(statsJson)
        assertNotNull(parsed)
        assertFalse(parsed.running)
        assertNull(ffi.stop())
    }

    @Test
    fun `stats snapshot parses valid json and handles missing library safely`() {
        val parsed = GoEngineStatsSnapshot.parse(
            """{"running":true,"protocol":"vless","rx_bytes":12345,"tx_bytes":6789,"switches":2}""",
        )
        assertNotNull(parsed)
        assertTrue(parsed.running)
        assertEquals("vless", parsed.protocol)
        assertEquals(12345L, parsed.rxBytes)
        assertEquals(6789L, parsed.txBytes)
        assertEquals(2L, parsed.switches)

        assertNull(GoEngineStatsSnapshot.parse(null))
        assertNull(GoEngineStatsSnapshot.parse("   "))
        assertNull(GoEngineStatsSnapshot.parse("not-json"))

        val missingLib = PanamaGoEngineFfiBridge(
            explicitLibraryPath = File("/nonexistent/path/libshuriko_engine.so"),
            hostOs = TargetOs.IOS,
        )
        assertFalse(missingLib.isLibraryLoaded())
        assertNotNull(missingLib.start("{}"))
        assertNotNull(missingLib.switchProtocol("{}"))
        assertNotNull(missingLib.stop())
        assertNull(missingLib.getStatsJson())
    }
}
