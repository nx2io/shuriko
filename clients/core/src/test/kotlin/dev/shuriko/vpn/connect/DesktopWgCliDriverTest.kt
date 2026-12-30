package dev.shuriko.vpn.connect

import dev.shuriko.vpn.testutil.FakeCommandRunner
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import org.junit.jupiter.api.io.TempDir

class DesktopWgCliDriverTest {

    @TempDir
    lateinit var tempDir: File

    private val testConfigDir: File
        get() = File(tempDir, "shuriko-vpn")

    @Test
    fun desktopWgCliDriverExecutesLinuxWindowsAndMacosCommandsAndParsesTransfer() {
        val linuxRunner = FakeCommandRunner { cmd, _ ->
            if (cmd.contains("transfer")) {
                DesktopWgCliDriver.CommandOutput(0, "peerPubKey1\t1048576\t524288\n", "")
            } else {
                DesktopWgCliDriver.CommandOutput(0, "", "")
            }
        }
        val linuxDriver = DesktopWgCliDriver(
            interfaceName = "shuriko0",
            configDir = testConfigDir,
            os = TargetOs.LINUX,
            commandRunner = linuxRunner::run,
            linuxInterfaceExists = { false },
        )
        assertTrue(linuxDriver.start("[Interface]\nPrivateKey = test\n"))
        assertEquals(1048576L to 524288L, linuxDriver.trafficTotals())
        linuxDriver.stop()
        assertTrue(linuxRunner.commands.any { it.contains("wg-quick") && it.contains("up") })
        assertTrue(linuxRunner.commands.any { it.contains("wg-quick") && it.contains("down") })

        val macRunner = FakeCommandRunner()
        val macDriver = DesktopWgCliDriver(
            interfaceName = "shuriko0",
            configDir = testConfigDir,
            os = TargetOs.MACOS,
            commandRunner = macRunner::run,
        )
        assertTrue(macDriver.start("[Interface]\nPrivateKey = test\n"))
        macDriver.stop()
        assertTrue(macRunner.commands.any { it.any { arg -> arg.endsWith("wg-quick") } && it.contains("up") })
        assertTrue(macRunner.commands.any { it.any { arg -> arg.endsWith("wg-quick") } && it.contains("down") })

        val winRunner = FakeCommandRunner()
        val winDriver = DesktopWgCliDriver(
            interfaceName = "shuriko0",
            configDir = testConfigDir,
            os = TargetOs.WINDOWS,
            commandRunner = winRunner::run,
        )
        assertTrue(winDriver.start("[Interface]\nPrivateKey = test\n"))
        assertTrue(winDriver.stop())
        assertTrue(winRunner.commands.any { it.any { arg -> arg.endsWith("wireguard.exe", ignoreCase = true) } && it.contains("/installtunnelservice") })
        assertTrue(winRunner.commands.any { it.any { arg -> arg.endsWith("wireguard.exe", ignoreCase = true) } && it.contains("/uninstalltunnelservice") })
    }

    @Test
    fun desktopWgCliDriverUsesPrivilegedStopFallbacksAndCleansOrphans() {
        var linuxUp = false
        val linuxRunner = FakeCommandRunner { cmd, _ ->
            when {
                cmd.firstOrNull() == "pkexec" && cmd.contains("up") -> {
                    linuxUp = true
                    DesktopWgCliDriver.CommandOutput(0, "", "")
                }
                cmd.firstOrNull() == "wg-quick" && cmd.contains("down") -> {
                    DesktopWgCliDriver.CommandOutput(1, "", "Operation not permitted")
                }
                cmd.firstOrNull() == "pkexec" && cmd.contains("down") -> {
                    linuxUp = false
                    DesktopWgCliDriver.CommandOutput(0, "", "")
                }
                else -> DesktopWgCliDriver.CommandOutput(1, "", "")
            }
        }
        val linuxDriver = DesktopWgCliDriver(
            interfaceName = "shuriko0",
            configDir = testConfigDir,
            os = TargetOs.LINUX,
            commandRunner = linuxRunner::run,
            linuxInterfaceExists = { linuxUp },
        )

        assertTrue(linuxDriver.start("[Interface]\nPrivateKey = test\n"))
        assertEquals(true, linuxDriver.isTunnelActive())
        assertTrue(linuxDriver.stop())
        assertEquals(false, linuxDriver.isTunnelActive())
        assertTrue(linuxRunner.commands.any { it.firstOrNull() == "pkexec" && it.contains("down") })

        // Simulate orphaned interface from prior crash
        linuxUp = true
        assertTrue(linuxDriver.cleanupOrphanedTunnel())
        assertEquals(false, linuxDriver.isTunnelActive())

        // Simulate user cancelling pkexec while interface stays up -> stop() returns false
        linuxUp = true
        val failingStopDriver = DesktopWgCliDriver(
            interfaceName = "shuriko0",
            configDir = testConfigDir,
            os = TargetOs.LINUX,
            commandRunner = { DesktopWgCliDriver.CommandOutput(126, "", "dismissed") },
            linuxInterfaceExists = { linuxUp },
        )
        assertFalse(failingStopDriver.stop())

        // macOS stop falls back to osascript when direct wg-quick down fails
        var macUp = true
        val macRunner = FakeCommandRunner { cmd, _ ->
            when {
                cmd.firstOrNull() == "osascript" -> {
                    macUp = false
                    DesktopWgCliDriver.CommandOutput(0, "", "")
                }
                cmd.contains("show") -> {
                    if (macUp) {
                        DesktopWgCliDriver.CommandOutput(0, "interface: shuriko0", "")
                    } else {
                        DesktopWgCliDriver.CommandOutput(1, "", "No such device")
                    }
                }
                else -> DesktopWgCliDriver.CommandOutput(1, "", "Operation not permitted")
            }
        }
        val macDriver = DesktopWgCliDriver(
            interfaceName = "shuriko0",
            configDir = testConfigDir,
            os = TargetOs.MACOS,
            commandRunner = macRunner::run,
        )
        assertTrue(macDriver.stop())
        assertTrue(macRunner.commands.any { it.firstOrNull() == "osascript" })

        // Windows start & stop fall back to elevated PowerShell (Start-Process -Verb RunAs) when direct wireguard.exe fails
        var winUp = false
        val winRunner = FakeCommandRunner { cmd, _ ->
            when {
                cmd.firstOrNull() == "powershell.exe" && cmd.any { it.contains("/installtunnelservice") && it.contains("-Verb RunAs") } -> {
                    winUp = true
                    DesktopWgCliDriver.CommandOutput(0, "", "")
                }
                cmd.firstOrNull() == "powershell.exe" && cmd.any { it.contains("/uninstalltunnelservice") && it.contains("-Verb RunAs") } -> {
                    winUp = false
                    DesktopWgCliDriver.CommandOutput(0, "", "")
                }
                cmd.contains("show") -> {
                    if (winUp) {
                        DesktopWgCliDriver.CommandOutput(0, "interface: shuriko0", "")
                    } else {
                        DesktopWgCliDriver.CommandOutput(1, "", "Access is denied")
                    }
                }
                else -> DesktopWgCliDriver.CommandOutput(1, "", "Access is denied")
            }
        }
        val winElevatedDriver = DesktopWgCliDriver(
            interfaceName = "shuriko0",
            configDir = testConfigDir,
            os = TargetOs.WINDOWS,
            commandRunner = winRunner::run,
        )
        assertTrue(winElevatedDriver.start("[Interface]\nPrivateKey = test\n"))
        assertTrue(winElevatedDriver.stop())
        assertTrue(winRunner.commands.any { it.firstOrNull() == "powershell.exe" && it.any { arg -> arg.contains("/installtunnelservice") } })
        assertTrue(winRunner.commands.any { it.firstOrNull() == "powershell.exe" && it.any { arg -> arg.contains("/uninstalltunnelservice") } })

        // Unprivileged Windows traffic fallback via Get-NetAdapterStatistics when wg.exe show is denied
        val winTrafficDriver = DesktopWgCliDriver(
            interfaceName = "shuriko0",
            configDir = testConfigDir,
            os = TargetOs.WINDOWS,
            commandRunner = { cmd ->
                if (cmd.firstOrNull() == "powershell.exe" && cmd.any { it.contains("Get-NetAdapterStatistics") }) {
                    DesktopWgCliDriver.CommandOutput(0, "9876543 1234567\r\n", "")
                } else {
                    DesktopWgCliDriver.CommandOutput(1, "", "Access is denied")
                }
            },
        )
        assertEquals(9876543L to 1234567L, winTrafficDriver.trafficTotals())

        // Unprivileged macOS traffic fallback via netstat -ibn when wg show is denied
        val macTrafficDriver = DesktopWgCliDriver(
            interfaceName = "utun4",
            configDir = testConfigDir,
            os = TargetOs.MACOS,
            commandRunner = { cmd ->
                if (cmd.firstOrNull() == "netstat") {
                    val sample = """
                        Name       Mtu   Network       Address            Ipkts Ierrs     Ibytes    Opkts Oerrs     Obytes  Coll
                        utun4      1420  <Link#18>                          412     0     524288      310     0     262144     0
                        utun4      1420  10.66.0.2     10.66.0.2            412     -     524288      310     -     262144     -
                    """.trimIndent()
                    DesktopWgCliDriver.CommandOutput(0, sample, "")
                } else {
                    DesktopWgCliDriver.CommandOutput(1, "", "Operation not permitted")
                }
            },
        )
        assertEquals(524288L to 262144L, macTrafficDriver.trafficTotals())
    }

    @Test
    fun desktopWgCliDriverParsesLatestHandshakeTimestamps() {
        val sample = """
            serverPubKey1234567890123456789012345678901=	1760000123
        """.trimIndent()
        assertEquals(1_760_000_123_000L, DesktopWgCliDriver.parseWgLatestHandshakeOutput(sample))
        assertNull(DesktopWgCliDriver.parseWgLatestHandshakeOutput("serverPubKey=\t0"))
    }

    @Test
    fun parsesMultiPeerTransferAndShredsConfigOnFailedStartAndChecksInstalled() {
        assertEquals(
            1500L to 700L,
            DesktopWgCliDriver.parseWgTransferOutput("peerA\t1000\t300\npeerB\t500\t400\n"),
        )
        assertNull(DesktopWgCliDriver.parseWgTransferOutput(""))
        assertEquals(10L to 20L, DesktopWgCliDriver.parseWindowsAdapterStatsOutput("10 20\n"))
        assertNull(DesktopWgCliDriver.parseWindowsAdapterStatsOutput("bad output"))

        val uniqueIf = "shuriko-test-${System.nanoTime()}"
        val failingStartDriver = DesktopWgCliDriver(
            interfaceName = uniqueIf,
            configDir = testConfigDir,
            os = TargetOs.LINUX,
            commandRunner = { DesktopWgCliDriver.CommandOutput(1, "", "failed") },
            linuxInterfaceExists = { false },
        )
        assertFalse(failingStartDriver.isWireGuardInstalled())
        assertFalse(failingStartDriver.start("[Interface]\nPrivateKey = secret\n"))
        val confFile = File(testConfigDir, "$uniqueIf.conf")
        assertFalse(confFile.exists(), "Failed start must shred ephemeral config file")

        val installedDriver = DesktopWgCliDriver(
            interfaceName = uniqueIf,
            configDir = testConfigDir,
            os = TargetOs.LINUX,
            commandRunner = { cmd ->
                if (cmd.contains("--version")) DesktopWgCliDriver.CommandOutput(0, "wireguard-tools v1.0", "")
                else DesktopWgCliDriver.CommandOutput(0, "", "")
            },
            linuxInterfaceExists = { false },
        )
        assertTrue(installedDriver.isWireGuardInstalled())
        assertTrue(installedDriver.reconfigure("[Interface]\nPrivateKey = new\n"))
        assertTrue(installedDriver.stop())
    }
}
