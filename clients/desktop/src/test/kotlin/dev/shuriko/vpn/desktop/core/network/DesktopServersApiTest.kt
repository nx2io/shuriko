package dev.shuriko.vpn.desktop.core.network

import dev.shuriko.vpn.desktop.testutil.DesktopTestFixtures
import dev.shuriko.vpn.desktop.testutil.FakeDesktopNetworkProbe
import dev.shuriko.vpn.desktop.testutil.LocalFakeControlServer
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DesktopServersApiTest {

    @Test
    fun serverListParsesOptionalLabel() {
        val parsed = DesktopServersApi.parseServerNodes(
            """{"servers":[{"id":"us-dal-01","label":"No-Log","region":"us-central","country":"US","endpoint":"203.0.113.10:51820","publicKey":"k","load":4,"freeTier":true,"agentUrl":"https://node.example"}]}""",
        )
        assertEquals(1, parsed.size)
        assertEquals("No-Log", parsed[0].displayName)
        assertEquals("Us-central · No-Log", parsed[0].locationDetail)

        val unlabeled = DesktopServersApi.parseServerNodes(
            """{"servers":[{"id":"us-dal-01","region":"us-central","country":"US","endpoint":"203.0.113.10:51820","publicKey":"k","load":4,"freeTier":true,"agentUrl":"https://node.example"}]}""",
        )
        assertEquals("us-dal-01", unlabeled[0].displayName)
    }

    @Test
    fun desktopServersApiParsesNestedProtocolObjectsCleanly() {
        val json = """
            {
              "servers": [
                {
                  "id": "de-fra-01",
                  "label": "No-Log Frankfurt",
                  "region": "eu-central",
                  "country": "DE",
                  "endpoint": "198.51.100.20:51820",
                  "publicKey": "c2VydmVyUHVibGljS2V5MTIzNDU2Nzg5MDEyMzQ1Njc4OTA=",
                  "load": 22,
                  "freeTier": true,
                  "agentUrl": "https://198.51.100.20:3001",
                  "protocols": {
                    "wireguard": { "enabled": true, "healthy": true, "port": 51820 },
                    "vless": { "enabled": true, "healthy": true, "port": 443, "flow": "xtls-rprx-vision" },
                    "hysteria2": { "enabled": true, "healthy": true, "port": 443 }
                  }
                }
              ]
            }
        """.trimIndent()
        val nodes = DesktopServersApi.parseServerNodes(json)
        assertEquals(1, nodes.size)
        assertEquals("de-fra-01", nodes[0].id)
        assertEquals("No-Log Frankfurt", nodes[0].label)
        assertEquals(22, nodes[0].load)
        assertEquals("https://198.51.100.20:3001", nodes[0].agentUrl)
    }

    @Test
    fun fetchServersResultPreservesExistingPingsAndMapsErrors() {
        var nextStatus = 200
        LocalFakeControlServer().use { srv ->
            srv.handle("/v1/servers") {
                nextStatus to """{"servers":[{"id":"jp-1","region":"tokyo","country":"JP","endpoint":"203.0.113.1:51820","publicKey":"k","load":120,"freeTier":false,"agentUrl":"https://jp.example"}]}"""
            }
            srv.start()

            val settings = DesktopTestFixtures.createSettingsStore()
            val probe = FakeDesktopNetworkProbe(defaultLatency = 42)
            val api = DesktopServersApi(DesktopHttpClient(srv.baseUrl, settings), probe)

            val ok = api.fetchServersResult(existingPingById = mapOf("jp-1" to 19))
            assertEquals(200, ok.status)
            assertEquals(1, ok.servers.size)
            assertEquals(19, ok.servers.first().pingMs)
            assertEquals(100, ok.servers.first().load)
            assertEquals(42, api.measureServerPing(ok.servers.first()))

            nextStatus = 401
            val unauth = api.fetchServersResult()
            assertEquals(401, unauth.status)
            assertEquals("auth_error_session_expired", unauth.errorMessage)

            nextStatus = 500
            val err = api.fetchServersResult()
            assertEquals("auth_error_connection_failed", err.errorMessage)
        }

        assertTrue(DesktopServersApi.parseServerNodes("invalid-json").isEmpty())
        assertEquals(1, DesktopServersApi.parseServerNodes("""[{"id":"arr-1"}]""").size)
        assertNull(DesktopServersApi.parseServerNodes("""[{"id":""}]""").firstOrNull())
    }
}
