package dev.shuriko.vpn.desktop.core.platform

import dev.shuriko.vpn.connect.DesktopWgCliDriver
import dev.shuriko.vpn.connect.TargetOs
import dev.shuriko.vpn.desktop.testutil.FakeGoEngineFfi
import dev.shuriko.vpn.desktop.testutil.RecordingDesktopTunnelDriver
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DesktopTunnelDriverTest {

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
        )
        val driver = WgCliDesktopTunnelDriver(cli)
        assertEquals(TargetOs.LINUX, driver.hostOs)
        assertTrue(driver.isWireGuardInstalled())
        assertTrue(driver.start("[Interface]\nPrivateKey = k\n"))
        assertEquals(10L to 20L, driver.trafficTotals())
        assertTrue(driver.stop())
    }

    @Test
    fun goEngineTunnelDriverRoutesJsonToGoFfiAndIniToWgFallback() {
        val ffi = FakeGoEngineFfi(loaded = true)
        val wgFallback = RecordingDesktopTunnelDriver(hostOs = TargetOs.LINUX)
        val driver = GoEngineTunnelDriver(ffi = ffi, wgFallback = wgFallback)

        assertTrue(driver.isGoEngineAvailable())
        assertTrue(driver.isWireGuardInstalled())

        // JSON config goes to GoEngine FFI
        assertTrue(driver.start("""{"protocol":"vless","tun_fd":-1}"""))
        assertEquals(true, driver.isTunnelActive())
        assertEquals(100L to 50L, driver.trafficTotals())
        assertEquals("shuriko0", driver.tunnelInterfaceName())
        assertTrue(ffi.calls.any { it.startsWith("start:") })

        // Reconfigure JSON while usingGoEngine calls switchProtocol
        assertTrue(driver.reconfigure("""{"protocol":"hysteria2","tun_fd":-1}"""))
        assertTrue(ffi.calls.any { it.startsWith("switch:") })

        // Switching to INI config stops GoEngine and starts wgFallback
        assertTrue(driver.start("[Interface]\nPrivateKey = k\n"))
        assertTrue(ffi.calls.contains("stop"))
        assertTrue(wgFallback.active)
        assertEquals(2048L to 1024L, driver.trafficTotals())

        // Unloaded GoEngine returns false for JSON configs, still allows WG fallback
        ffi.loaded = false
        assertFalse(driver.start("""{"protocol":"vless"}"""))
        assertFalse(driver.reconfigure("""{"protocol":"vless"}"""))
        assertTrue(driver.stop())
        assertNull(driver.latestHandshakeEpochMillis())
    }
}
