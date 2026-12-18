package dev.shuriko.vpn.connect

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class WireGuardConfigBuilderTest {

    @Test
    fun multiplatformWireGuardConfigOmitsAndroidAppFiltersOnDesktopAndIos() {
        val androidConf = buildMultiplatformWireGuardConfig(
            privateKey = "priv",
            address = "10.66.0.2/32",
            dns = "1.1.1.1",
            peerPublicKey = "pub",
            endpoint = "198.51.100.1:51820",
            targetOs = TargetOs.ANDROID,
            excludedApplications = setOf("com.example.browser"),
        )
        assertTrue(androidConf.contains("ExcludedApplications = com.example.browser"))

        for (os in listOf(TargetOs.WINDOWS, TargetOs.LINUX, TargetOs.MACOS, TargetOs.IOS)) {
            val conf = buildMultiplatformWireGuardConfig(
                privateKey = "priv",
                address = "10.66.0.2/32",
                dns = "1.1.1.1",
                peerPublicKey = "pub",
                endpoint = "198.51.100.1:51820",
                targetOs = os,
                excludedApplications = setOf("com.example.browser"),
            )
            assertFalse(conf.contains("ExcludedApplications"))
            assertFalse(conf.contains("IncludedApplications"))
            assertTrue(conf.contains("[Interface]"))
            assertTrue(conf.contains("[Peer]"))
        }
    }

    @Test
    fun resolveAllowedIpsPreventsWgQuickRoutingLoopOnLinuxAndMacOs() {
        for (os in listOf(TargetOs.LINUX, TargetOs.MACOS)) {
            val allowed = resolveAllowedIps(
                targetOs = os,
                lanBypassEnabled = true,
                dns = "10.8.0.1",
            )
            assertEquals(
                listOf("0.0.0.0/0", "::/0"),
                allowed,
                "$os must emit 0.0.0.0/0 so wg-quick enables FwMark / endpoint host route",
            )
        }
    }

    @Test
    fun resolveAllowedIpsPreservesPrivateTunnelDnsUnderLanBypassOnProtectedPlatforms() {
        for (os in listOf(TargetOs.ANDROID, TargetOs.WINDOWS, TargetOs.IOS)) {
            val withNodeDns = resolveAllowedIps(
                targetOs = os,
                lanBypassEnabled = true,
                dns = "10.8.0.1",
            )
            assertTrue(withNodeDns.containsAll(SHARED_LAN_BYPASS_ALLOWED_IPS))
            assertTrue(
                withNodeDns.contains("10.8.0.1/32"),
                "$os must route private node Unbound DNS 10.8.0.1/32 into tunnel",
            )

            // Also handles 172.16.0.0/12, 192.168.0.0/16, and 169.254.0.0/16 private/link-local DNS
            val withOtherPrivate = resolveAllowedIps(
                targetOs = os,
                lanBypassEnabled = true,
                dns = "172.16.0.5, 192.168.10.1, 169.254.1.1, 1.1.1.1",
            )
            assertTrue(withOtherPrivate.contains("172.16.0.5/32"))
            assertTrue(withOtherPrivate.contains("192.168.10.1/32"))
            assertTrue(withOtherPrivate.contains("169.254.1.1/32"))
            assertFalse(withOtherPrivate.contains("1.1.1.1/32"))

            val withPublicDns = resolveAllowedIps(
                targetOs = os,
                lanBypassEnabled = true,
                dns = "1.1.1.1, 1.0.0.1",
            )
            assertEquals(SHARED_LAN_BYPASS_ALLOWED_IPS, withPublicDns)

            val withoutLanBypass = resolveAllowedIps(
                targetOs = os,
                lanBypassEnabled = false,
                dns = "10.8.0.1",
            )
            assertEquals(DEFAULT_ALLOWED_IPS, withoutLanBypass)
        }
    }

    @Test
    fun clampsPersistentKeepaliveAndGivesIncludedApplicationsPrecedence() {
        val conf = buildMultiplatformWireGuardConfig(
            privateKey = "priv",
            address = "10.8.0.2/32",
            dns = "10.8.0.1",
            peerPublicKey = "pub",
            endpoint = "198.51.100.1:51820",
            persistentKeepalive = 99_999,
            targetOs = TargetOs.ANDROID,
            includedApplications = setOf("  com.only.this  ", " "),
            excludedApplications = setOf("com.ignored"),
        )
        assertTrue(conf.contains("IncludedApplications = com.only.this"))
        assertFalse(conf.contains("ExcludedApplications"))
        assertTrue(conf.contains("PersistentKeepalive = 65535"))
    }

    @Test
    fun emitsMtuWhenExplicitlyConfigured() {
        val conf = buildMultiplatformWireGuardConfig(
            privateKey = "priv",
            address = "10.8.0.2/32",
            dns = "1.1.1.1, 1.0.0.1",
            peerPublicKey = "pub",
            endpoint = "198.51.100.1:51820",
            allowedIps = listOf("0.0.0.0/0"),
            targetOs = TargetOs.LINUX,
            mtu = 1280,
        )
        assertTrue(conf.contains("MTU = 1280"))
        assertTrue(conf.contains("AllowedIPs = 0.0.0.0/0"))
    }
}
