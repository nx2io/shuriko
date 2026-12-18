package dev.shuriko.vpn.desktop.core.tunnel

import dev.shuriko.vpn.connect.KillSwitchMode
import dev.shuriko.vpn.connect.KillSwitchProtocol
import dev.shuriko.vpn.desktop.app.model.DesktopFailureReason
import dev.shuriko.vpn.desktop.app.model.DesktopVpnProtocolOption
import dev.shuriko.vpn.desktop.core.network.DesktopHttpClient
import dev.shuriko.vpn.desktop.testutil.DesktopTestFixtures
import dev.shuriko.vpn.desktop.testutil.LocalFakeControlServer
import dev.shuriko.vpn.desktop.testutil.RecordingDesktopTunnelDriver
import dev.shuriko.vpn.desktop.testutil.RecordingKillSwitchDriver
import dev.shuriko.vpn.protocol.VpnProtocol
import dev.shuriko.vpn.token.BlindTokenTier
import dev.shuriko.vpn.token.SpareTokenPool
import dev.shuriko.vpn.token.UnusedBlindToken
import dev.shuriko.vpn.token.encodeCanonicalInfoV2
import java.util.Base64
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class DesktopTunnelMultiProtocolTest {

    @Test
    fun `auto fallback WG to Hysteria2 to VLESS updates kill switch port dynamically and burns zero extra tokens`() {
        val requests = CopyOnWriteArrayList<Pair<String, String>>()
        val nowMs = System.currentTimeMillis()
        val expSec = (nowMs / 1000L) + 3600L

        LocalFakeControlServer().use { srv ->
            srv.handle("/v1/session") { exchange ->
                val method = exchange.requestMethod
                val path = exchange.requestURI.path
                val body = exchange.requestBody.bufferedReader().readText()
                requests.add(method to path)

                when {
                    method == "POST" && path == "/v1/session" && body.contains("\"wireguard\"") ->
                        200 to """
                            {
                              "protocol":"wireguard",
                              "address":"10.8.0.2/32",
                              "dns":"10.8.0.1",
                              "serverPublicKey":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
                              "endpoint":"203.0.113.10:51820",
                              "allowedIps":["0.0.0.0/0","::/0"],
                              "persistentKeepalive":25,
                              "expiresAt":$expSec,
                              "sessionSecret":"desktop-secret-123456789012345678"
                            }
                        """.trimIndent()

                    method == "POST" && path == "/v1/session/resume" && body.contains("\"hysteria2\"") ->
                        200 to """
                            {
                              "protocol":"hysteria2",
                              "endpoint":"203.0.113.10:443",
                              "auth":"sess:desktop-secret-123456789012345678",
                              "sni":"eu1.shuriko.dev",
                              "obfs":"none",
                              "certMode":"acme",
                              "expiresAt":$expSec,
                              "sessionSecret":"desktop-secret-123456789012345678"
                            }
                        """.trimIndent()

                    method == "POST" && path == "/v1/session/resume" && body.contains("\"vless\"") ->
                        200 to """
                            {
                              "protocol":"vless",
                              "uuid":"11111111-2222-3333-4444-555555555555",
                              "flow":"xtls-rprx-vision",
                              "endpoint":"203.0.113.10:443",
                              "sni":"www.microsoft.com",
                              "realityPublicKey":"BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB",
                              "shortId":"a1b2c3d4",
                              "fingerprint":"chrome",
                              "expiresAt":$expSec,
                              "sessionSecret":"desktop-secret-123456789012345678"
                            }
                        """.trimIndent()

                    method == "DELETE" && path == "/v1/session" ->
                        200 to """{"closed":true}"""

                    else -> 500 to "{}"
                }
            }
            srv.start()

            val settings = DesktopTestFixtures.createSettingsStore().apply {
                killSwitch = true
                vpnProtocol = DesktopVpnProtocolOption.AUTOMATIC
            }
            val infoB64 = Base64.getEncoder().encodeToString(encodeCanonicalInfoV2(expSec, "k1", BlindTokenTier.FREE_16M))
            val pool = SpareTokenPool(
                listOf(
                    UnusedBlindToken("prep-1", "sig-1", infoB64, expSec * 1000L),
                    UnusedBlindToken("prep-2", "sig-2", infoB64, (expSec + 60) * 1000L),
                ),
            )
            settings.saveSpareTokenPool(pool)

            val http = DesktopHttpClient(srv.baseUrl, settings)
            val ks = RecordingKillSwitchDriver()
            // Simulate WG and Hysteria 2 blocked; VLESS succeeds.
            val driver = RecordingDesktopTunnelDriver { cfg -> cfg.contains(""""protocol":"vless"""") }
            val mgr = DesktopTunnelManager(http, settings, DesktopBlindTokenClient(http, settings), driver, ks)

            val result = mgr.connectToNode(
                agentUrl = srv.baseUrl,
                nodeId = "eu-1",
                healthyProtocols = setOf(VpnProtocol.WIREGUARD, VpnProtocol.HYSTERIA2, VpnProtocol.VLESS),
            )

            assertTrue(result.connected)
            assertEquals(VpnProtocol.VLESS, mgr.activeProtocol)
            // Exactly ONE token spent from the pool (1 spare remains!), TWO zero-token /v1/session/resume calls!
            assertEquals(1, settings.loadSpareTokenPool().size(nowMs))
            assertEquals(1, requests.count { it == ("POST" to "/v1/session") })
            assertEquals(2, requests.count { it == ("POST" to "/v1/session/resume") })

            // Verify Kill Switch tracked each protocol port dynamically and ended strictly on TCP 443!
            assertEquals(KillSwitchMode.ARMED_TUNNEL_ACTIVE, ks.currentPolicy.mode)
            assertEquals(KillSwitchProtocol.TCP, ks.currentPolicy.exitEndpoint?.protocol)
            assertEquals(443, ks.currentPolicy.exitEndpoint?.port)
            assertTrue(ks.appliedPolicies.any { it.exitEndpoint?.protocol == KillSwitchProtocol.UDP && it.exitEndpoint?.port == 51820 })
            assertTrue(ks.appliedPolicies.any { it.exitEndpoint?.protocol == KillSwitchProtocol.UDP && it.exitEndpoint?.port == 443 })

            // Explicit disconnect sends DELETE /v1/session and disarms the kill switch cleanly.
            assertTrue(mgr.disconnect())
            assertEquals(KillSwitchMode.DISARMED, ks.currentPolicy.mode)
            assertEquals("DELETE" to "/v1/session", requests.last())
        }
    }

    @Test
    fun `same-node reconnect reuses activeResumeState and forced unhealthy protocol fails fast`() {
        val requests = CopyOnWriteArrayList<Pair<String, String>>()
        val expSec = (System.currentTimeMillis() / 1000L) + 3600L
        var rejectFirstResume = false

        LocalFakeControlServer().use { srv ->
            srv.handle("/v1/session") { ex ->
                val path = ex.requestURI.path
                requests += ex.requestMethod to path
                if (path == "/v1/session/resume" && rejectFirstResume) {
                    rejectFirstResume = false
                    404 to """{"error":"session_not_found"}"""
                } else {
                    200 to """{"protocol":"hysteria2","endpoint":"203.0.113.10:443","auth":"sess:sec-123456789012345678901234","sni":"eu1.shuriko.dev","obfs":"none","certMode":"acme","expiresAt":$expSec,"sessionSecret":"sec-123456789012345678901234"}"""
                }
            }
            srv.start()

            val settings = DesktopTestFixtures.createSettingsStore(seedValidCachedToken = true).apply {
                // Test with Hysteria2 since VLESS is disabled on desktop
                vpnProtocol = DesktopVpnProtocolOption.HYSTERIA2
            }
            val http = DesktopHttpClient(srv.baseUrl, settings)
            val driver = RecordingDesktopTunnelDriver()
            val mgr = DesktopTunnelManager(http, settings, DesktopBlindTokenClient(http, settings), driver)

            // Forced protocol unavailable on node -> SERVER_UNREACHABLE without network calls
            val unhealthyRes = mgr.connectToNode(
                agentUrl = srv.baseUrl,
                nodeId = "eu-1",
                healthyProtocols = setOf(VpnProtocol.WIREGUARD), // Only WireGuard healthy
            )
            // Should fail because Hysteria2 is forced but not in healthy protocols
            assertFalse(unhealthyRes.connected, "Should fail when forced protocol not available")
            assertEquals(DesktopFailureReason.SERVER_UNREACHABLE, unhealthyRes.failureReason)
            assertTrue(requests.isEmpty(), "Should not make network calls when protocol unavailable")

            // Connect via Hysteria2 when it's available
            assertTrue(mgr.connectToNode(srv.baseUrl, nodeId = "eu-1", healthyProtocols = setOf(VpnProtocol.HYSTERIA2)).connected)
            assertEquals(1, requests.count { it.second == "/v1/session" })

            // Reconnect on same node uses /v1/session/resume
            assertTrue(mgr.connectToNode(srv.baseUrl, nodeId = "eu-1", healthyProtocols = setOf(VpnProtocol.HYSTERIA2)).connected)
            assertEquals(1, requests.count { it.second == "/v1/session/resume" })

            // If resume returns 404, clears resume state and falls back to /v1/session
            rejectFirstResume = true
            assertTrue(mgr.connectToNode(srv.baseUrl, nodeId = "eu-1", healthyProtocols = setOf(VpnProtocol.HYSTERIA2)).connected)
            assertEquals(2, requests.count { it.second == "/v1/session" })
        }
    }
}
