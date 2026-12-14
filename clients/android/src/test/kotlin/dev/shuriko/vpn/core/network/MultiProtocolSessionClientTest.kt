package dev.shuriko.vpn.core.network

import dev.shuriko.vpn.connect.ControlPlaneAddressCache
import dev.shuriko.vpn.core.tunnel.ConnectionFailure
import dev.shuriko.vpn.core.tunnel.ConnectionFailureReason
import dev.shuriko.vpn.core.tunnel.ShurikoEngineBridge
import dev.shuriko.vpn.protocol.AutoProtocolSelector
import dev.shuriko.vpn.protocol.ProtocolPreference
import dev.shuriko.vpn.protocol.SessionResumeState
import dev.shuriko.vpn.protocol.VpnProtocol
import dev.shuriko.vpn.token.BlindTokenTier
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertTrue
import kotlin.test.fail
import java.net.Socket

class MultiProtocolSessionClientTest {

    private val defaultTransport = MultiProtocolSessionClient.transport
    private val defaultEngineBackend = ShurikoEngineBridge.backend

    @AfterTest
    fun tearDown() {
        MultiProtocolSessionClient.transport = defaultTransport
        ShurikoEngineBridge.backend = defaultEngineBackend
    }

    @Test
    fun `auto fallback WG to Hysteria2 to VLESS uses resume and burns zero extra blind tokens`() {
        val calls = mutableListOf<Pair<String, String>>()
        val expSec = (System.currentTimeMillis() / 1000L) + 3600L

        MultiProtocolSessionClient.transport = object : MultiProtocolSessionClient.Transport {
            override fun exchange(
                method: String,
                url: String,
                body: String,
                addressCache: ControlPlaneAddressCache?,
                protectSocketProvider: () -> ((Socket) -> Boolean)?,
                isKillSwitchLockdownActive: () -> Boolean,
            ): Pair<Int, String> {
                calls.add(method to url)
                return when {
                    url.endsWith("/v1/session") && body.contains("\"wireguard\"") -> 200 to """
                        {
                          "protocol":"wireguard",
                          "address":"10.8.0.2/32",
                          "dns":"10.8.0.1",
                          "serverPublicKey":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
                          "endpoint":"203.0.113.10:51820",
                          "allowedIps":["0.0.0.0/0","::/0"],
                          "persistentKeepalive":25,
                          "expiresAt":$expSec,
                          "sessionSecret":"secret-shared-across-fallback-123456"
                        }
                    """.trimIndent()

                    url.endsWith("/v1/session/resume") && body.contains("\"hysteria2\"") -> 200 to """
                        {
                          "protocol":"hysteria2",
                          "endpoint":"203.0.113.10:443",
                          "auth":"sess1:secret-shared-across-fallback-123456",
                          "sni":"eu1.shuriko.dev",
                          "obfs":"none",
                          "certMode":"acme",
                          "expiresAt":$expSec,
                          "sessionSecret":"secret-shared-across-fallback-123456"
                        }
                    """.trimIndent()

                    url.endsWith("/v1/session/resume") && body.contains("\"vless\"") -> 200 to """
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
                          "sessionSecret":"secret-shared-across-fallback-123456"
                        }
                    """.trimIndent()

                    else -> 500 to """{"error":"unexpected"}"""
                }
            }
        }

        val held = HeldToken(
            prepared = "cHJlcGFyZWQtdG9rZW4=",
            signature = "c2lnbmF0dXJl",
            info = "eyJleHAiOjE5MDAwMDAwMDAsImtpZCI6ImsxIiwidGllciI6ImZyZWVfMTZtIiwidiI6Mn0=",
            wgPrivate = null,
            expiresAtMs = expSec * 1000L,
        )
        val attempts = AutoProtocolSelector.buildAttemptOrder(
            preference = ProtocolPreference.AUTO,
            healthyProtocols = setOf(VpnProtocol.WIREGUARD, VpnProtocol.HYSTERIA2, VpnProtocol.VLESS),
            cachedFastest = null,
        )

        val startMs = System.nanoTime()
        val result = MultiProtocolSessionClient.negotiateWithAutoFallback(
            nodeId = "eu-1",
            agentUrl = "https://203.0.113.10:3001",
            attemptOrder = attempts,
            held = held,
            resumeState = null,
            requireHttps = true,
            // Simulate UDP 51820 (WireGuard) & UDP 443 (Hysteria 2) blocked; TCP 443 (VLESS) succeeds.
            verifyTunnelStart = { negotiated -> negotiated.assignment.protocol == VpnProtocol.VLESS },
        )
        val elapsedMs = (System.nanoTime() - startMs) / 1_000_000L

        assertEquals(VpnProtocol.VLESS, result.assignment.protocol)
        assertTrue(result.usedResume)
        assertFalse(result.tokenSpent)
        // Strictly ONE /v1/session token redemption, followed by TWO zero-token /v1/session/resume calls!
        assertEquals(1, calls.count { it.second.endsWith("/v1/session") })
        assertEquals(2, calls.count { it.second.endsWith("/v1/session/resume") })
        assertTrue(elapsedMs < 250L, "Fallback reconnect overhead should be fast (<250ms), was ${elapsedMs}ms")
    }

    @Test
    fun `token replay HTTP 409 immediately raises TOKEN_EXPIRED without silent reuse`() {
        MultiProtocolSessionClient.transport = object : MultiProtocolSessionClient.Transport {
            override fun exchange(
                method: String,
                url: String,
                body: String,
                addressCache: ControlPlaneAddressCache?,
                protectSocketProvider: () -> ((Socket) -> Boolean)?,
                isKillSwitchLockdownActive: () -> Boolean,
            ): Pair<Int, String> = 409 to """{"error":"token_already_spent"}"""
        }

        val held = HeldToken("prep", "sig", "info", null, System.currentTimeMillis() + 3600_000L)
        try {
            MultiProtocolSessionClient.openSession(
                agentUrl = "https://203.0.113.10:3001",
                held = held,
                protocol = VpnProtocol.VLESS,
                requireHttps = true,
            )
            fail("Expected ConnectionFailure(TOKEN_EXPIRED)")
        } catch (err: ConnectionFailure) {
            assertEquals(ConnectionFailureReason.TOKEN_EXPIRED, err.reason)
        }
    }

    @Test
    fun `same-node resume avoids POST v1 session entirely and voluntary close calls DELETE v1 session`() {
        val calls = mutableListOf<Pair<String, String>>()
        val nowMs = System.currentTimeMillis()
        val expSec = (nowMs / 1000L) + 3600L

        MultiProtocolSessionClient.transport = object : MultiProtocolSessionClient.Transport {
            override fun exchange(
                method: String,
                url: String,
                body: String,
                addressCache: ControlPlaneAddressCache?,
                protectSocketProvider: () -> ((Socket) -> Boolean)?,
                isKillSwitchLockdownActive: () -> Boolean,
            ): Pair<Int, String> {
                calls.add(method to url)
                return when (method) {
                    "POST" -> 200 to """
                        {
                          "protocol":"hysteria2",
                          "endpoint":"203.0.113.10:443",
                          "auth":"sess1:resume-secret-0123456789012345",
                          "sni":"eu1.shuriko.dev",
                          "obfs":"none",
                          "certMode":"acme",
                          "expiresAt":$expSec,
                          "sessionSecret":"resume-secret-0123456789012345"
                        }
                    """.trimIndent()
                    "DELETE" -> 200 to """{"closed":true}"""
                    else -> 405 to ""
                }
            }
        }

        val resumeState = SessionResumeState(
            nodeId = "eu-1",
            agentUrl = "https://203.0.113.10:3001",
            sessionSecret = "resume-secret-0123456789012345",
            activeProtocol = VpnProtocol.WIREGUARD,
            tier = BlindTokenTier.FREE_16M,
            createdAtMs = nowMs - 60_000L,
            lastActiveAtMs = nowMs - 10_000L,
            expiresAtMs = expSec * 1000L,
        )

        val res = MultiProtocolSessionClient.negotiateWithAutoFallback(
            nodeId = "eu-1",
            agentUrl = "https://203.0.113.10:3001",
            attemptOrder = listOf(VpnProtocol.HYSTERIA2),
            held = null,
            resumeState = resumeState,
            nowMs = nowMs,
            requireHttps = true,
        )
        assertEquals(VpnProtocol.HYSTERIA2, res.assignment.protocol)
        assertTrue(res.usedResume)
        assertFalse(res.tokenSpent)
        assertEquals(listOf("POST" to "https://203.0.113.10:3001/v1/session/resume"), calls)

        assertTrue(
            MultiProtocolSessionClient.closeSession(
                agentUrl = "https://203.0.113.10:3001",
                sessionSecret = "resume-secret-0123456789012345",
                requireHttps = true,
            ),
        )
        assertEquals("DELETE" to "https://203.0.113.10:3001/v1/session", calls.last())
    }

    @Test
    fun `parses Go engine stats JSON cleanly`() {
        val stats = ShurikoEngineBridge.parseStatsJson(
            """{"running":true,"protocol":"vless","rx_bytes":12345,"tx_bytes":6789,"switches":3}""",
        )
        assertNotNull(stats)
        assertTrue(stats!!.running)
        assertEquals("vless", stats.protocol)
        assertEquals(12345L, stats.rxBytes)
        assertEquals(6789L, stats.txBytes)
        assertEquals(3L, stats.switches)
    }
}
