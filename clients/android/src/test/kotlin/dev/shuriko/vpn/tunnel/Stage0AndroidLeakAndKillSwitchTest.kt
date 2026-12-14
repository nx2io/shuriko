package dev.shuriko.vpn.tunnel

import com.wireguard.config.Config
import com.wireguard.crypto.KeyPair
import dev.shuriko.vpn.connect.ControlPlaneAddressCache
import dev.shuriko.vpn.core.network.ControlApi
import dev.shuriko.vpn.core.network.HeldToken
import dev.shuriko.vpn.core.network.WireGuardSessionClient
import dev.shuriko.vpn.core.tunnel.AndroidWireGuardEngine
import dev.shuriko.vpn.core.tunnel.ConnectionFailure
import dev.shuriko.vpn.core.tunnel.ConnectionFailureReason
import dev.shuriko.vpn.core.tunnel.ConnectionPhase
import dev.shuriko.vpn.core.tunnel.PreparedTunnel
import dev.shuriko.vpn.core.tunnel.TunnelDriver
import dev.shuriko.vpn.core.tunnel.VpnConnectionController
import dev.shuriko.vpn.core.tunnel.WgTunnel
import dev.shuriko.vpn.core.tunnel.WireGuardUapiParser
import dev.shuriko.vpn.core.tunnel.wireGuardConfig
import dev.shuriko.vpn.token.SpareTokenPool
import dev.shuriko.vpn.token.UnusedBlindToken
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.io.BufferedInputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.nio.charset.StandardCharsets
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

class Stage0AndroidLeakAndKillSwitchTest {

    private class RecordingAndroidEngine : AndroidWireGuardEngine {
        val events = CopyOnWriteArrayList<String>()
        var blackholeActive = false
        var statsResult: WireGuardUapiParser.Stats? = null

        override fun startOrReplace(config: Config): Boolean {
            events += "startOrReplace"
            blackholeActive = false
            return true
        }

        override fun enterBlackholeLockdown(lanBypass: Boolean): Boolean {
            events += "blackhole:$lanBypass"
            blackholeActive = true
            return true
        }

        override fun stopCompletely() {
            events += "stopCompletely"
            blackholeActive = false
        }

        override fun stats(): WireGuardUapiParser.Stats? = statsResult

        override fun isBlackholeActive(): Boolean = blackholeActive

        override fun setOnRevokedListener(listener: (() -> Unit)?) = Unit
    }

    private fun sampleWgConfig(endpoint: String): String {
        val keys = KeyPair()
        val peerKeys = KeyPair()
        return wireGuardConfig(
            privateKey = keys.privateKey.toBase64(),
            address = "10.8.0.2/32",
            dns = "10.8.0.1",
            peerPublicKey = peerKeys.publicKey.toBase64(),
            endpoint = endpoint,
        )
    }

    @Test
    fun reconfigureAndServerSwitchAtomicallyReplaceTunWithoutCallingStopFirst() {
        val engine = RecordingAndroidEngine()
        val tunnel = WgTunnel(engine = engine)

        assertTrue(tunnel.connect(sampleWgConfig("198.51.100.1:51820")))
        assertTrue(tunnel.reconfigure(sampleWgConfig("198.51.100.2:51820")))
        assertTrue(tunnel.reconfigure(sampleWgConfig("198.51.100.3:51820")))

        // Zero DOWN -> UP gap: stopCompletely must NEVER be invoked during reconfigure/switch
        assertEquals(listOf("startOrReplace", "startOrReplace", "startOrReplace"), engine.events.toList())
        assertFalse(engine.events.contains("stopCompletely"))
    }

    @Test
    fun unexpectedPathDropWithKillSwitchEngagesBlackholeLockdownInsteadOfDroppingTun() {
        val engine = RecordingAndroidEngine()
        val tunnel = WgTunnel(engine = engine).apply {
            killSwitch = true
            lanBypass = false
        }

        assertTrue(tunnel.connect(sampleWgConfig("198.51.100.1:51820")))
        tunnel.onPathDropped(userDisconnect = false, tokenExpired = false)

        assertTrue(tunnel.isBlackholeLockdownActive())
        assertEquals(listOf("startOrReplace", "blackhole:false"), engine.events.toList())
        assertFalse(engine.events.contains("stopCompletely"))

        // Explicit user disconnect DOES tear down completely
        tunnel.onPathDropped(userDisconnect = true, tokenExpired = false)
        assertFalse(tunnel.isBlackholeLockdownActive())
        assertEquals("stopCompletely", engine.events.last())
    }

    @Test
    fun asleepDropPreservesKillSwitchLockdownWhenDriverImplementsOnUnexpectedDrop() {
        val engine = RecordingAndroidEngine()
        val tunnel = WgTunnel(engine = engine).apply { killSwitch = true }
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Unconfined)
        try {
            val controller = VpnConnectionController(
                driver = object : TunnelDriver {
                    override fun start(config: String): Boolean = tunnel.connect(config)
                    override fun reconfigure(config: String): Boolean = tunnel.reconfigure(config)
                    override fun stop() = tunnel.onPathDropped(userDisconnect = true, tokenExpired = false)
                    override fun onUnexpectedDrop() {
                        tunnel.enterKillSwitchLockdown()
                    }
                },
                scope = scope,
                worker = Dispatchers.Unconfined,
            )

            controller.prepare { PreparedTunnel(sampleWgConfig("198.51.100.1:51820"), System.currentTimeMillis() + 60_000L) }
            controller.permissionResult(true)
            assertEquals(ConnectionPhase.ACTIVE, controller.state.value.phase)

            controller.markAsleepDrop()
            assertEquals(ConnectionPhase.ERROR, controller.state.value.phase)
            assertTrue(tunnel.isBlackholeLockdownActive(), "Kill-switched TUN must stay locked in blackhole on asleep drop")
            assertFalse(engine.events.contains("stopCompletely"))
        } finally {
            scope.cancel()
        }
    }

    @Test
    fun expiredSparesUnderBlackholeKillSwitchRecoverViaProtectedPinnedControlPlaneWithZeroDnsAndFreshEphemeralKeys() {
        val seenWgPublicKeys = CopyOnWriteArrayList<String>()
        val running = AtomicBoolean(true)
        val serverSocket = ServerSocket(0, 16, InetAddress.getByName("127.0.0.1"))
        val port = serverSocket.localPort
        val serverThread = Thread {
            while (running.get()) {
                val client = runCatching { serverSocket.accept() }.getOrNull() ?: break
                runCatching {
                    client.use { sock ->
                        val input = BufferedInputStream(sock.getInputStream())
                        val headerBuf = StringBuilder()
                        var contentLength = 0
                        while (true) {
                            val line = readHttpLine(input) ?: break
                            if (line.isEmpty()) break
                            headerBuf.append(line).append('\n')
                            if (line.startsWith("Content-Length:", ignoreCase = true)) {
                                contentLength = line.substringAfter(':').trim().toIntOrNull() ?: 0
                            }
                        }
                        val bodyBytes = ByteArray(contentLength)
                        var read = 0
                        while (read < contentLength) {
                            val n = input.read(bodyBytes, read, contentLength - read)
                            if (n <= 0) break
                            read += n
                        }
                        val reqLine = headerBuf.toString().lineSequence().firstOrNull().orEmpty()
                        val reqBody = String(bodyBytes, StandardCharsets.UTF_8)
                        val respBody = if (reqLine.contains("/v1/tokens/grant")) {
                            """{"grantId":"g-1","info":"e30=","publicKey":"pk","kid":"1"}"""
                        } else {
                            Regex(""""wgPublicKey"\s*:\s*"([^"]+)"""").find(reqBody)?.groupValues?.get(1)?.let {
                                seenWgPublicKeys += it
                            }
                            val peerPub = KeyPair().publicKey.toBase64()
                            """{"address":"10.8.0.5/32","dns":"10.8.0.1","serverPublicKey":"$peerPub","endpoint":"198.51.100.9:51820","allowedIps":["0.0.0.0/0","::/0"],"persistentKeepalive":25,"expiresAt":1999999999}"""
                        }
                        val respBytes = respBody.toByteArray(StandardCharsets.UTF_8)
                        val httpResp = "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: ${respBytes.size}\r\nConnection: close\r\n\r\n"
                        sock.getOutputStream().apply {
                            write(httpResp.toByteArray(StandardCharsets.ISO_8859_1))
                            write(respBytes)
                            flush()
                        }
                    }
                }
            }
        }.apply { isDaemon = true; start() }

        try {
            val nowMs = 1_800_000_000_000L
            // 1. Pool contains ONLY expired spares — forcing control-plane recovery
            val sparePool = SpareTokenPool(
                listOf(
                    UnusedBlindToken("old-p1", "old-s1", "old-i1", nowMs - 10_000L),
                    UnusedBlindToken("old-p2", "old-s2", "old-i2", nowMs + 10_000L), // inside 60s expiry buffer
                ),
            )
            assertEquals(null, sparePool.popValid(nowMs), "All expired spares must be rejected")

            // 2. DNS resolver MUST NEVER be invoked during lockdown recovery
            val dnsInvocations = AtomicInteger(0)
            val addressCache = ControlPlaneAddressCache(
                resolver = {
                    dnsInvocations.incrementAndGet()
                    error("OS DNS must not be called during blackhole kill-switch recovery!")
                },
            )
            // Pre-cached control-plane and agent host IPs (non-resolvable synthetic hostnames prove zero OS DNS!)
            addressCache.seed("api.killswitch.invalid", listOf("127.0.0.1"), nowMs)
            addressCache.seed("node.killswitch.invalid", listOf("127.0.0.1"), nowMs)

            val protectedSocketsCount = AtomicInteger(0)
            val engine = RecordingAndroidEngine()
            val tunnel = WgTunnel(engine = engine).apply { killSwitch = true }
            tunnel.enterKillSwitchLockdown()
            assertTrue(tunnel.isBlackholeLockdownActive())

            // 3. ControlApi dials cached IP via VpnService.protect() while blackhole TUN stays UP
            val api = ControlApi(
                base = "http://api.killswitch.invalid:$port",
                addressCache = addressCache,
                protectSocketProvider = { { _ -> protectedSocketsCount.incrementAndGet(); true } },
                isKillSwitchLockdownActive = { tunnel.isBlackholeLockdownActive() },
            )
            val grantRes = api.post("/v1/tokens/grant", "{}")
            assertEquals(200, grantRes.status)
            assertTrue(grantRes.body.contains("g-1"))
            assertEquals(0, dnsInvocations.get(), "Zero DNS queries allowed during recovery")
            assertEquals(1, protectedSocketsCount.get(), "Control-plane socket must be VpnService.protect()'d")

            // 4. Negotiate WireGuard sessions while blackholed:
            //    - Same held token reuses its bound ephemeral X25519 keypair (retry/resume idempotency)
            //    - Distinct tokens generate distinct fresh ephemeral X25519 keypairs
            val serverJson = buildJsonObject {
                put("agentUrl", "http://node.killswitch.invalid:$port")
            }
            val held1 = HeldToken("prep-1", "sig-1", "info-1", wgPrivate = null, expiresAtMs = nowMs + 3_600_000L)
            val held2 = HeldToken("prep-2", "sig-2", "info-2", wgPrivate = null, expiresAtMs = nowMs + 3_600_000L)

            val prepared1 = WireGuardSessionClient.requestTunnel(
                server = serverJson,
                held = held1,
                requireHttps = false,
                addressCache = addressCache,
                protectSocketProvider = { { _ -> protectedSocketsCount.incrementAndGet(); true } },
                isKillSwitchLockdownActive = { tunnel.isBlackholeLockdownActive() },
            )
            val prepared1Retry = WireGuardSessionClient.requestTunnel(
                server = serverJson,
                held = held1,
                requireHttps = false,
                addressCache = addressCache,
                protectSocketProvider = { { _ -> protectedSocketsCount.incrementAndGet(); true } },
                isKillSwitchLockdownActive = { tunnel.isBlackholeLockdownActive() },
            )
            val prepared2 = WireGuardSessionClient.requestTunnel(
                server = serverJson,
                held = held2,
                requireHttps = false,
                addressCache = addressCache,
                protectSocketProvider = { { _ -> protectedSocketsCount.incrementAndGet(); true } },
                isKillSwitchLockdownActive = { tunnel.isBlackholeLockdownActive() },
            )

            assertEquals(0, dnsInvocations.get())
            assertEquals(4, protectedSocketsCount.get())
            assertEquals(3, seenWgPublicKeys.size)
            assertEquals(
                seenWgPublicKeys[0],
                seenWgPublicKeys[1],
                "Reusing/retrying the same held token must send its bound ephemeral keypair",
            )
            assertNotEquals(
                seenWgPublicKeys[0],
                seenWgPublicKeys[2],
                "Distinct tokens must generate fresh ephemeral X25519 keypairs",
            )
            assertTrue(prepared1.config.isNotBlank() && prepared1Retry.config.isNotBlank())

            // 5. Transition atomically from blackhole lockdown back into live WireGuard (no stopCompletely!)
            assertTrue(tunnel.reconfigure(prepared2.config))
            assertFalse(tunnel.isBlackholeLockdownActive())
            assertFalse(engine.events.contains("stopCompletely"))

            // 6. Fail-closed: if control-plane host has NO cached IP during lockdown, refuse without DNS
            val uncachedApi = ControlApi(
                base = "http://uncached.killswitch.invalid:$port",
                addressCache = addressCache,
                protectSocketProvider = { { _ -> true } },
                isKillSwitchLockdownActive = { true },
            )
            assertEquals(0, uncachedApi.post("/v1/tokens/grant", "{}").status)
            assertEquals(0, dnsInvocations.get())
        } finally {
            running.set(false)
            runCatching { serverSocket.close() }
            serverThread.join(1_000L)
        }
    }

    private fun readHttpLine(input: BufferedInputStream): String? {
        val sb = StringBuilder()
        var prev = -1
        while (true) {
            val ch = input.read()
            if (ch < 0) return if (sb.isEmpty()) null else sb.toString()
            if (ch == '\n'.code) {
                if (prev == '\r'.code && sb.isNotEmpty()) sb.setLength(sb.length - 1)
                return sb.toString()
            }
            sb.append(ch.toChar())
            prev = ch
        }
    }

    @Test
    fun wireGuardUapiParserExtractsStatsWithoutRetainingPeerEndpoints() {
        val uapi = """
            private_key=deadbeef
            public_key=abcd
            endpoint=203.0.113.9:51820
            rx_bytes=1048576
            tx_bytes=524288
            last_handshake_time_sec=1760000500
        """.trimIndent()
        val parsed = WireGuardUapiParser.parseStats(uapi)
        assertEquals(1_048_576L, parsed?.rxBytes)
        assertEquals(524_288L, parsed?.txBytes)
        assertEquals(1_760_000_500_000L, parsed?.latestHandshakeEpochMs)
    }

    @Test
    fun wireGuardSessionClientSurfaces409TokenInUseAsTokenExpiredImmediatelyWithoutWastingRetries() {
        val requests = AtomicInteger(0)
        val serverSocket = ServerSocket(0, 16, InetAddress.getByName("127.0.0.1"))
        val port = serverSocket.localPort
        val running = AtomicBoolean(true)
        val serverThread = Thread {
            while (running.get()) {
                val client = runCatching { serverSocket.accept() }.getOrNull() ?: break
                client.use { sock ->
                    val input = BufferedInputStream(sock.getInputStream())
                    var contentLength = 0
                    while (true) {
                        val line = readHttpLine(input) ?: break
                        if (line.isEmpty()) break
                        if (line.startsWith("Content-Length:", ignoreCase = true)) {
                            contentLength = line.substringAfter(':').trim().toIntOrNull() ?: 0
                        }
                    }
                    if (contentLength > 0) input.readNBytes(contentLength)
                    requests.incrementAndGet()
                    val body = """{"error":"token_in_use"}""".toByteArray(StandardCharsets.UTF_8)
                    val resp = "HTTP/1.1 409 Conflict\r\nContent-Type: application/json\r\nContent-Length: ${body.size}\r\nConnection: close\r\n\r\n"
                    sock.getOutputStream().apply {
                        write(resp.toByteArray(StandardCharsets.ISO_8859_1))
                        write(body)
                        flush()
                    }
                }
            }
        }.apply { isDaemon = true; start() }

        try {
            val serverJson = buildJsonObject { put("agentUrl", "http://127.0.0.1:$port") }
            val held = HeldToken("prep", "sig", "info", wgPrivate = KeyPair().privateKey.toBase64(), expiresAtMs = System.currentTimeMillis() + 3_600_000L)
            var thrown: ConnectionFailure? = null
            try {
                WireGuardSessionClient.requestTunnel(
                    server = serverJson,
                    held = held,
                    requireHttps = false,
                    protectSocketProvider = { null },
                    isKillSwitchLockdownActive = { false },
                )
            } catch (err: ConnectionFailure) {
                thrown = err
            }
            assertNotNull(thrown)
            assertEquals(ConnectionFailureReason.TOKEN_EXPIRED, thrown.reason)
            assertEquals(1, requests.get(), "409 token_in_use must immediately signal TOKEN_EXPIRED without retrying dead token")
        } finally {
            running.set(false)
            runCatching { serverSocket.close() }
            serverThread.join(1_000L)
        }
    }
}
