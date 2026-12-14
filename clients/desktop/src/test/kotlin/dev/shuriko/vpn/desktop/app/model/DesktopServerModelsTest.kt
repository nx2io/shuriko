package dev.shuriko.vpn.desktop.app.model

import dev.shuriko.vpn.protocol.NodeProtocolCapabilities
import dev.shuriko.vpn.protocol.VlessCapability
import dev.shuriko.vpn.protocol.VpnProtocol
import dev.shuriko.vpn.protocol.WireGuardCapability
import java.util.Locale
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DesktopServerModelsTest {

    @Test
    fun serverNodeAutoScoreAndLocalizationWork() {
        val fastNode = DesktopServerNode(
            id = "jp-tyo-1",
            region = "tokyo",
            country = "JP",
            endpoint = "203.0.113.10:51820",
            publicKey = "pub1",
            load = 12,
            freeTier = true,
            agentUrl = "https://jp1.example.com",
            pingMs = 25,
        )
        val heavyNode = fastNode.copy(id = "jp-tyo-2", load = 88, pingMs = 190)
        assertTrue(fastNode.autoScore < heavyNode.autoScore)
        assertNotNull(fastNode.flagCode)
        assertEquals("jp", fastNode.flagCode)
        assertEquals("Japan", fastNode.localizedCountryName(Locale.ENGLISH, "Local Relay"))
        assertEquals("日本", fastNode.localizedCountryName(Locale.JAPANESE, "Local Relay"))
        assertEquals("jp-tyo-1", fastNode.displayName)
        assertEquals("Tokyo · jp-tyo-1", fastNode.locationDetail)

        val named = fastNode.copy(label = "No-Log")
        assertEquals("No-Log", named.displayName)
        assertEquals("Tokyo · No-Log", named.locationDetail)
        assertEquals("No-Log", named.copy(region = "local").locationDetail)
    }

    @Test
    fun handlesFlagCodeEdgeCasesAndHealthyProtocols() {
        val base = DesktopServerNode(
            id = "local-1",
            region = "",
            country = "ZZ",
            endpoint = "127.0.0.1:51820",
            publicKey = "pub",
            load = 0,
            freeTier = true,
            agentUrl = "http://127.0.0.1:3001",
        )
        assertNull(base.flagCode)
        assertNull(base.copy(country = "USA").flagCode)
        assertNull(base.copy(country = "12").flagCode)
        assertEquals("Local Relay", base.localizedCountryName(Locale.ENGLISH, "Local Relay"))
        assertEquals("local-1", base.locationDetail)

        val multi = base.copy(
            protocols = NodeProtocolCapabilities(
                wireguard = WireGuardCapability(enabled = true, healthy = false),
                vless = VlessCapability(
                    enabled = true,
                    healthy = true,
                    realityPublicKey = "k",
                    shortIds = emptyList(),
                    sni = "example.com",
                ),
            ),
        )
        assertEquals(setOf(VpnProtocol.VLESS), multi.healthyProtocols())
    }
}
