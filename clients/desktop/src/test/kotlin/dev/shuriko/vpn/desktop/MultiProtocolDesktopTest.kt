package dev.shuriko.vpn.desktop

import com.sun.net.httpserver.HttpServer
import dev.shuriko.vpn.connect.DesktopKillSwitchDriver
import dev.shuriko.vpn.connect.KillSwitchMode
import dev.shuriko.vpn.connect.KillSwitchPolicy
import dev.shuriko.vpn.connect.KillSwitchProtocol
import dev.shuriko.vpn.connect.TargetOs
import dev.shuriko.vpn.desktop.app.model.DesktopVpnProtocolOption
import dev.shuriko.vpn.desktop.core.network.DesktopHttpClient
import dev.shuriko.vpn.desktop.core.platform.DesktopPreferencesStore
import dev.shuriko.vpn.desktop.core.platform.DesktopTunnelDriver
import dev.shuriko.vpn.desktop.core.platform.GoEngineStatsSnapshot
import dev.shuriko.vpn.desktop.core.platform.PanamaGoEngineFfiBridge
import dev.shuriko.vpn.desktop.core.storage.DesktopSettingsStore
import dev.shuriko.vpn.desktop.core.storage.InMemoryDesktopSecretStore
import dev.shuriko.vpn.desktop.core.tunnel.DesktopBlindTokenClient
import dev.shuriko.vpn.desktop.core.tunnel.DesktopTunnelManager
import dev.shuriko.vpn.protocol.VpnProtocol
import dev.shuriko.vpn.token.BlindTokenTier
import dev.shuriko.vpn.token.SpareTokenPool
import dev.shuriko.vpn.token.UnusedBlindToken
import dev.shuriko.vpn.token.encodeCanonicalInfoV2
import java.io.File
import java.net.InetSocketAddress
import java.nio.charset.StandardCharsets
import java.util.Base64
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class MultiProtocolDesktopTest {

    private class InMemoryPrefs : DesktopPreferencesStore {
        private val rawMap = LinkedHashMap<String, String>()
        override fun getString(key: String, default: String?): String? = rawMap[key] ?: default
        override fun putString(key: String, value: String) { rawMap[key] = value }
        override fun getBoolean(key: String, default: Boolean): Boolean = rawMap[key]?.toBooleanStrictOrNull() ?: default
        override fun putBoolean(key: String, value: Boolean) { rawMap[key] = value.toString() }
        override fun getLong(key: String, default: Long): Long = rawMap[key]?.toLongOrNull() ?: default
        override fun putLong(key: String, value: Long) { rawMap[key] = value.toString() }
        override fun remove(key: String) { rawMap.remove(key) }
    }

    private class RecordingKillSwitchDriver : DesktopKillSwitchDriver {
        val applied = CopyOnWriteArrayList<KillSwitchPolicy>()

        @Volatile
        override var currentPolicy: KillSwitchPolicy = KillSwitchPolicy(mode = KillSwitchMode.DISARMED)
            private set

        override fun apply(policy: KillSwitchPolicy): Boolean {
            applied.add(policy)
            currentPolicy = policy
            return true
        }
    }

    private class FakeMultiProtocolTunnelDriver(
        private val acceptPredicate: (String) -> Boolean,
    ) : DesktopTunnelDriver {
        override val hostOs: TargetOs = TargetOs.LINUX
        var active = false
        val startedConfigs = mutableListOf<String>()

        override fun isWireGuardInstalled(): Boolean = true
        override fun isTunnelActive(): Boolean = active
        override fun start(configText: String): Boolean {
            startedConfigs.add(configText)
            active = acceptPredicate(configText)
            return active
        }
        override fun reconfigure(configText: String): Boolean = start(configText)
        override fun stop(): Boolean {
            active = false
            return true
        }
        override fun cleanupOrphanedTunnel(): Boolean = stop()
        override fun trafficTotals(): Pair<Long, Long> = 0L to 0L
    }

    @Test
    fun `panama FFI loads real compiled libshuriko_engine so on Linux when present`() {
        val libFile = listOf(
            File("../engine/build/linux/libshuriko_engine.so"),
            File("clients/engine/build/linux/libshuriko_engine.so"),
        ).firstOrNull { it.isFile } ?: return

        val ffi = PanamaGoEngineFfiBridge(explicitLibraryPath = libFile, hostOs = TargetOs.LINUX)
        assertTrue(ffi.isLibraryLoaded(), "Expected Panama FFM bridge to load ${libFile.absolutePath}")
        val statsJson = ffi.getStatsJson()
        assertNotNull(statsJson)
        val parsed = GoEngineStatsSnapshot.parse(statsJson)
        assertNotNull(parsed)
        assertFalse(parsed.running)
        assertNull(ffi.stop())
    }

    @Test
    fun `auto fallback WG to Hysteria2 to VLESS updates kill switch port dynamically and burns zero extra tokens`() {
        val requests = CopyOnWriteArrayList<Pair<String, String>>()
        val nowMs = System.currentTimeMillis()
        val expSec = (nowMs / 1000L) + 3600L

        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/v1/session") { exchange ->
            val method = exchange.requestMethod
            val path = exchange.requestURI.path
            val body = exchange.requestBody.bufferedReader(StandardCharsets.UTF_8).use { it.readText() }
            requests.add(method to path)

            val (status, resp) = when {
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
            val bytes = resp.toByteArray(StandardCharsets.UTF_8)
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()

        try {
            val baseUrl = "http://127.0.0.1:${server.address.port}"
            val settings = DesktopSettingsStore(InMemoryPrefs(), InMemoryDesktopSecretStore()).apply {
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

            val http = DesktopHttpClient(baseUrl, settings)
            val ks = RecordingKillSwitchDriver()
            // Simulate WG and Hysteria 2 blocked; VLESS succeeds.
            val driver = FakeMultiProtocolTunnelDriver { cfg -> cfg.contains(""""protocol":"vless"""") }
            val mgr = DesktopTunnelManager(http, settings, DesktopBlindTokenClient(http, settings), driver, ks)

            val result = mgr.connectToNode(
                agentUrl = baseUrl,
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
            assertTrue(ks.applied.any { it.exitEndpoint?.protocol == KillSwitchProtocol.UDP && it.exitEndpoint?.port == 51820 })
            assertTrue(ks.applied.any { it.exitEndpoint?.protocol == KillSwitchProtocol.UDP && it.exitEndpoint?.port == 443 })

            // Explicit disconnect sends DELETE /v1/session and disarms the kill switch cleanly.
            assertTrue(mgr.disconnect())
            assertEquals(KillSwitchMode.DISARMED, ks.currentPolicy.mode)
            assertEquals("DELETE" to "/v1/session", requests.last())
        } finally {
            server.stop(0)
        }
    }
}
