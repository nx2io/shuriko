package dev.shuriko.vpn.feature.home.domain

import com.wireguard.crypto.KeyPair
import dev.shuriko.vpn.app.model.AppUiState
import dev.shuriko.vpn.connect.ConnectStep
import dev.shuriko.vpn.core.network.HeldToken
import dev.shuriko.vpn.core.tunnel.ConnectionPhase
import dev.shuriko.vpn.core.tunnel.VpnConnectionController
import dev.shuriko.vpn.feature.servers.model.ServersListState
import dev.shuriko.vpn.feature.settings.model.DnsServerOption
import dev.shuriko.vpn.feature.settings.model.LocalNetworkOption
import dev.shuriko.vpn.feature.settings.model.SplitTunnelingMode
import dev.shuriko.vpn.testutil.AndroidTestFixtures.sampleAndroidServerNode
import dev.shuriko.vpn.testutil.AndroidTestFixtures.sampleHeldToken
import dev.shuriko.vpn.testutil.AndroidTestFixtures.signBlindedMessageWithTestKey
import dev.shuriko.vpn.testutil.AndroidTestFixtures.testRsaPublicKeyPem
import dev.shuriko.vpn.testutil.AndroidTestFixtures.waitUntil
import dev.shuriko.vpn.testutil.FakeControlApiServer
import dev.shuriko.vpn.testutil.RecordingTunnelDriver
import dev.shuriko.vpn.protocol.SessionResumeState
import dev.shuriko.vpn.protocol.VpnProtocol
import dev.shuriko.vpn.token.BlindTokenTier
import dev.shuriko.vpn.token.SpareTokenPool
import dev.shuriko.vpn.token.UnusedBlindToken
import dev.shuriko.vpn.core.json.parseJsonObject
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.serialization.json.jsonPrimitive
import java.util.Base64
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class TunnelSessionUseCaseTest {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Unconfined)

    @AfterTest
    fun tearDown() {
        TunnelSessionUseCase.activeResumeState = null
        TunnelSessionUseCase.closedSessionToken = null
        scope.cancel()
    }

    @Test
    fun freshTokenStepReplacesAHeldConnectToken() {
        assertEquals(
            ConnectStep.REFRESH_FREE,
            stepForcingFreshToken(ConnectStep.CONNECT, forceFreshToken = true, plan = "free"),
        )
        assertEquals(
            ConnectStep.REFRESH_PAID,
            stepForcingFreshToken(ConnectStep.CONNECT, forceFreshToken = true, plan = "paid"),
        )
        assertEquals(
            ConnectStep.CONNECT,
            stepForcingFreshToken(ConnectStep.CONNECT, forceFreshToken = false, plan = "free"),
        )
        assertEquals(
            ConnectStep.QUOTA_EXCEEDED,
            stepForcingFreshToken(ConnectStep.QUOTA_EXCEEDED, forceFreshToken = true, plan = "free"),
        )
    }

    @Test
    fun evaluateConnectStepHandlesQuotaExceededAndMissingPreparedMaterial() {
        val now = 1_800_000_000_000L
        val useCase = TunnelSessionUseCase(FakeControlApiServer { 200 to "{}" }.use { it.createControlApi() }, "dev.shuriko.vpn.dev")

        assertEquals(
            ConnectStep.QUOTA_EXCEEDED,
            useCase.evaluateConnectStep("free", quotaExceeded = true, held = sampleHeldToken(), nowMs = now),
        )
        // Paid plan ignores quotaExceeded
        assertEquals(
            ConnectStep.CONNECT,
            useCase.evaluateConnectStep("paid", quotaExceeded = true, held = sampleHeldToken(expiresAtMs = now + 3_600_000L), nowMs = now),
        )
        // Missing prepared material forces refresh even when expiresAtMs is in the future
        assertEquals(
            ConnectStep.REFRESH_FREE,
            useCase.evaluateConnectStep("free", quotaExceeded = false, held = HeldToken(null, null, null, null, now + 3_600_000L), nowMs = now),
        )
        assertEquals(
            ConnectStep.REFRESH_PAID,
            useCase.evaluateConnectStep("paid", quotaExceeded = false, held = HeldToken(null, null, null, null, now + 3_600_000L), nowMs = now),
        )
    }

    @Test
    fun prepareConnectionPopsSpareTokenConnectsAndHotReconfiguresLiveTunnel() {
        val peerPub = KeyPair().publicKey.toBase64()
        val expSec = (System.currentTimeMillis() / 1000L) + 3600L

        FakeControlApiServer { req ->
            when (req.path) {
                "/v1/session" -> 200 to """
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
                else -> 404 to "{}"
            }
        }.use { server ->
            val api = server.createControlApi()
            val useCase = TunnelSessionUseCase(api, "dev.shuriko.vpn.dev")
            val driver = RecordingTunnelDriver()
            val connection = VpnConnectionController(driver, scope, Dispatchers.Unconfined)

            val node = sampleAndroidServerNode(id = "us-1", agentUrl = server.baseUrl)
            val uiState = AppUiState(
                plan = "free",
                serversState = ServersListState.Success(listOf(node)),
                selectedServer = node,
                autoSelectServer = true,
                splitTunnelingMode = SplitTunnelingMode.INCLUDE,
                includedApps = setOf("dev.shuriko.vpn.dev", "org.mozilla.firefox"),
                dnsServer = DnsServerOption.CLOUDFLARE,
                localNetwork = LocalNetworkOption.REACHABLE,
            )

            val sparePool = SpareTokenPool(
                listOf(
                    UnusedBlindToken(
                        prepared = "spare-prep",
                        signature = "spare-sig",
                        info = Base64.getEncoder().encodeToString("""{"exp":$expSec,"kid":"k1","tier":"free_16m","v":2}""".toByteArray()),
                        expiresAtMs = expSec * 1000L,
                    ),
                ),
            )
            var persistedPoolSaves = 0
            val held = HeldToken(null, null, null, null, null)

            useCase.prepareConnection(
                connection = connection,
                effectiveStep = ConnectStep.REFRESH_FREE,
                initialServer = node,
                held = held,
                currentStateProvider = { uiState },
                onPersistHeldToken = { held.replace(it) },
                onSessionExpired = { false },
                onQuotaExceeded = {},
                onServerSelected = {},
                onMeasureMissingPings = {},
                spareTokenPool = sparePool,
                onPersistSpareTokenPool = { persistedPoolSaves++ },
            )
            connection.permissionResult(true)
            waitUntil { connection.state.value.phase == ConnectionPhase.ACTIVE }

            assertEquals(ConnectionPhase.ACTIVE, connection.state.value.phase)
            assertEquals(1, persistedPoolSaves)
            assertEquals(0, sparePool.snapshot().size)
            assertTrue(driver.config!!.contains("IncludedApplications = org.mozilla.firefox"))
            assertFalse(driver.config!!.contains("dev.shuriko.vpn.dev"))
            assertTrue(driver.config!!.contains("DNS = 1.1.1.1"))

            // Hot-reconfigure DNS to Quad9 while active
            useCase.reconfigureTunnelIfActive(
                connection = connection,
                snapshot = uiState.copy(dnsServer = DnsServerOption.QUAD9),
            )
            assertEquals(1, driver.reconfigures)
            assertTrue(driver.config!!.contains("DNS = 9.9.9.9"))
        }
    }

    @Test
    fun prepareConnectionRecoversFromRejectedHeldTokenByMintingFreshToken() {
        val peerPub = KeyPair().publicKey.toBase64()
        val expSec = (System.currentTimeMillis() / 1000L) + 3600L
        val infoJson = """{"exp":$expSec,"kid":"k1","tier":"free_16m","v":2}"""
        val infoBytes = infoJson.toByteArray(Charsets.UTF_8)
        val infoB64 = Base64.getEncoder().encodeToString(infoBytes)
        val pubPem = testRsaPublicKeyPem()

        FakeControlApiServer { req ->
            when (req.path) {
                "/v1/session" -> {
                    if (req.body.contains("stale-prep")) {
                        409 to """{"error":"token_spent"}"""
                    } else {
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
                    }
                }
                "/v1/tokens/grant" -> 200 to """{"grantId":"g-1","info":"$infoB64","publicKey":"${pubPem.replace("\n", "\\n")}","kid":"k1"}"""
                "/v1/tokens/sign" -> {
                    val blinded = Base64.getDecoder().decode(parseJsonObject(req.body)["blindedMsg"]!!.jsonPrimitive.content)
                    val sig = signBlindedMessageWithTestKey(blinded, infoBytes)
                    200 to """{"blindSig":"${Base64.getEncoder().encodeToString(sig)}"}"""
                }
                else -> 404 to "{}"
            }
        }.use { server ->
            val api = server.createControlApi()
            val useCase = TunnelSessionUseCase(api, "dev.shuriko.vpn.dev")
            val driver = RecordingTunnelDriver()
            val connection = VpnConnectionController(driver, scope, Dispatchers.Unconfined)
            val node = sampleAndroidServerNode(id = "us-1", agentUrl = server.baseUrl)
            val held = sampleHeldToken(prepared = "stale-prep", expiresAtMs = expSec * 1000L)

            useCase.prepareConnection(
                connection = connection,
                effectiveStep = ConnectStep.CONNECT,
                initialServer = node,
                held = held,
                currentStateProvider = {
                    AppUiState(serversState = ServersListState.Success(listOf(node)), selectedServer = node)
                },
                onPersistHeldToken = { held.replace(it) },
                onSessionExpired = { false },
                onQuotaExceeded = {},
                onServerSelected = {},
                onMeasureMissingPings = {},
            )
            connection.permissionResult(true)
            waitUntil { connection.state.value.phase == ConnectionPhase.ACTIVE }

            assertEquals(ConnectionPhase.ACTIVE, connection.state.value.phase)
            assertTrue(server.requests.any { it.path == "/v1/tokens/grant" })
            assertTrue(server.requests.any { it.path == "/v1/tokens/sign" })
        }
    }

    @Test
    fun disconnectClosesTheWireGuardSessionAndTheNextConnectUsesANewToken() {
        val peerPub = KeyPair().publicKey.toBase64()
        val expSec = (System.currentTimeMillis() / 1000L) + 3600L
        val infoBytes = """{"exp":$expSec,"kid":"k1","tier":"free_16m","v":2}""".toByteArray(Charsets.UTF_8)
        val infoB64 = Base64.getEncoder().encodeToString(infoBytes)
        val pubPem = testRsaPublicKeyPem()

        FakeControlApiServer { req ->
            when (req.path) {
                "/v1/session" -> 200 to if (req.method == "DELETE") """{"ok":true}""" else """
                    {
                      "address": "10.8.0.2/32",
                      "dns": "10.8.0.1",
                      "serverPublicKey": "$peerPub",
                      "endpoint": "198.51.100.10:51820",
                      "allowedIps": ["0.0.0.0/0", "::/0"],
                      "persistentKeepalive": 25,
                      "expiresAt": $expSec,
                      "sessionSecret": "secret-for-close-0123456789"
                    }
                """.trimIndent()
                "/v1/tokens/grant" -> 200 to """{"grantId":"g-1","info":"$infoB64","publicKey":"${pubPem.replace("\n", "\\n")}","kid":"k1"}"""
                "/v1/tokens/sign" -> {
                    val blinded = Base64.getDecoder().decode(parseJsonObject(req.body)["blindedMsg"]!!.jsonPrimitive.content)
                    val sig = signBlindedMessageWithTestKey(blinded, infoBytes)
                    200 to """{"blindSig":"${Base64.getEncoder().encodeToString(sig)}"}"""
                }
                else -> 404 to "{}"
            }
        }.use { server ->
            val useCase = TunnelSessionUseCase(server.createControlApi(), "dev.shuriko.vpn.dev")
            val connection = VpnConnectionController(RecordingTunnelDriver(), scope, Dispatchers.Unconfined)
            val node = sampleAndroidServerNode(id = "us-1", agentUrl = server.baseUrl)
            val held = sampleHeldToken(prepared = "first-prep", expiresAtMs = expSec * 1000L)
            fun connect() {
                useCase.prepareConnection(
                    connection = connection,
                    effectiveStep = ConnectStep.CONNECT,
                    initialServer = node,
                    held = held,
                    currentStateProvider = {
                        AppUiState(serversState = ServersListState.Success(listOf(node)), selectedServer = node)
                    },
                    onPersistHeldToken = { held.replace(it) },
                    onSessionExpired = { false },
                    onQuotaExceeded = {},
                    onServerSelected = {},
                    onMeasureMissingPings = {},
                )
                connection.permissionResult(true)
                waitUntil { connection.state.value.phase == ConnectionPhase.ACTIVE }
            }

            connect()
            connection.disconnect()
            waitUntil { connection.state.value.phase == ConnectionPhase.IDLE }

            val closed = server.requests.single { it.method == "DELETE" }
            assertEquals("/v1/session", closed.path)
            assertEquals("secret-for-close-0123456789", parseJsonObject(closed.body)["sessionSecret"]!!.jsonPrimitive.content)

            connect()
            val opened = server.requests.filter { it.method == "POST" && it.path == "/v1/session" }
            assertEquals(2, opened.size)
            assertTrue(opened[0].body.contains("first-prep"))
            assertFalse(opened[1].body.contains("first-prep"))
        }
    }

    @Test
    fun disconnectClosesAResumedSessionAndClearsTheResumeState() {
        val peerPub = KeyPair().publicKey.toBase64()
        val nowMs = System.currentTimeMillis()
        val expSec = (nowMs / 1000L) + 3600L

        FakeControlApiServer { req ->
            when (req.path) {
                "/v1/session/resume" -> 200 to """
                    {
                      "protocol": "wireguard",
                      "address": "10.8.0.2/32",
                      "dns": "10.8.0.1",
                      "serverPublicKey": "$peerPub",
                      "endpoint": "198.51.100.10:51820",
                      "allowedIps": ["0.0.0.0/0", "::/0"],
                      "persistentKeepalive": 25,
                      "expiresAt": $expSec,
                      "sessionSecret": "resumed-secret-0123456789"
                    }
                """.trimIndent()
                "/v1/session" -> 200 to """{"ok":true}"""
                else -> 404 to "{}"
            }
        }.use { server ->
            TunnelSessionUseCase.activeResumeState = SessionResumeState(
                nodeId = "us-1",
                agentUrl = server.baseUrl,
                sessionSecret = "resumed-secret-0123456789",
                activeProtocol = VpnProtocol.WIREGUARD,
                tier = BlindTokenTier.FREE_16M,
                createdAtMs = nowMs,
                lastActiveAtMs = nowMs,
                expiresAtMs = expSec * 1000L,
            )
            val useCase = TunnelSessionUseCase(server.createControlApi(), "dev.shuriko.vpn.dev")
            val connection = VpnConnectionController(RecordingTunnelDriver(), scope, Dispatchers.Unconfined)
            val node = sampleAndroidServerNode(id = "us-1", agentUrl = server.baseUrl)
            useCase.prepareConnection(
                connection = connection,
                effectiveStep = ConnectStep.CONNECT,
                initialServer = node,
                held = sampleHeldToken(expiresAtMs = expSec * 1000L),
                currentStateProvider = {
                    AppUiState(serversState = ServersListState.Success(listOf(node)), selectedServer = node)
                },
                onPersistHeldToken = {},
                onSessionExpired = { false },
                onQuotaExceeded = {},
                onServerSelected = {},
                onMeasureMissingPings = {},
            )
            connection.permissionResult(true)
            waitUntil { connection.state.value.phase == ConnectionPhase.ACTIVE }

            connection.disconnect()
            waitUntil { connection.state.value.phase == ConnectionPhase.IDLE }

            val closed = server.requests.single { it.method == "DELETE" }
            assertTrue(closed.body.contains("resumed-secret-0123456789"))
            assertNull(TunnelSessionUseCase.activeResumeState)
        }
    }
}
