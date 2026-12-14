package dev.shuriko.vpn.core.tunnel

import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class ShurikoEngineBridgeTest {

    private val defaultBackend = ShurikoEngineBridge.backend

    @AfterTest
    fun tearDown() {
        ShurikoEngineBridge.backend = defaultBackend
    }

    @Test
    fun parsesGoEngineStatsJsonCleanlyAndRejectsBlankOrInvalidJson() {
        val stats = ShurikoEngineBridge.parseStatsJson(
            """{"running":true,"protocol":"vless","rx_bytes":12345,"tx_bytes":6789,"switches":3}""",
        )
        assertNotNull(stats)
        assertTrue(stats.running)
        assertEquals("vless", stats.protocol)
        assertEquals(12345L, stats.rxBytes)
        assertEquals(6789L, stats.txBytes)
        assertEquals(3L, stats.switches)

        val blankProto = ShurikoEngineBridge.parseStatsJson("""{"running":false,"protocol":""}""")
        assertNotNull(blankProto)
        assertFalse(blankProto.running)
        assertNull(blankProto.protocol)
        assertEquals(0L, blankProto.rxBytes)

        assertNull(ShurikoEngineBridge.parseStatsJson(null))
        assertNull(ShurikoEngineBridge.parseStatsJson("   "))
        assertNull(ShurikoEngineBridge.parseStatsJson("{bad-json"))
    }

    @Test
    fun delegatesToActiveBackendAndDegradesWhenAarIsAbsent() {
        // Default reflection backend returns false/null gracefully when gomobile AAR is not loaded
        assertFalse(ShurikoEngineBridge.isAvailable())
        assertFalse(ShurikoEngineBridge.start("{}") { true })
        assertFalse(ShurikoEngineBridge.switchProtocol("{}"))
        assertFalse(ShurikoEngineBridge.stop())
        assertNull(ShurikoEngineBridge.stats())

        val calls = mutableListOf<String>()
        ShurikoEngineBridge.backend = object : ShurikoEngineBridge.Backend {
            override fun isAvailable(): Boolean = true
            override fun start(configJson: String, protectFd: (Int) -> Boolean): Boolean {
                calls += "start:${protectFd(42)}"
                return true
            }
            override fun switchProtocol(configJson: String): Boolean {
                calls += "switch"
                return true
            }
            override fun stop(): Boolean {
                calls += "stop"
                return true
            }
            override fun stats(): ShurikoEngineBridge.EngineStats =
                ShurikoEngineBridge.EngineStats(true, "hysteria2", 10L, 20L, 1L)
        }

        assertTrue(ShurikoEngineBridge.isAvailable())
        assertTrue(ShurikoEngineBridge.start("""{"protocol":"vless"}""") { fd -> fd == 42 })
        assertTrue(ShurikoEngineBridge.switchProtocol("""{"protocol":"hysteria2"}"""))
        assertEquals("hysteria2", ShurikoEngineBridge.stats()?.protocol)
        assertTrue(ShurikoEngineBridge.stop())
        assertEquals(listOf("start:true", "switch", "stop"), calls)
    }
}
