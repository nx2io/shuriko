package dev.shuriko.vpn.desktop.core.platform

import dev.shuriko.vpn.connect.DesktopWgCliDriver
import dev.shuriko.vpn.connect.TargetOs
import dev.shuriko.vpn.desktop.testutil.FakeDesktopEngineHelper
import dev.shuriko.vpn.desktop.testutil.RecordingDesktopTunnelDriver
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DesktopTunnelDriverTest {

    private val tempDir: File =
        File(System.getProperty("java.io.tmpdir"), "shuriko-desktop-test-${System.nanoTime()}")

    @Test
    fun wgCliDesktopTunnelDriverDelegatesToCliDriver() {
        val cli = DesktopWgCliDriver(
            interfaceName = "shuriko-drv-test",
            os = TargetOs.LINUX,
            commandRunner = { cmd ->
                if (cmd.contains("transfer")) DesktopWgCliDriver.CommandOutput(0, "p\t10\t20", "")
                else DesktopWgCliDriver.CommandOutput(0, "", "")
            },
            linuxInterfaceExists = { false },
            configDir = File(tempDir, "shuriko-vpn"),
        )
        val driver = WgCliDesktopTunnelDriver(cli)
        assertEquals(TargetOs.LINUX, driver.hostOs)
        assertTrue(driver.isWireGuardInstalled())
        assertTrue(driver.start("[Interface]\nPrivateKey = k\n"))
        assertEquals(10L to 20L, driver.trafficTotals())
        assertTrue(driver.stop())
    }

    @Test
    fun goEngineTunnelDriverUsesHelperForEveryProtocolWithoutCliFallback() {
        val helper = FakeDesktopEngineHelper()
        val driver = GoEngineTunnelDriver(helper)

        assertTrue(driver.isGoEngineAvailable())
        assertTrue(driver.isWireGuardInstalled())
        assertTrue(driver.start("""{"protocol":"wireguard","tun_fd":-1}"""))
        assertEquals(true, driver.isTunnelActive())
        assertEquals(100L to 50L, driver.trafficTotals())
        assertEquals("shuriko0", driver.tunnelInterfaceName())
        assertTrue(helper.calls.any { it.startsWith("""start:{"protocol":"wireguard"""") })

        assertTrue(driver.reconfigure("""{"protocol":"hysteria2","tun_fd":-1}"""))
        assertTrue(helper.calls.any { it.startsWith("switch:") })
        assertFalse(driver.start("[Interface]\nPrivateKey = k\n"))
        assertTrue(driver.lastError()?.contains("JSON") == true)
        assertTrue(driver.stop())
        assertNull(driver.latestHandshakeEpochMillis())

        helper.available = false
        assertFalse(driver.isWireGuardInstalled())
    }

    @Test
    fun goEngineTunnelDriverUsesRealMacInterfaceFromStats() {
        val helper = FakeDesktopEngineHelper(hostOs = TargetOs.MACOS).apply {
            nextStatsJson = """{"running":true,"protocol":"vless","tun_name":"utun7","rx_bytes":1,"tx_bytes":2,"switches":0}"""
        }
        val driver = GoEngineTunnelDriver(helper)
        assertTrue(driver.start("""{"protocol":"vless"}"""))
        assertEquals("utun7", driver.tunnelInterfaceName())
    }
}
