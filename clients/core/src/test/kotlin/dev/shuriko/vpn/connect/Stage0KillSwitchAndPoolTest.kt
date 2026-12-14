package dev.shuriko.vpn.connect

import dev.shuriko.vpn.token.SpareTokenPool
import dev.shuriko.vpn.token.UnusedBlindToken
import java.io.File
import java.nio.file.Files
import java.util.concurrent.atomic.AtomicInteger
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class Stage0KillSwitchAndPoolTest {

    @Test
    fun spareTokenPoolPrunesExpiredAndPopsEachTokenExactlyOnce() {
        val now = 1_700_000_000_000L
        val pool = SpareTokenPool()
        pool.addAll(
            listOf(
                UnusedBlindToken("p-expired", "s1", "i1", now - 1_000L),
                UnusedBlindToken("p-almost-expired", "s2", "i2", now + 30_000L), // < 60s safety margin
                UnusedBlindToken("p-soon", "s3", "i3", now + 300_000L),
                UnusedBlindToken("p-later", "s4", "i4", now + 600_000L),
            ),
            nowMs = now,
        )

        assertEquals(2, pool.size(now))
        assertTrue(pool.hasValidSpare(now))

        val first = pool.popValid(now)
        assertEquals("p-soon", first?.prepared)
        assertEquals(1, pool.size(now))

        val serialized = pool.serialize()
        val restored = SpareTokenPool.deserialize(serialized)
        assertEquals(1, restored.size(now))

        val second = restored.popValid(now)
        assertEquals("p-later", second?.prepared)
        assertNull(restored.popValid(now))
        assertFalse(restored.hasValidSpare(now))
    }

    @Test
    fun controlPlaneAddressCacheDialsPinnedIpWithoutInvokingDns() {
        val dnsCalls = AtomicInteger(0)
        val cache = ControlPlaneAddressCache(
            resolver = {
                dnsCalls.incrementAndGet()
                listOf("203.0.113.42")
            },
        )
        cache.seed("api.shuriko.cc", listOf("203.0.113.42"), nowMs = 1_000L)
        assertEquals(0, dnsCalls.get())

        val ips = cache.getCachedIps("api.shuriko.cc", allowStale = true, nowMs = 9_999_999_999L)
        assertEquals(listOf("203.0.113.42"), ips)
        assertEquals(0, dnsCalls.get(), "getCachedIps must never trigger OS DNS")

        val addr = ControlPlaneAddressCache.inetAddressWithoutDns("api.shuriko.cc", "203.0.113.42")
        assertEquals("api.shuriko.cc", addr.hostName)
        assertEquals("203.0.113.42", addr.hostAddress)
        assertEquals(0, dnsCalls.get())

        val serialized = cache.serialize()
        val restored = ControlPlaneAddressCache(resolver = { error("DNS must not run") })
        restored.loadSerialized(serialized)
        val endpoints = restored.getCachedEndpointsForUrl("https://api.shuriko.cc/v1/tokens/grant")
        assertEquals(
            listOf(KillSwitchEndpoint("203.0.113.42", 443, KillSwitchProtocol.TCP)),
            endpoints,
        )
    }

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
    fun desktopSecretCipherEncryptsAtRestAndMigratesLegacyPlaintext() {
        val tempDir = Files.createTempDirectory("shuriko-cipher-test").toFile()
        try {
            val keyFile = File(tempDir, "secret.key")
            val cipher = DesktopSecretCipher(keyFile)

            val enc1 = cipher.encrypt("super-secret-blind-token")
            val enc2 = cipher.encrypt("super-secret-blind-token")
            assertTrue(cipher.isEncrypted(enc1))
            assertNotEquals(enc1, enc2, "Fresh GCM IV should produce distinct ciphertexts")
            assertFalse(enc1.contains("super-secret-blind-token"))
            assertEquals("super-secret-blind-token", cipher.decrypt(enc1))
            assertEquals("super-secret-blind-token", cipher.decrypt(enc2))

            // Legacy plaintext passes through cleanly
            assertEquals("legacy-plain-value", cipher.decrypt("legacy-plain-value"))

            // Tampered ciphertext returns null (AEAD authentication failure)
            val tampered = enc1.dropLast(2) + if (enc1.endsWith("AA")) "BB" else "AA"
            assertNull(cipher.decrypt(tampered))

            // Reloading from disk keyfile decrypts previously written ciphertext
            val reloadedCipher = DesktopSecretCipher(keyFile)
            assertEquals("super-secret-blind-token", reloadedCipher.decrypt(enc1))
            assertNotNull(keyFile.takeIf { it.isFile && it.length() == 32L })
        } finally {
            tempDir.deleteRecursively()
        }
    }

    @Test
    fun desktopWgCliDriverParsesLatestHandshakeTimestamps() {
        val sample = """
            serverPubKey1234567890123456789012345678901=	1760000123
        """.trimIndent()
        assertEquals(1_760_000_123_000L, DesktopWgCliDriver.parseWgLatestHandshakeOutput(sample))
        assertNull(DesktopWgCliDriver.parseWgLatestHandshakeOutput("serverPubKey=	0"))
    }

    @Test
    fun detectCurrentExecutablePathResolvesJvmExecutableViaReflection() {
        val exe = OsDesktopKillSwitchDriver.detectCurrentExecutablePath()
        assertNotNull(exe)
        assertTrue(exe!!.isNotBlank())
    }
}
