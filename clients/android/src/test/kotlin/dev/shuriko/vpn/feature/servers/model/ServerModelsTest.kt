package dev.shuriko.vpn.feature.servers.model

import dev.shuriko.vpn.protocol.VpnProtocol
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import java.util.Locale
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class ServerModelsTest {

    @Test
    fun labelReplacesTheNodeIdAndFallsBackWhenMissing() {
        val named = ServerNode.fromJson(
            Json.parseToJsonElement(
                """{"id":"us-dal-01","label":"No-Log","region":"us-central","country":"US"}""",
            ).jsonObject,
        )
        assertEquals("No-Log", named.displayName)
        assertEquals("Us-central · No-Log", named.locationDetail)
        assertEquals("No-Log", named.copy(region = "local").locationDetail)
        assertEquals("No-Log", named.toHomeServer().copy(region = "us-central").locationDetail.substringAfter(" · "))

        val unlabeled = named.copy(label = "")
        assertEquals("us-dal-01", unlabeled.displayName)
        assertEquals("Us-central · us-dal-01", unlabeled.locationDetail)
    }

    @Test
    fun parsesMultiProtocolCapabilitiesClampsLoadAndDerivesFlagsAndScores() {
        val raw = Json.parseToJsonElement(
            """
            {
              "id": "jp-tyo-01",
              "label": "Tokyo",
              "region": "ap-northeast",
              "country": "JP",
              "endpoint": "198.51.100.5:51820",
              "publicKey": "pk-jp",
              "load": 140,
              "freeTier": false,
              "agentUrl": "https://tyo.shuriko.invalid:3001",
              "protocols": {
                "wireguard": {"enabled": true, "healthy": true, "port": 51820},
                "vless": {"enabled": true, "healthy": true, "port": 443, "realityPublicKey": "rk1", "sni": "www.example.com"},
                "hysteria2": {"enabled": true, "healthy": false, "port": 443, "sni": "hy2.example.com"}
              }
            }
            """.trimIndent(),
        ).jsonObject

        val node = ServerNode.fromJson(raw, existingPingMs = 18)
        assertEquals(100, node.load)
        assertEquals(18, node.pingMs)
        assertEquals("jp", node.flagCode)
        assertEquals("Japan", node.localizedCountryName(Locale.US))
        assertEquals(setOf(VpnProtocol.WIREGUARD, VpnProtocol.VLESS), node.healthyProtocols())
        assertTrue(node.autoScore >= 0.0)
        assertEquals("jp-tyo-01", node.toAutoCandidate().id)
        assertEquals("jp-tyo-01", node.toJsonObject()["id"].toString().trim('"'))

        val localRelay = node.copy(country = "ZZ")
        assertNull(localRelay.flagCode)
        assertEquals("Local Relay", localRelay.countryName)
    }
}
