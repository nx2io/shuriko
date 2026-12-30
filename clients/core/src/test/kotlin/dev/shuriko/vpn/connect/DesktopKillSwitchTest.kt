package dev.shuriko.vpn.connect

import dev.shuriko.vpn.protocol.VpnProtocol
import dev.shuriko.vpn.testutil.FakeCommandRunner
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DesktopKillSwitchTest {

    @Test
    fun desktopKillSwitchRulesEnforceNoDnsLeakAndScopedControlPlaneRecoveryAcrossAllDesktopOses() {
        val exitEp = KillSwitchEndpoint("198.51.100.10", 51820, KillSwitchProtocol.UDP)
        val cpEp = KillSwitchEndpoint("203.0.113.50", 443, KillSwitchProtocol.TCP)
        val agentEp = KillSwitchEndpoint("198.51.100.10", 3001, KillSwitchProtocol.TCP)

        val activePolicy = KillSwitchPolicy(
            mode = KillSwitchMode.ARMED_TUNNEL_ACTIVE,
            tunnelInterface = "shuriko0",
            exitEndpoint = exitEp,
            lanBypass = true,
            controlPlaneEndpoints = listOf(cpEp),
            agentEndpoints = listOf(agentEp),
            appUid = 1000,
            appExecutablePath = "C:\\Program Files\\ShurikoVPN\\ShurikoVPN.exe",
        )
        val recoveryPolicy = activePolicy.copy(mode = KillSwitchMode.ARMED_TOKEN_RECOVERY)
        val blackholePolicy = activePolicy.copy(mode = KillSwitchMode.ARMED_BLACKHOLE)

        // Linux nftables
        val linuxActive = DesktopKillSwitchRules.renderLinuxNftables(activePolicy)
        assertTrue(linuxActive.contains("policy drop;"))
        assertTrue(linuxActive.contains("udp dport 53 drop"))
        assertTrue(linuxActive.contains("tcp dport { 53, 853 } drop"))
        assertTrue(linuxActive.contains("oifname \"shuriko0\" accept"))
        assertTrue(linuxActive.contains("ip daddr 198.51.100.10 udp dport 51820 accept"))
        assertFalse(linuxActive.contains("203.0.113.50"), "Control plane must NOT be exempted while tunnel is active")

        val linuxRecovery = DesktopKillSwitchRules.renderLinuxNftables(recoveryPolicy)
        assertTrue(linuxRecovery.contains("udp dport 53 drop"))
        assertTrue(linuxRecovery.contains("tcp dport { 53, 853 } drop"))
        assertTrue(linuxRecovery.contains("meta skuid 1000 ip daddr 203.0.113.50 tcp dport 443 accept"))
        assertTrue(linuxRecovery.contains("meta skuid 1000 ip daddr 198.51.100.10 tcp dport 3001 accept"))

        val linuxBlackhole = DesktopKillSwitchRules.renderLinuxNftables(blackholePolicy)
        assertTrue(linuxBlackhole.contains("policy drop;"))
        assertFalse(linuxBlackhole.contains("203.0.113.50"))
        assertFalse(linuxBlackhole.contains("51820"))

        // macOS pf anchor
        val macActive = DesktopKillSwitchRules.renderMacOsPfAnchor(activePolicy)
        assertTrue(macActive.contains("block drop out quick all"))
        assertTrue(macActive.contains("block drop out quick proto udp to any port 53"))
        assertTrue(macActive.contains("block drop out quick proto tcp to any port { 53, 853 }"))
        assertFalse(macActive.contains("203.0.113.50"))

        val macRecovery = DesktopKillSwitchRules.renderMacOsPfAnchor(recoveryPolicy)
        assertTrue(macRecovery.contains("block drop out quick proto udp to any port 53"))
        assertTrue(macRecovery.contains("pass out quick inet proto tcp to 203.0.113.50 port 443 user 1000"))

        // Windows WFP / NetFirewall
        val winActive = DesktopKillSwitchRules.renderWindowsFirewallScript(activePolicy)
        assertTrue(winActive.contains("-DefaultOutboundAction Block"))
        assertTrue(winActive.contains("-Action Block -Protocol UDP -RemotePort 53"))
        assertTrue(winActive.contains("-Action Block -Protocol TCP -RemotePort 53,853"))
        assertFalse(winActive.contains("203.0.113.50"))

        val winRecovery = DesktopKillSwitchRules.renderWindowsFirewallScript(recoveryPolicy)
        assertTrue(winRecovery.contains("-Action Block -Protocol UDP -RemotePort 53"))
        assertTrue(
            winRecovery.contains(
                "-RemoteAddress 203.0.113.50 -RemotePort 443 -Program 'C:\\Program Files\\ShurikoVPN\\ShurikoVPN.exe'",
            ),
        )
    }

    @Test
    fun disarmedAndLanBypassFalseAndDynamicProtocolEndpointsRenderCorrectly() {
        val disarmed = KillSwitchPolicy(mode = KillSwitchMode.DISARMED)
        assertEquals("delete table inet shuriko_killswitch\n", DesktopKillSwitchRules.renderLinuxNftables(disarmed))
        assertEquals("", DesktopKillSwitchRules.renderMacOsPfAnchor(disarmed))
        val winDisarm = DesktopKillSwitchRules.renderWindowsFirewallScript(disarmed)
        assertTrue(winDisarm.contains("-DefaultOutboundAction Allow"))

        // LAN bypass disabled omits RFC1918 rules
        val noLan = KillSwitchPolicy(
            mode = KillSwitchMode.ARMED_TUNNEL_ACTIVE,
            lanBypass = false,
            exitEndpoint = KillSwitchEndpoint("2001:db8::1", 443, KillSwitchProtocol.TCP),
        )
        val nftNoLan = DesktopKillSwitchRules.renderLinuxNftables(noLan)
        assertFalse(nftNoLan.contains("192.168.0.0/16"))
        assertTrue(nftNoLan.contains("ip6 daddr 2001:db8::1 tcp dport 443 accept"))

        // Recovery explicitly skips port 53 / 853 even if mistakenly passed as recovery endpoint
        val sneakyRecovery = KillSwitchPolicy(
            mode = KillSwitchMode.ARMED_TOKEN_RECOVERY,
            controlPlaneEndpoints = listOf(
                KillSwitchEndpoint("203.0.113.50", 53, KillSwitchProtocol.TCP),
                KillSwitchEndpoint("203.0.113.50", 853, KillSwitchProtocol.TCP),
                KillSwitchEndpoint("203.0.113.50", 443, KillSwitchProtocol.TCP),
            ),
        )
        val nftSneaky = DesktopKillSwitchRules.renderLinuxNftables(sneakyRecovery)
        assertFalse(nftSneaky.contains("tcp dport 53 accept"))
        assertFalse(nftSneaky.contains("tcp dport 853 accept"))
        assertTrue(nftSneaky.contains("tcp dport 443 accept"))

        // Dynamic protocol port mapping
        val vlessEp = OsDesktopKillSwitchDriver.endpointForVpnProtocol("203.0.113.10:443", VpnProtocol.VLESS)
        assertEquals(KillSwitchEndpoint("203.0.113.10", 443, KillSwitchProtocol.TCP), vlessEp)
        val hy2Ep = OsDesktopKillSwitchDriver.endpointForVpnProtocol("203.0.113.10:443", VpnProtocol.HYSTERIA2)
        assertEquals(KillSwitchEndpoint("203.0.113.10", 443, KillSwitchProtocol.UDP), hy2Ep)
        val wgEp = OsDesktopKillSwitchDriver.endpointForVpnProtocol("203.0.113.10", VpnProtocol.WIREGUARD, portOverride = 51821)
        assertEquals(KillSwitchEndpoint("203.0.113.10", 51821, KillSwitchProtocol.UDP), wgEp)
        assertNull(OsDesktopKillSwitchDriver.parseEndpointString("not-an-ip:443", KillSwitchProtocol.TCP))
        assertEquals(
            KillSwitchEndpoint("2001:db8:0:0:0:0:0:2", 443, KillSwitchProtocol.TCP),
            OsDesktopKillSwitchDriver.parseEndpointString("[2001:db8::2]:443", KillSwitchProtocol.TCP),
        )
        val localhostEp = OsDesktopKillSwitchDriver.endpointForVpnProtocol("localhost:51820", VpnProtocol.WIREGUARD)
        assertEquals(KillSwitchEndpoint("127.0.0.1", 51820, KillSwitchProtocol.UDP), localhostEp)
    }

    @Test
    fun killSwitchEndpointAndPolicyValidateInputs() {
        assertFailsWith<IllegalArgumentException> {
            KillSwitchEndpoint("api.shuriko.cc", 443, KillSwitchProtocol.TCP)
        }
        assertFailsWith<IllegalArgumentException> {
            KillSwitchEndpoint("198.51.100.1", 0, KillSwitchProtocol.UDP)
        }
        assertFailsWith<IllegalArgumentException> {
            KillSwitchPolicy(mode = KillSwitchMode.ARMED_BLACKHOLE, tunnelInterface = "bad;if")
        }
    }

    @Test
    fun osDesktopKillSwitchDriverExecutesMockedCommandsAndElevationFallbacksAcrossOses() {
        // Linux: falls back to pkexec when direct nft fails; disarm succeeds if table already absent
        val linuxRunner = FakeCommandRunner { cmd, _ ->
            when {
                cmd == listOf("nft", "-f", "-") ->
                    DesktopWgCliDriver.CommandOutput(1, "", "Operation not permitted")
                cmd == listOf("pkexec", "nft", "-f", "-") ->
                    DesktopWgCliDriver.CommandOutput(0, "", "")
                else -> DesktopWgCliDriver.CommandOutput(1, "", "")
            }
        }
        val linuxDriver = OsDesktopKillSwitchDriver(os = TargetOs.LINUX, commandRunner = linuxRunner::runWithStdin)
        assertTrue(linuxDriver.apply(KillSwitchPolicy(mode = KillSwitchMode.ARMED_BLACKHOLE)))
        assertEquals(KillSwitchMode.ARMED_BLACKHOLE, linuxDriver.currentPolicy.mode)
        assertTrue(linuxRunner.commands.any { it == listOf("pkexec", "nft", "-f", "-") })

        val missingTableRunner = FakeCommandRunner { _, _ ->
            DesktopWgCliDriver.CommandOutput(1, "", "Error: No such file or directory")
        }
        val missingTableDriver = OsDesktopKillSwitchDriver(os = TargetOs.LINUX, commandRunner = missingTableRunner::runWithStdin)
        assertTrue(missingTableDriver.disarm())
        assertEquals(KillSwitchMode.DISARMED, missingTableDriver.currentPolicy.mode)

        // macOS: direct pfctl failure falls back to osascript
        val macRunner = FakeCommandRunner { cmd, _ ->
            if (cmd.firstOrNull() == "osascript") {
                DesktopWgCliDriver.CommandOutput(0, "", "")
            } else {
                DesktopWgCliDriver.CommandOutput(1, "", "Permission denied")
            }
        }
        val macDriver = OsDesktopKillSwitchDriver(os = TargetOs.MACOS, commandRunner = macRunner::runWithStdin)
        assertTrue(macDriver.apply(KillSwitchPolicy(mode = KillSwitchMode.ARMED_BLACKHOLE)))
        assertTrue(macRunner.commands.any { it.firstOrNull() == "osascript" })
        assertTrue(macDriver.disarm())

        // Windows: runs PowerShell script
        val winRunner = FakeCommandRunner()
        val winDriver = OsDesktopKillSwitchDriver(os = TargetOs.WINDOWS, commandRunner = winRunner::runWithStdin)
        assertTrue(winDriver.apply(KillSwitchPolicy(mode = KillSwitchMode.ARMED_BLACKHOLE)))
        assertTrue(winRunner.commands.single().first() == "powershell.exe")
    }

    @Test
    fun osDesktopKillSwitchDriverDetectsOrphanedRulesAcrossOses() {
        val linuxDriver = OsDesktopKillSwitchDriver(
            os = TargetOs.LINUX,
            commandRunner = { _, _ -> error("The privileged helper should answer the Linux query") },
            linuxHelperNftApplier = { rules -> rules == "list table inet shuriko_killswitch\n" },
        )
        assertTrue(linuxDriver.hasActiveRules())

        val macRunner = FakeCommandRunner { cmd, _ ->
            if (cmd == listOf("pfctl", "-a", DesktopKillSwitchRules.MACOS_ANCHOR_NAME, "-s", "rules")) {
                DesktopWgCliDriver.CommandOutput(0, "block drop out quick all\n", "")
            } else {
                DesktopWgCliDriver.CommandOutput(1, "", "No anchor")
            }
        }
        val macDriver = OsDesktopKillSwitchDriver(os = TargetOs.MACOS, commandRunner = macRunner::runWithStdin)
        assertTrue(macDriver.hasActiveRules())

        val windowsRunner = FakeCommandRunner { cmd, _ ->
            if (cmd.last().contains("Get-NetFirewallRule")) {
                DesktopWgCliDriver.CommandOutput(0, "ACTIVE\n", "")
            } else {
                DesktopWgCliDriver.CommandOutput(1, "", "Unknown command")
            }
        }
        val windowsDriver = OsDesktopKillSwitchDriver(os = TargetOs.WINDOWS, commandRunner = windowsRunner::runWithStdin)
        assertTrue(windowsDriver.hasActiveRules())
    }

    @Test
    fun failedDisarmDoesNotRecordKillSwitchAsDisarmed() {
        val runner = FakeCommandRunner { _, stdin ->
            if (stdin?.startsWith("delete table inet shuriko_killswitch") == true) {
                DesktopWgCliDriver.CommandOutput(1, "", "Firewall removal failed")
            } else {
                DesktopWgCliDriver.CommandOutput(0, "", "")
            }
        }
        val driver = OsDesktopKillSwitchDriver(os = TargetOs.LINUX, commandRunner = runner::runWithStdin)
        assertTrue(driver.apply(KillSwitchPolicy(mode = KillSwitchMode.ARMED_BLACKHOLE)))

        assertFalse(driver.disarm())
        assertEquals(KillSwitchMode.ARMED_BLACKHOLE, driver.currentPolicy.mode)
    }

    @Test
    fun detectCurrentExecutablePathResolvesJvmExecutableViaReflection() {
        val exe = OsDesktopKillSwitchDriver.detectCurrentExecutablePath()
        assertNotNull(exe)
        assertTrue(exe!!.isNotBlank())
    }
}
