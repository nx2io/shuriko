package dev.shuriko.vpn.core.network

import dev.shuriko.vpn.connect.ControlPlaneAddressCache
import dev.shuriko.vpn.core.tunnel.ConnectionFailure
import dev.shuriko.vpn.core.tunnel.ConnectionFailureReason
import dev.shuriko.vpn.protocol.AutoProtocolSelector
import dev.shuriko.vpn.protocol.ProtocolPreference
import dev.shuriko.vpn.protocol.SessionResumeState
import dev.shuriko.vpn.protocol.VpnProtocol
import dev.shuriko.vpn.token.BlindTokenTier
import java.net.Socket
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import kotlin.test.fail

class MultiProtocolSessionClientTest {

    private val defaultTransport = MultiProtocolSessionClient.transport

    @AfterTest
    fun tearDown() {
        MultiProtocolSessionClient.transport = defaultTransport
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
            verifyTunnelStart = { negotiated -> negotiated.assignment.protocol == VpnProtocol.VLESS },
        )
        val elapsedMs = (System.nanoTime() - startMs) / 1_000_000L

        assertEquals(VpnProtocol.VLESS, result.assignment.protocol)
        assertTrue(result.usedResume)
        assertFalse(result.tokenSpent)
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
    fun `expired resume 404 falls back to openSession when held token is available`() {
        val calls = mutableListOf<String>()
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
                calls += url
                return if (url.endsWith("/v1/session/resume")) {
                    404 to """{"error":"session_not_found"}"""
                } else {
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
                          "sessionSecret":"fresh-secret-123"
                        }
                    """.trimIndent()
                }
            }
        }

        val resumeState = SessionResumeState(
            nodeId = "eu-1",
            agentUrl = "https://203.0.113.10:3001",
            sessionSecret = "stale-secret",
            activeProtocol = VpnProtocol.VLESS,
            tier = BlindTokenTier.FREE_16M,
            createdAtMs = nowMs - 60_000L,
            lastActiveAtMs = nowMs - 10_000L,
            expiresAtMs = expSec * 1000L,
        )
        val held = HeldToken("prep", "sig", "info", null, expSec * 1000L)
        val result = MultiProtocolSessionClient.negotiateWithAutoFallback(
            nodeId = "eu-1",
            agentUrl = "https://203.0.113.10:3001",
            attemptOrder = listOf(VpnProtocol.VLESS),
            held = held,
            resumeState = resumeState,
            nowMs = nowMs,
            requireHttps = true,
        )
        assertTrue(result.tokenSpent)
        assertFalse(result.usedResume)
        assertEquals(
            listOf("https://203.0.113.10:3001/v1/session/resume", "https://203.0.113.10:3001/v1/session"),
            calls,
        )
    }

    @Test
    fun `empty attempt order status 0 502 and blank closeSession handle failures cleanly`() {
        val emptyErr = assertFailsWith<ConnectionFailure> {
            MultiProtocolSessionClient.negotiateWithAutoFallback(
                nodeId = "eu-1",
                agentUrl = "https://203.0.113.10:3001",
                attemptOrder = emptyList(),
                held = null,
                resumeState = null,
            )
        }
        assertEquals(ConnectionFailureReason.VPN_SERVER_UNREACHABLE, emptyErr.reason)

        assertFalse(
            MultiProtocolSessionClient.closeSession(
                agentUrl = "https://203.0.113.10:3001",
                sessionSecret = "   ",
            ),
        )

        MultiProtocolSessionClient.transport = object : MultiProtocolSessionClient.Transport {
            override fun exchange(
                method: String,
                url: String,
                body: String,
                addressCache: ControlPlaneAddressCache?,
                protectSocketProvider: () -> ((Socket) -> Boolean)?,
                isKillSwitchLockdownActive: () -> Boolean,
            ): Pair<Int, String> = 0 to ""
        }
        val unreachableErr = assertFailsWith<ConnectionFailure> {
            MultiProtocolSessionClient.openSession(
                agentUrl = "https://203.0.113.10:3001",
                held = HeldToken("p", "s", "i", null, null),
                protocol = VpnProtocol.WIREGUARD,
                requireHttps = true,
            )
        }
        assertEquals(ConnectionFailureReason.VPN_SERVER_UNREACHABLE, unreachableErr.reason)
    }
}
