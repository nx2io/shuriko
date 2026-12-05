package dev.shuriko.vpn.connect

import java.util.Base64
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNull
import kotlin.test.assertTrue

class WireGuardConfigTest {
    @Test
    fun roundTripsGeneratedConfigAcrossAllFiveTargetPlatforms() {
        val clientKeys = WgKeyPair.generate()
        val serverKeys = WgKeyPair.generate()

        for (os in TargetOs.entries) {
            val rawConfig = buildMultiplatformWireGuardConfig(
                privateKey = clientKeys.privateKeyBase64,
                address = "10.66.0.42/32",
                dns = "1.1.1.1, 1.0.0.1",
                peerPublicKey = serverKeys.publicKeyBase64,
                endpoint = "198.51.100.10:51820",
                allowedIps = listOf("0.0.0.0/0", "::/0"),
                persistentKeepalive = 25,
                targetOs = os,
                excludedApplications = setOf("com.android.vending", "dev.shuriko.local"),
            )

            val parsed = parseWireGuardConfig(rawConfig)
            assertEquals(clientKeys.privateKeyBase64, parsed.interfaceSection.privateKey)
            assertEquals(listOf("10.66.0.42/32"), parsed.interfaceSection.addresses)
            assertEquals(listOf("1.1.1.1", "1.0.0.1"), parsed.interfaceSection.dnsServers)
            assertNull(parsed.interfaceSection.mtu)

            if (os == TargetOs.ANDROID) {
                assertEquals(setOf("com.android.vending", "dev.shuriko.local"), parsed.interfaceSection.excludedApplications)
                assertTrue(parsed.interfaceSection.includedApplications.isEmpty())
            } else {
                assertTrue(parsed.interfaceSection.excludedApplications.isEmpty())
                assertTrue(parsed.interfaceSection.includedApplications.isEmpty())
            }

            assertEquals(1, parsed.peers.size)
            assertEquals(serverKeys.publicKeyBase64, parsed.primaryPeer.publicKey)
            assertEquals("198.51.100.10:51820", parsed.primaryPeer.endpoint)
            assertEquals(listOf("0.0.0.0/0", "::/0"), parsed.primaryPeer.allowedIps)
            assertEquals(25, parsed.primaryPeer.persistentKeepalive)
        }
    }

    @Test
    fun roundTripsLanBypassAllowedIpsAndIncludedApplicationsPrecedence() {
        val configText = buildMultiplatformWireGuardConfig(
            privateKey = "clientPrivateKeyB64=",
            address = "10.8.0.2/32, fd00::2/128",
            dns = "9.9.9.9",
            peerPublicKey = "serverPublicKeyB64=",
            endpoint = "203.0.113.5:51820",
            allowedIps = SHARED_LAN_BYPASS_ALLOWED_IPS,
            persistentKeepalive = 15,
            targetOs = TargetOs.ANDROID,
            includedApplications = setOf("org.mozilla.firefox"),
            excludedApplications = setOf("com.ignored.when.included.present"),
        )

        val parsed = parseWireGuardConfig(configText)
        assertEquals(listOf("10.8.0.2/32", "fd00::2/128"), parsed.interfaceSection.addresses)
        assertEquals(listOf("9.9.9.9"), parsed.interfaceSection.dnsServers)
        assertEquals(setOf("org.mozilla.firefox"), parsed.interfaceSection.includedApplications)
        assertTrue(parsed.interfaceSection.excludedApplications.isEmpty())
        assertEquals(SHARED_LAN_BYPASS_ALLOWED_IPS, parsed.primaryPeer.allowedIps)
        assertEquals(15, parsed.primaryPeer.persistentKeepalive)
    }

    @Test
    fun parsesCommentsMtuPresharedKeyAndMultiplePeers() {
        val raw = """
            # Shuriko VPN Desktop Tunnel Profile
            [Interface]
            PrivateKey = cHJpdmF0ZUtleTest== # inline comment
            Address = 10.66.0.9/32
            DNS = 1.1.1.2, 1.0.0.2
            MTU = 1280

            [Peer]
            # Primary Exit Node
            PublicKey = cHVibGljS2V5Test1==
            PresharedKey = cHJlc2hhcmVkS2V5Test==
            Endpoint = 198.51.100.1:51820
            AllowedIPs = 0.0.0.0/0
            PersistentKeepalive = 25

            [Peer]
            PublicKey = cHVibGljS2V5Test2==
            Endpoint = 198.51.100.2:51820
            AllowedIPs = ::/0
        """.trimIndent()

        val parsed = parseWireGuardConfig(raw)
        assertEquals("cHJpdmF0ZUtleTest==", parsed.interfaceSection.privateKey)
        assertEquals(1280, parsed.interfaceSection.mtu)
        assertEquals(2, parsed.peers.size)
        assertEquals("cHJlc2hhcmVkS2V5Test==", parsed.peers[0].presharedKey)
        assertEquals(listOf("0.0.0.0/0"), parsed.peers[0].allowedIps)
        assertEquals(listOf("::/0"), parsed.peers[1].allowedIps)
        assertNull(parsed.peers[1].persistentKeepalive)
    }

    @Test
    fun rejectsMalformedOrIncompleteWireGuardConfigs() {
        // Missing [Interface]
        assertFailsWith<IllegalArgumentException> {
            parseWireGuardConfig(
                """
                [Peer]
                PublicKey = pub
                Endpoint = 1.2.3.4:51820
                AllowedIPs = 0.0.0.0/0
                """.trimIndent(),
            )
        }

        // Missing [Peer]
        assertFailsWith<IllegalArgumentException> {
            parseWireGuardConfig(
                """
                [Interface]
                PrivateKey = priv
                Address = 10.0.0.2/32
                """.trimIndent(),
            )
        }

        // Missing PrivateKey in [Interface]
        assertFailsWith<IllegalArgumentException> {
            parseWireGuardConfig(
                """
                [Interface]
                Address = 10.0.0.2/32
                [Peer]
                PublicKey = pub
                Endpoint = 1.2.3.4:51820
                AllowedIPs = 0.0.0.0/0
                """.trimIndent(),
            )
        }

        // Out-of-range MTU
        assertFailsWith<IllegalArgumentException> {
            parseWireGuardConfig(
                """
                [Interface]
                PrivateKey = priv
                Address = 10.0.0.2/32
                MTU = 200
                [Peer]
                PublicKey = pub
                Endpoint = 1.2.3.4:51820
                AllowedIPs = 0.0.0.0/0
                """.trimIndent(),
            )
        }

        // Unknown section
        assertFailsWith<IllegalArgumentException> {
            parseWireGuardConfig("[UnknownSection]\nFoo = Bar")
        }
    }

    @Test
    fun wgKeyPairEnforcesRfc7748ClampingAnd32ByteLength() {
        val generated = WgKeyPair.generate()
        val privBytes = Base64.getDecoder().decode(generated.privateKeyBase64)
        val pubBytes = Base64.getDecoder().decode(generated.publicKeyBase64)
        assertEquals(32, privBytes.size)
        assertEquals(32, pubBytes.size)

        // Verify RFC 7748 clamping bits on private key
        assertEquals(0, privBytes[0].toInt() and 0x07)
        assertEquals(0, privBytes[31].toInt() and 0x80)
        assertEquals(0x40, privBytes[31].toInt() and 0x40)

        // Rejects non-32-byte key
        assertFailsWith<IllegalArgumentException> {
            WgKeyPair.fromPrivateKeyBase64(Base64.getEncoder().encodeToString(ByteArray(16)))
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
}
