package dev.shuriko.vpn.protocol

import dev.shuriko.vpn.connect.DesktopKillSwitchRules
import dev.shuriko.vpn.connect.KillSwitchMode
import dev.shuriko.vpn.connect.KillSwitchPolicy
import dev.shuriko.vpn.connect.OsDesktopKillSwitchDriver
import dev.shuriko.vpn.connect.SessionActionKind
import dev.shuriko.vpn.connect.planSessionAction
import dev.shuriko.vpn.token.BlindTokenTier
import dev.shuriko.vpn.token.SpareTokenPool
import dev.shuriko.vpn.token.UnusedBlindToken
import dev.shuriko.vpn.token.encodeCanonicalInfoV2
import dev.shuriko.vpn.token.parseTokenInfoMetadata
import java.util.Base64
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class MultiProtocolPolicyTest {

    private fun makeV2Token(prepared: String, tier: BlindTokenTier, expSeconds: Long): UnusedBlindToken {
        val infoBytes = encodeCanonicalInfoV2(expSeconds, "kid-2026", tier)
        val infoB64 = Base64.getEncoder().encodeToString(infoBytes)
        return UnusedBlindToken(
            prepared = prepared,
            signature = "sig-$prepared",
            info = infoB64,
            expiresAtMs = expSeconds * 1000L,
        )
    }

    @Test
    fun `parses v2 token info and prioritizes requested tier in spare pool`() {
        val nowMs = 1_700_000_000_000L
        val expSec = (nowMs / 1000L) + 3600L
        val small = makeV2Token("prep-16m", BlindTokenTier.FREE_16M, expSec)
        val large = makeV2Token("prep-256m", BlindTokenTier.FREE_256M, expSec + 60)

        val meta = parseTokenInfoMetadata(small.info)
        assertNotNull(meta)
        assertEquals(2, meta.version)
        assertEquals(BlindTokenTier.FREE_16M, meta.tier)
        assertEquals("kid-2026", meta.kid)

        val pool = SpareTokenPool(listOf(large, small))
        assertEquals(1, pool.countForTier(BlindTokenTier.FREE_16M, nowMs))
        assertEquals(1, pool.countForTier(BlindTokenTier.FREE_256M, nowMs))

        val pickedSmall = pool.popValidForTier(BlindTokenTier.FREE_16M, nowMs)
        assertEquals("prep-16m", pickedSmall?.prepared)
        // Token is removed atomically on pop so it can never be reused.
        assertEquals(0, pool.countForTier(BlindTokenTier.FREE_16M, nowMs))
        val pickedLarge = pool.popValidForTier(BlindTokenTier.FREE_256M, nowMs)
        assertEquals("prep-256m", pickedLarge?.prepared)
        assertNull(pool.popValid(nowMs))
    }

    @Test
    fun `auto protocol selector honors healthy filter, cached fastest, and WG-Hy2-VLESS fallback`() {
        val allHealthy = setOf(VpnProtocol.WIREGUARD, VpnProtocol.HYSTERIA2, VpnProtocol.VLESS)

        assertEquals(
            listOf(VpnProtocol.WIREGUARD, VpnProtocol.HYSTERIA2, VpnProtocol.VLESS),
            AutoProtocolSelector.buildAttemptOrder(ProtocolPreference.AUTO, allHealthy, null),
        )
        assertEquals(
            listOf(VpnProtocol.VLESS, VpnProtocol.WIREGUARD, VpnProtocol.HYSTERIA2),
            AutoProtocolSelector.buildAttemptOrder(ProtocolPreference.AUTO, allHealthy, VpnProtocol.VLESS),
        )
        assertEquals(
            listOf(VpnProtocol.VLESS),
            AutoProtocolSelector.buildAttemptOrder(ProtocolPreference.VLESS, allHealthy, VpnProtocol.WIREGUARD),
        )
        // Unhealthy forced protocol yields empty attempt list rather than connecting to a broken endpoint.
        assertTrue(
            AutoProtocolSelector.buildAttemptOrder(
                ProtocolPreference.HYSTERIA2,
                setOf(VpnProtocol.WIREGUARD, VpnProtocol.VLESS),
                null,
            ).isEmpty(),
        )
        assertEquals(
            VpnProtocol.HYSTERIA2,
            AutoProtocolSelector.nextFallback(
                listOf(VpnProtocol.WIREGUARD, VpnProtocol.HYSTERIA2, VpnProtocol.VLESS),
                VpnProtocol.WIREGUARD,
            ),
        )
        assertEquals(
            VpnProtocol.VLESS,
            AutoProtocolSelector.nextFallback(
                listOf(VpnProtocol.WIREGUARD, VpnProtocol.HYSTERIA2, VpnProtocol.VLESS),
                VpnProtocol.HYSTERIA2,
            ),
        )
        assertNull(
            AutoProtocolSelector.nextFallback(
                listOf(VpnProtocol.WIREGUARD, VpnProtocol.HYSTERIA2, VpnProtocol.VLESS),
                VpnProtocol.VLESS,
            ),
        )
    }

    @Test
    fun `same-node fallback and reconnect resume without burning extra blind tokens`() {
        val nowMs = 1_700_000_000_000L
        val expSec = (nowMs / 1000L) + 6 * 3600L
        val pool = SpareTokenPool(listOf(makeV2Token("spare-1", BlindTokenTier.FREE_16M, expSec)))

        val activeSession = SessionResumeState(
            nodeId = "eu-frankfurt-1",
            agentUrl = "https://203.0.113.10:3001",
            sessionSecret = "ephemeral-secret-32-bytes-minimum",
            activeProtocol = VpnProtocol.WIREGUARD,
            tier = BlindTokenTier.FREE_16M,
            createdAtMs = nowMs - 60_000L,
            lastActiveAtMs = nowMs - 5_000L,
            expiresAtMs = expSec * 1000L,
            transferredBytes = 1024L,
        )

        // Same node within 30m idle & 6h cap: MUST resume without spending the spare token!
        val resumePlan = planSessionAction(
            targetNodeId = "eu-frankfurt-1",
            plan = "free",
            preference = ProtocolPreference.AUTO,
            healthyProtocols = setOf(VpnProtocol.WIREGUARD, VpnProtocol.HYSTERIA2, VpnProtocol.VLESS),
            cachedFastest = VpnProtocol.HYSTERIA2,
            resumeState = activeSession,
            sparePool = pool,
            nowMs = nowMs,
        )
        assertEquals(SessionActionKind.RESUME_SAME_NODE, resumePlan.kind)
        assertNull(resumePlan.spareToken)
        assertEquals(1, pool.size(nowMs))

        // After 31 minutes idle on same node: resume expires and spends 1 spare token.
        val idleExpiredPlan = planSessionAction(
            targetNodeId = "eu-frankfurt-1",
            plan = "free",
            preference = ProtocolPreference.AUTO,
            healthyProtocols = setOf(VpnProtocol.WIREGUARD, VpnProtocol.VLESS),
            cachedFastest = null,
            resumeState = activeSession,
            sparePool = pool,
            nowMs = nowMs + 31L * 60L * 1000L,
        )
        assertEquals(SessionActionKind.OPEN_WITH_SPARE_TOKEN, idleExpiredPlan.kind)
        assertEquals("spare-1", idleExpiredPlan.spareToken?.prepared)
        assertEquals(0, pool.size(nowMs))

        // With no valid spares left: triggers MINT_FRESH_TOKEN recovery.
        val emptyPoolPlan = planSessionAction(
            targetNodeId = "us-nyc-1",
            plan = "free",
            preference = ProtocolPreference.AUTO,
            healthyProtocols = setOf(VpnProtocol.VLESS),
            cachedFastest = null,
            resumeState = activeSession,
            sparePool = pool,
            nowMs = nowMs,
        )
        assertEquals(SessionActionKind.MINT_FRESH_TOKEN, emptyPoolPlan.kind)
    }

    @Test
    fun `parses multi-protocol servers and builds engine configs and dynamic kill-switch rules`() {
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
                  "port": 443,
                  "flow": "xtls-rprx-vision",
                  "realityPublicKey": "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB",
                  "shortIds": ["a1b2c3d4"],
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

        // Verify VLESS engine config JSON
        val vlessAssignment = ProtocolConfigBuilder.parseSessionAssignment(
            """
            {
              "protocol": "vless",
              "uuid": "11111111-2222-3333-4444-555555555555",
              "flow": "xtls-rprx-vision",
              "endpoint": "203.0.113.10:443",
              "sni": "www.microsoft.com",
              "realityPublicKey": "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB",
              "shortId": "a1b2c3d4",
              "fingerprint": "chrome",
              "expiresAt": 1800000000,
              "sessionSecret": "secret-123456789012345678901234"
            }
            """.trimIndent(),
        )
        val engineJson = ProtocolConfigBuilder.buildEngineStartConfigJson(
            assignment = vlessAssignment,
            tunFd = 17,
            mobileMemoryMode = true,
        )
        assertTrue(engineJson.contains(""""protocol":"vless""""))
        assertTrue(engineJson.contains(""""tun_fd":17"""))
        assertTrue(engineJson.contains(""""mobile_memory_mode":true"""))
        assertTrue(engineJson.contains(""""flow":"xtls-rprx-vision""""))

        // Dynamic Desktop Kill Switch opens ONLY active protocol port (TCP 443 for VLESS, NOT UDP 51820/443).
        val vlessKsEndpoint = OsDesktopKillSwitchDriver.endpointForVpnProtocol("203.0.113.10:443", VpnProtocol.VLESS)
        assertNotNull(vlessKsEndpoint)
        val nft = DesktopKillSwitchRules.renderLinuxNftables(
            KillSwitchPolicy(
                mode = KillSwitchMode.ARMED_TUNNEL_ACTIVE,
                exitEndpoint = vlessKsEndpoint,
            ),
        )
        assertTrue(nft.contains("ip daddr 203.0.113.10 tcp dport 443 accept"))
        assertFalse(nft.contains("udp dport 51820"))
        assertFalse(nft.contains("udp dport 443"))

        // Switching to Hysteria 2 updates rule to UDP 443 ONLY.
        val hy2KsEndpoint = OsDesktopKillSwitchDriver.endpointForVpnProtocol("203.0.113.10:443", VpnProtocol.HYSTERIA2)
        val nftHy2 = DesktopKillSwitchRules.renderLinuxNftables(
            KillSwitchPolicy(
                mode = KillSwitchMode.ARMED_TUNNEL_ACTIVE,
                exitEndpoint = hy2KsEndpoint,
            ),
        )
        assertTrue(nftHy2.contains("ip daddr 203.0.113.10 udp dport 443 accept"))
        assertFalse(nftHy2.contains("tcp dport 443"))
    }
}
