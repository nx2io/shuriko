package dev.shuriko.vpn.core.tunnel

import com.wireguard.android.backend.Tunnel
import com.wireguard.config.Config
import com.wireguard.crypto.KeyPair
import dev.shuriko.vpn.connect.TargetOs
import dev.shuriko.vpn.connect.resolveAllowedIps
import dev.shuriko.vpn.feature.settings.model.DnsServerOption
import dev.shuriko.vpn.feature.settings.model.LocalNetworkOption
import dev.shuriko.vpn.feature.settings.model.VpnProtocolOption
import dev.shuriko.vpn.testutil.AndroidTestFixtures.sampleWgConfig
import dev.shuriko.vpn.testutil.RecordingAndroidWireGuardEngine
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class WgTunnelConfigTest {

    @Test
    fun wireGuardConfigSupportsSplitTunnelingAndDnsOverrides() {
        val includedConfig = wireGuardConfig(
            privateKey = "priv-key",
            address = "10.66.0.2/32",
            dns = DnsServerOption.CLOUDFLARE_SHIELD.dnsValue,
            peerPublicKey = "peer-pub",
            endpoint = "1.2.3.4:51820",
            allowedIps = LAN_BYPASS_ALLOWED_IPS,
            includedApplications = setOf("org.mozilla.firefox", "com.brave.browser"),
        )
        assertTrue(includedConfig.contains("DNS = 1.1.1.2, 1.0.0.2, 2606:4700:4700::1112, 2606:4700:4700::1002"))
        assertTrue(includedConfig.contains("IncludedApplications = org.mozilla.firefox, com.brave.browser"))
        assertFalse(includedConfig.contains("ExcludedApplications"))
        assertFalse(includedConfig.contains("192.168.0.0/16"))

        val familyConfig = wireGuardConfig(
            privateKey = "priv-key",
            address = "10.66.0.2/32",
            dns = DnsServerOption.CLOUDFLARE_FAMILY.dnsValue,
            peerPublicKey = "peer-pub",
            endpoint = "1.2.3.4:51820",
            excludedApplications = setOf("com.spotify.music"),
        )
        assertTrue(familyConfig.contains("DNS = 1.1.1.3, 1.0.0.3, 2606:4700:4700::1113, 2606:4700:4700::1003"))
        assertTrue(familyConfig.contains("ExcludedApplications = com.spotify.music"))
        assertFalse(familyConfig.contains("IncludedApplications"))
        assertEquals(VpnProtocolOption.AUTOMATIC, VpnProtocolOption.fromKey("stealth"))
        assertEquals(DnsServerOption.NODE_UNBOUND, DnsServerOption.fromKey(null))
        assertEquals("", DnsServerOption.NODE_UNBOUND.dnsValue)
    }

    @Test
    fun wireGuardUapiParserExtractsStatsWithoutRetainingPeerEndpoints() {
        val uapi = """
            private_key=deadbeef
            public_key=abcd
            endpoint=203.0.113.9:51820
            rx_bytes=1048576
            tx_bytes=524288
            last_handshake_time_sec=1760000500
        """.trimIndent()
        val parsed = WireGuardUapiParser.parseStats(uapi)
        assertEquals(1_048_576L, parsed?.rxBytes)
        assertEquals(524_288L, parsed?.txBytes)
        assertEquals(1_760_000_500_000L, parsed?.latestHandshakeEpochMs)

        assertNull(WireGuardUapiParser.parseStats(null))
        assertNull(WireGuardUapiParser.parseStats("   "))
        assertNull(WireGuardUapiParser.parseStats("public_key=abcd"))
    }

    @Test
    fun wgTunnelRoutesJsonConfigsToGoEngineAndIniConfigsToWireGuardAndForwardsRevocations() {
        val engine = RecordingAndroidWireGuardEngine().apply {
            statsResult = WireGuardUapiParser.Stats(rxBytes = 500L, txBytes = 250L, latestHandshakeEpochMs = 1_700_000_000_000L)
        }
        val tunnel = WgTunnel(engine = engine).apply { lanBypass = true }
        val stateChanges = mutableListOf<Tunnel.State>()
        tunnel.onStateChanged = { stateChanges += it }

        assertEquals("shuriko", tunnel.name)
        assertTrue(tunnel.connect("""{"protocol":"vless"}"""))
        assertTrue(tunnel.reconfigure("""{"protocol":"hysteria2"}"""))
        assertTrue(tunnel.connect(sampleWgConfig()))
        assertEquals(listOf("startOrSwitchGoEngine:true", "startOrSwitchGoEngine:true", "startOrReplace"), engine.events)
        assertEquals(500L to 250L, tunnel.trafficTotals())
        assertEquals(1_700_000_000_000L, tunnel.latestHandshakeEpochMillis())

        engine.revokedListener?.invoke()
        tunnel.onStateChange(Tunnel.State.UP)
        assertEquals(listOf(Tunnel.State.DOWN, Tunnel.State.UP), stateChanges)
        assertEquals(LocalNetworkOption.REACHABLE, LocalNetworkOption.fromKey("reachable"))
    }

    @Test
    fun wireGuardTunRoutesReachTheNodeDnsServerUnderLanBypass() {
        val settings = EngineTunSettings.forWireGuard(wireGuardTunConfig(lanBypass = true))

        assertEquals("10.8.0.7", settings.localAddress)
        assertEquals(listOf("10.8.0.1"), settings.dnsServers)
        assertTrue("10.8.0.1/32" in settings.routes)
        // The JVM writes the IPv6 route as 0:0:0:0:0:0:0:0/0, Android as ::/0.
        assertTrue(settings.routes.containsAll(LAN_BYPASS_ALLOWED_IPS - "::/0"))
        assertFalse("0.0.0.0/0" in settings.routes)
        assertEquals(1, settings.routes.count { it.endsWith("/0") })

        val noBypass = EngineTunSettings.forWireGuard(wireGuardTunConfig(lanBypass = false)).routes
        assertEquals(2, noBypass.size)
        assertTrue("0.0.0.0/0" in noBypass)
    }

    @Test
    fun aLiveTunIsNotReusedWhenTheNextConnectionNeedsOtherSettings() {
        val vless = EngineTunSettings()
        val wireGuard = EngineTunSettings.forWireGuard(wireGuardTunConfig())

        assertFalse(wireGuard.fitsLiveTun(vless))
        assertFalse(vless.fitsLiveTun(wireGuard))
        assertFalse(EngineTunSettings.forWireGuard(wireGuardTunConfig(address = "10.8.0.9/32")).fitsLiveTun(wireGuard))
        assertFalse(EngineTunSettings.forWireGuard(wireGuardTunConfig(dns = "1.1.1.1")).fitsLiveTun(wireGuard))
        assertFalse(EngineTunSettings.forWireGuard(wireGuardTunConfig(lanBypass = false)).fitsLiveTun(wireGuard))
        assertFalse(wireGuard.fitsLiveTun(null))
        assertTrue(EngineTunSettings.forWireGuard(wireGuardTunConfig()).fitsLiveTun(wireGuard))
        assertTrue(EngineTunSettings().fitsLiveTun(vless))
    }

    /** Builds the config the way TunnelSessionUseCase does. */
    private fun wireGuardTunConfig(
        address: String = "10.8.0.7/32",
        dns: String = "10.8.0.1",
        lanBypass: Boolean = true,
    ): Config = Config.parse(
        wireGuardConfig(
            privateKey = PRIVATE_KEY,
            address = address,
            dns = dns,
            peerPublicKey = PEER_KEY,
            endpoint = "198.51.100.10:51820",
            allowedIps = resolveAllowedIps(TargetOs.ANDROID, lanBypass, dns),
        ).byteInputStream(),
    )

    private companion object {
        val PRIVATE_KEY: String = KeyPair().privateKey.toBase64()
        val PEER_KEY: String = KeyPair().publicKey.toBase64()
    }
}
