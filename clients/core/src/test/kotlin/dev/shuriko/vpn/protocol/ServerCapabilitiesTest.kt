package dev.shuriko.vpn.protocol

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class ServerCapabilitiesTest {

    @Test
    fun `parses multi-protocol servers and filters unhealthy protocols`() {
        val rawServers = """
        {
          "servers": [
            {
              "id": "de-fra-1",
              "label": "No-Log",
              "region": "Frankfurt",
              "country": "DE",
              "endpoint": "203.0.113.10:51820",
              "publicKey": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
              "load": 18,
              "freeTier": true,
              "agentUrl": "https://203.0.113.10:3001",
              "protocols": {
                "wireguard": { "enabled": true, "healthy": true, "port": 51820 },
                "vless": {
                  "enabled": true,
                  "healthy": true,
                  "port": 8443,
                  "flow": "xtls-rprx-vision",
                  "realityPublicKey": "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB",
                  "shortIds": ["a1b2c3d4", ""],
                  "sni": "www.microsoft.com",
                  "fingerprint": "chrome"
                },
                "hysteria2": {
                  "enabled": true,
                  "healthy": false,
                  "port": 443,
                  "sni": "de-fra-1.shuriko.dev",
                  "certMode": "acme"
                }
              }
            }
          ]
        }
        """.trimIndent()

        val nodes = ServerCapabilitiesParser.parseServersResponse(rawServers)
        assertEquals(1, nodes.size)
        val node = nodes.first()
        assertEquals(setOf(VpnProtocol.WIREGUARD, VpnProtocol.VLESS), node.healthyProtocols())
        assertEquals(8443, node.protocols.portFor(VpnProtocol.VLESS))
        assertEquals(51820, node.protocols.portFor(VpnProtocol.WIREGUARD))
        assertEquals(listOf("a1b2c3d4"), node.protocols.vless?.shortIds)
        assertEquals("203.0.113.10", node.hostIpOrDomain)
    }

    @Test
    fun `handles legacy wireguard fallback ipv6 host extraction and missing fields`() {
        val legacyJson = """
        {
          "servers": [
            {
              "id": "jp-tyo-legacy",
              "region": "Tokyo",
              "country": "JP",
              "endpoint": "[2001:db8::1]:51820",
              "publicKey": "pub",
              "agentUrl": "https://jp.example:3001"
            },
            {
              "id": "broken-node-missing-endpoint"
            }
          ]
        }
        """.trimIndent()

        val nodes = ServerCapabilitiesParser.parseServersResponse(legacyJson)
        assertEquals(1, nodes.size)
        val legacy = nodes.single()
        assertEquals("2001:db8::1", legacy.hostIpOrDomain)
        assertEquals(setOf(VpnProtocol.WIREGUARD), legacy.healthyProtocols())

        val emptyCaps = NodeProtocolCapabilities()
        assertEquals(setOf(VpnProtocol.WIREGUARD), emptyCaps.healthyProtocols(legacyWireGuardFallback = true))
        assertTrue(emptyCaps.healthyProtocols(legacyWireGuardFallback = false).isEmpty())
    }
}
