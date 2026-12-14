package dev.shuriko.vpn.core.tunnel

import dev.shuriko.vpn.protocol.VpnProtocol
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class ConnectionStateTest {

    @Test
    fun busyReflectsTransitionalPhasesOnly() {
        assertFalse(ConnectionState(phase = ConnectionPhase.IDLE).busy)
        assertTrue(ConnectionState(phase = ConnectionPhase.PREPARING).busy)
        assertTrue(ConnectionState(phase = ConnectionPhase.PERMISSION).busy)
        assertTrue(ConnectionState(phase = ConnectionPhase.STARTING).busy)
        assertFalse(ConnectionState(phase = ConnectionPhase.ACTIVE).busy)
        assertTrue(ConnectionState(phase = ConnectionPhase.STOPPING).busy)
        assertFalse(ConnectionState(phase = ConnectionPhase.ERROR).busy)
    }

    @Test
    fun preparedTunnelAndConnectionFailureRetainMetadata() {
        val prepared = PreparedTunnel("cfg", 1234L, VpnProtocol.HYSTERIA2)
        assertEquals("cfg", prepared.config)
        assertEquals(1234L, prepared.expiresAtMs)
        assertEquals(VpnProtocol.HYSTERIA2, prepared.protocol)

        val err = ConnectionFailure(
            message = "msg",
            reason = ConnectionFailureReason.TOKEN_EXPIRED,
            shortHint = "hint",
            troubleshootingGuide = "guide",
        )
        assertEquals("msg", err.message)
        assertEquals(ConnectionFailureReason.TOKEN_EXPIRED, err.reason)
        assertEquals("hint", err.shortHint)
        assertEquals("guide", err.troubleshootingGuide)
    }

    @Test
    fun tunnelDriverDefaultMethodsDelegateReconfigureToStartAndStopsToStop() {
        val calls = mutableListOf<String>()
        val driver = object : TunnelDriver {
            override fun start(config: String): Boolean {
                calls += "start:$config"
                return true
            }

            override fun stop() {
                calls += "stop"
            }
        }
        assertTrue(driver.reconfigure("cfg-2"))
        driver.expireActive()
        driver.onUnexpectedDrop()
        assertEquals(listOf("start:cfg-2", "stop", "stop"), calls)
        assertNull(ConnectionState().activeProtocol)
    }
}
