package dev.shuriko.vpn.core.network

import com.wireguard.crypto.KeyPair
import dev.shuriko.vpn.core.tunnel.ConnectionFailure
import dev.shuriko.vpn.core.tunnel.ConnectionFailureReason
import dev.shuriko.vpn.feature.settings.model.LocalNetworkOption
import dev.shuriko.vpn.testutil.AndroidTestFixtures.sampleAndroidServerNode
import dev.shuriko.vpn.testutil.AndroidTestFixtures.sampleHeldToken
import dev.shuriko.vpn.testutil.FakeControlApiServer
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.util.concurrent.atomic.AtomicInteger
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertTrue
import kotlin.test.fail

class WireGuardSessionClientTest {

    @Test
    fun wireGuardSessionClientRefusesInsecureHttpAgentUrlWhenHttpsRequired() {
        assertEquals(
            "https://node.example.com:3001",
            WireGuardSessionClient.validateAgentUrl(
                "https://node.example.com:3001/",
                requireHttps = true,
            ),
        )
        assertEquals(
            "http://10.0.2.2:3001",
            WireGuardSessionClient.validateAgentUrl(
                "http://10.0.2.2:3001/",
                requireHttps = false,
            ),
        )
        try {
            WireGuardSessionClient.validateAgentUrl(
                "http://node.example.com:3001",
                requireHttps = true,
            )
            fail("Expected ConnectionFailure for non-HTTPS agentUrl")
        } catch (err: ConnectionFailure) {
            assertEquals(ConnectionFailureReason.VPN_SERVER_UNREACHABLE, err.reason)
            assertTrue(err.message?.contains("insecure", ignoreCase = true) == true)
        }
    }

    @Test
    fun requestTunnelAppliesDnsOverrideLanBypassSplitTunnelingAndInvokesNegotiatedCallback() {
        val peerPub = KeyPair().publicKey.toBase64()
        val expSec = (System.currentTimeMillis() / 1000L) + 3600L

        FakeControlApiServer { req ->
            assertEquals("/v1/session", req.path)
            200 to """
                {
                  "address": "10.8.0.2/32",
                  "dns": "10.8.0.1",
                  "serverPublicKey": "$peerPub",
                  "endpoint": "198.51.100.10:51820",
                  "allowedIps": ["0.0.0.0/0", "::/0"],
                  "persistentKeepalive": 25,
                  "expiresAt": $expSec
                }
            """.trimIndent()
        }.use { server ->
            val held = sampleHeldToken()
            var negotiated: ActiveSessionParams? = null
            val serverJson = buildJsonObject { put("agentUrl", server.baseUrl) }

            val prepared = WireGuardSessionClient.requestTunnel(
                server = serverJson,
                held = held,
                dnsOverride = "1.1.1.2, 1.0.0.2",
                localNetwork = LocalNetworkOption.REACHABLE,
                includedApplications = setOf("org.mozilla.firefox"),
                requireHttps = false,
                protectSocketProvider = { null },
                isKillSwitchLockdownActive = { false },
                onSessionNegotiated = { negotiated = it },
            )

            assertEquals(expSec * 1000L, prepared.expiresAtMs)
            assertTrue(prepared.config.contains("DNS = 1.1.1.2, 1.0.0.2"))
            assertTrue(prepared.config.contains("IncludedApplications = org.mozilla.firefox"))
            assertFalse(prepared.config.contains("192.168.0.0/16"))
            assertNotNull(negotiated)
            assertEquals("10.8.0.2/32", negotiated!!.address)
            assertEquals("10.8.0.1", negotiated!!.defaultDns)
            assertNotNull(held.wgPrivate)
        }
    }

    @Test
    fun requestTunnelWithRetryFallsBackToSecondCandidateServerOn5xxAndFailsFastOn409() {
        val peerPub = KeyPair().publicKey.toBase64()
        val expSec = (System.currentTimeMillis() / 1000L) + 3600L
        val firstCalls = AtomicInteger(0)

        FakeControlApiServer {
            firstCalls.incrementAndGet()
            503 to """{"error":"overloaded"}"""
        }.use { badServer ->
            FakeControlApiServer {
                200 to """
                    {
                      "address": "10.8.0.3/32",
                      "dns": "10.8.0.1",
                      "serverPublicKey": "$peerPub",
                      "endpoint": "198.51.100.20:51820",
                      "allowedIps": ["0.0.0.0/0", "::/0"],
                      "persistentKeepalive": 25,
                      "expiresAt": $expSec
                    }
                """.trimIndent()
            }.use { goodServer ->
                val badNode = sampleAndroidServerNode(id = "bad-1", agentUrl = badServer.baseUrl)
                val goodNode = sampleAndroidServerNode(id = "good-2", agentUrl = goodServer.baseUrl)
                val held = sampleHeldToken()
                var connectedId: String? = null
                val progress = mutableListOf<String>()

                val prepared = WireGuardSessionClient.requestTunnelWithRetry(
                    candidateServers = listOf(badNode, goodNode),
                    held = held,
                    onProgress = { progress += it },
                    onServerConnected = { connectedId = it.id },
                )

                assertEquals("good-2", connectedId)
                assertEquals(2, firstCalls.get())
                assertTrue(progress.isNotEmpty())
                assertTrue(prepared.config.contains("198.51.100.20:51820"))
            }
        }

        // 409 token_spent must abort immediately with TOKEN_EXPIRED without trying second server
        FakeControlApiServer { 409 to """{"error":"token_spent"}""" }.use { spentServer ->
            val node1 = sampleAndroidServerNode(id = "s1", agentUrl = spentServer.baseUrl)
            val node2 = sampleAndroidServerNode(id = "s2", agentUrl = "http://127.0.0.1:1")
            val err = assertFailsWith<ConnectionFailure> {
                WireGuardSessionClient.requestTunnelWithRetry(
                    candidateServers = listOf(node1, node2),
                    held = sampleHeldToken(),
                )
            }
            assertEquals(ConnectionFailureReason.TOKEN_EXPIRED, err.reason)
            assertEquals(1, spentServer.requests.size)
        }
    }
}
