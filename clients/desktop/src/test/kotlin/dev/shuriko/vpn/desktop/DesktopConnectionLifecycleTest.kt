package dev.shuriko.vpn.desktop

import com.sun.net.httpserver.HttpServer
import dev.shuriko.vpn.connect.TargetOs
import dev.shuriko.vpn.connect.WgKeyPair
import dev.shuriko.vpn.connect.parseWireGuardConfig
import dev.shuriko.vpn.desktop.app.model.DesktopAppUiState
import dev.shuriko.vpn.desktop.app.model.DesktopConnectionPhase
import dev.shuriko.vpn.desktop.app.model.DesktopFailureReason
import dev.shuriko.vpn.desktop.app.model.DesktopServerNode
import dev.shuriko.vpn.desktop.core.DesktopVpnClient
import dev.shuriko.vpn.desktop.core.platform.DesktopPreferencesStore
import dev.shuriko.vpn.desktop.core.platform.DesktopTunnelDriver
import dev.shuriko.vpn.desktop.core.storage.DesktopSettingsStore
import dev.shuriko.vpn.desktop.feature.home.logic.DesktopConnectionCoordinator
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.runBlocking
import java.net.InetSocketAddress
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class DesktopConnectionLifecycleTest {

    private class InMemoryPreferencesStore : DesktopPreferencesStore {
        private val map = LinkedHashMap<String, String>()
        override fun getString(key: String, default: String?): String? = map[key] ?: default
        override fun putString(key: String, value: String) { map[key] = value }
        override fun getBoolean(key: String, default: Boolean): Boolean = map[key]?.toBooleanStrictOrNull() ?: default
        override fun putBoolean(key: String, value: Boolean) { map[key] = value.toString() }
        override fun getLong(key: String, default: Long): Long = map[key]?.toLongOrNull() ?: default
        override fun putLong(key: String, value: Long) { map[key] = value.toString() }
        override fun remove(key: String) { map.remove(key) }
    }

    private class FakeTunnelDriver(
        override val hostOs: TargetOs = TargetOs.LINUX,
        var initiallyActive: Boolean = false,
    ) : DesktopTunnelDriver {
        val events = CopyOnWriteArrayList<String>()

        @Volatile
        var active: Boolean = initiallyActive

        @Volatile
        var stopSucceeds: Boolean = true

        @Volatile
        var reconfigureSucceeds: Boolean = true

        @Volatile
        var startDelayMs: Long = 0L

        @Volatile
        var lastConfigText: String? = null

        override fun isWireGuardInstalled(): Boolean = true

        override fun isTunnelActive(): Boolean = active

        override fun start(configText: String): Boolean {
            events += "start"
            lastConfigText = configText
            if (startDelayMs > 0L) Thread.sleep(startDelayMs)
            active = true
            return true
        }

        override fun reconfigure(configText: String): Boolean {
            events += "reconfigure"
            lastConfigText = configText
            if (!reconfigureSucceeds) {
                active = false
                return false
            }
            active = true
            return true
        }

        override fun stop(): Boolean {
            events += "stop"
            if (!stopSucceeds) return false
            active = false
            return true
        }

        override fun cleanupOrphanedTunnel(): Boolean {
            events += "cleanup"
            if (!active) return false
            return stop()
        }

        override fun trafficTotals(): Pair<Long, Long>? = if (active) 2048L to 1024L else null
    }

    private fun startStubNodeAgent(): Pair<HttpServer, String> {
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/v1/session") { exchange ->
            val body = """{"address":"10.8.0.2/32","dns":"10.8.0.1","serverPublicKey":"c2VydmVyUHVibGljS2V5MTIzNDU2Nzg5MDEyMzQ1Njc4OTA=","endpoint":"198.51.100.1:51820"}"""
            val bytes = body.toByteArray()
            exchange.sendResponseHeaders(200, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
        return server to "http://127.0.0.1:${server.address.port}"
    }

    private data class TestRig(
        val coordinator: DesktopConnectionCoordinator,
        val uiState: MutableStateFlow<DesktopAppUiState>,
        val settingsStore: DesktopSettingsStore,
        val scope: CoroutineScope,
    )

    private fun buildTestRig(
        agentUrl: String,
        driver: FakeTunnelDriver,
        tokenExpiresAtMs: Long = System.currentTimeMillis() + 3_600_000L,
        pollIntervalMs: Long = 40L,
    ): TestRig {
        val prefs = InMemoryPreferencesStore()
        val settingsStore = DesktopSettingsStore(prefs)
        settingsStore.vpnDisclosureAccepted = true
        settingsStore.plan = "paid"
        val wgKeys = WgKeyPair.generate()
        settingsStore.saveCachedBlindToken(
            prepared = "cHJlcGFyZWQ=",
            signature = "c2lnbmF0dXJl",
            info = "aW5mbw==",
            wgPrivateKey = wgKeys.privateKeyBase64,
            expiresAtMs = tokenExpiresAtMs,
        )
        val client = DesktopVpnClient(
            apiBase = agentUrl,
            settingsStore = settingsStore,
            tunnelDriver = driver,
        )
        val node = DesktopServerNode(
            id = "jp-tyo-1",
            region = "tokyo",
            country = "JP",
            endpoint = "198.51.100.1:51820",
            publicKey = "pub",
            load = 10,
            freeTier = true,
            agentUrl = agentUrl,
        )
        val uiState = MutableStateFlow(
            DesktopAppUiState(
                plan = "paid",
                servers = listOf(node),
                selectedServerId = node.id,
            ),
        )
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
        val coordinator = DesktopConnectionCoordinator(
            client = client,
            uiState = uiState,
            showDisconnectConfirmFlag = MutableStateFlow(false),
            scope = scope,
            ioDispatcher = Dispatchers.IO,
            resolveEffectiveSelectedServer = { node },
            telemetryPollIntervalMs = pollIntervalMs,
        )
        return TestRig(coordinator, uiState, settingsStore, scope)
    }

    private suspend fun awaitCondition(timeoutMs: Long = 3_000L, predicate: () -> Boolean) {
        val deadline = System.currentTimeMillis() + timeoutMs
        while (System.currentTimeMillis() < deadline) {
            if (predicate()) return
            delay(15L)
        }
        assertTrue(predicate(), "Condition was not met within ${timeoutMs}ms")
    }

    @Test
    fun serverSwitchTearsDownExistingTunnelBeforeStartingNewNode() = runBlocking {
        val (server, agentUrl) = startStubNodeAgent()
        val driver = FakeTunnelDriver()
        val (coordinator, uiState, _, scope) = buildTestRig(agentUrl, driver)
        try {
            val serverA = uiState.value.servers.first()
            val serverB = serverA.copy(id = "de-fra-1", region = "frankfurt", country = "DE")

            coordinator.connectToServer(serverA)
            awaitCondition { uiState.value.connectionPhase == DesktopConnectionPhase.ACTIVE }

            coordinator.connectToServer(serverB)
            awaitCondition {
                uiState.value.selectedServerId == serverB.id &&
                    uiState.value.connectionPhase == DesktopConnectionPhase.ACTIVE &&
                    driver.events.count { it == "start" } == 2
            }

            assertEquals(listOf("start", "stop", "start"), driver.events.toList())
        } finally {
            scope.cancel()
            server.stop(0)
        }
    }

    @Test
    fun cancelMidConnectRollsBackJustStartedTunnelAndEndsIdle() = runBlocking {
        val (server, agentUrl) = startStubNodeAgent()
        val driver = FakeTunnelDriver().apply { startDelayMs = 150L }
        val (coordinator, uiState, _, scope) = buildTestRig(agentUrl, driver)
        try {
            coordinator.quickConnect()
            delay(40L)
            coordinator.cancelConnect()

            awaitCondition { uiState.value.connectionPhase == DesktopConnectionPhase.IDLE }
            assertEquals(false, driver.active)
            assertTrue(driver.events.contains("stop"))
        } finally {
            scope.cancel()
            server.stop(0)
        }
    }

    @Test
    fun failedDisconnectWhileInterfaceStaysActiveKeepsUiActiveWithError() = runBlocking {
        val (server, agentUrl) = startStubNodeAgent()
        val driver = FakeTunnelDriver()
        val (coordinator, uiState, _, scope) = buildTestRig(agentUrl, driver)
        try {
            coordinator.quickConnect()
            awaitCondition { uiState.value.connectionPhase == DesktopConnectionPhase.ACTIVE }

            driver.stopSucceeds = false
            coordinator.disconnect()

            awaitCondition {
                uiState.value.connectionPhase == DesktopConnectionPhase.ACTIVE &&
                    uiState.value.failureReason == DesktopFailureReason.TUNNEL_START_FAILED
            }
            assertTrue(driver.active)
        } finally {
            scope.cancel()
            server.stop(0)
        }
    }

    @Test
    fun externalTunnelDropTransitionsOutOfActiveAfterThreeFailedProbes() = runBlocking {
        val (server, agentUrl) = startStubNodeAgent()
        val driver = FakeTunnelDriver()
        val (coordinator, uiState, _, scope) = buildTestRig(agentUrl, driver, pollIntervalMs = 25L)
        try {
            coordinator.quickConnect()
            awaitCondition { uiState.value.connectionPhase == DesktopConnectionPhase.ACTIVE }

            // Simulate OS / sleep killing the WireGuard interface externally
            driver.active = false
            awaitCondition { uiState.value.connectionPhase == DesktopConnectionPhase.ERROR }
            assertEquals(DesktopFailureReason.TUNNEL_START_FAILED, uiState.value.failureReason)
        } finally {
            scope.cancel()
            server.stop(0)
        }
    }

    @Test
    fun tokenExpiryPreservesTokenExpiredErrorStateAfterDisconnect() = runBlocking {
        val (server, agentUrl) = startStubNodeAgent()
        val driver = FakeTunnelDriver()
        val (coordinator, uiState, settingsStore, scope) = buildTestRig(
            agentUrl = agentUrl,
            driver = driver,
            pollIntervalMs = 25L,
        )
        try {
            coordinator.quickConnect()
            awaitCondition { uiState.value.connectionPhase == DesktopConnectionPhase.ACTIVE }

            // Expire the cached blind token while active
            val cached = settingsStore.readCachedBlindToken()!!
            settingsStore.saveCachedBlindToken(
                prepared = cached.prepared,
                signature = cached.signature,
                info = cached.info,
                wgPrivateKey = cached.wgPrivateKey,
                expiresAtMs = System.currentTimeMillis() - 1_000L,
            )

            awaitCondition { uiState.value.connectionPhase == DesktopConnectionPhase.ERROR }
            delay(80L) // ensure no async disconnect clobbers ERROR back to IDLE
            assertEquals(DesktopConnectionPhase.ERROR, uiState.value.connectionPhase)
            assertEquals(DesktopFailureReason.TOKEN_EXPIRED, uiState.value.failureReason)
            assertEquals(false, driver.active)
        } finally {
            scope.cancel()
            server.stop(0)
        }
    }

    @Test
    fun failedLiveReconfigureTransitionsToErrorAndStartupCleansOrphan() = runBlocking {
        val (server, agentUrl) = startStubNodeAgent()
        val driver = FakeTunnelDriver(initiallyActive = true)
        val (coordinator, uiState, _, scope) = buildTestRig(agentUrl, driver)
        try {
            coordinator.reconcileStartupOrphan()
            awaitCondition { !driver.active }
            assertTrue(driver.events.contains("cleanup"))

            coordinator.quickConnect()
            awaitCondition { uiState.value.connectionPhase == DesktopConnectionPhase.ACTIVE }

            driver.reconfigureSucceeds = false
            coordinator.reconfigureActiveTunnel()
            awaitCondition { uiState.value.connectionPhase == DesktopConnectionPhase.ERROR }
            assertEquals(DesktopFailureReason.TUNNEL_START_FAILED, uiState.value.failureReason)
        } finally {
            scope.cancel()
            server.stop(0)
        }
    }

    @Test
    fun desktopTunnelConfigAvoidsWgQuickRoutingLoopAndPreservesNodeDns() = runBlocking {
        val (server, agentUrl) = startStubNodeAgent()
        try {
            // Linux and macOS must emit 0.0.0.0/0, ::/0 even with default lanBypass=true
            for (os in listOf(TargetOs.LINUX, TargetOs.MACOS)) {
                val driver = FakeTunnelDriver(hostOs = os)
                val (coordinator, uiState, settingsStore, scope) = buildTestRig(agentUrl, driver)
                try {
                    assertTrue(settingsStore.lanBypass, "Default localNetworkOption should have lanBypass enabled")
                    coordinator.quickConnect()
                    awaitCondition { uiState.value.connectionPhase == DesktopConnectionPhase.ACTIVE }
                    val parsed = parseWireGuardConfig(requireNotNull(driver.lastConfigText))
                    assertEquals(listOf("0.0.0.0/0", "::/0"), parsed.primaryPeer.allowedIps)
                    assertEquals(listOf("10.8.0.1"), parsed.interfaceSection.dnsServers)
                } finally {
                    scope.cancel()
                }
            }

            // Windows uses split LAN bypass + explicit 10.8.0.1/32 for Node Unbound DNS
            val winDriver = FakeTunnelDriver(hostOs = TargetOs.WINDOWS)
            val (winCoordinator, winUiState, _, winScope) = buildTestRig(agentUrl, winDriver)
            try {
                winCoordinator.quickConnect()
                awaitCondition { winUiState.value.connectionPhase == DesktopConnectionPhase.ACTIVE }
                val parsed = parseWireGuardConfig(requireNotNull(winDriver.lastConfigText))
                assertTrue(parsed.primaryPeer.allowedIps.contains("10.8.0.1/32"))
            } finally {
                winScope.cancel()
            }
        } finally {
            server.stop(0)
        }
    }

    @Test
    fun offlinePendingQuotaQueueIsolatesAccountsAndPrunesStaleMonths() {
        val prefs = InMemoryPreferencesStore()
        val settings = DesktopSettingsStore(prefs)
        val currentMonth = java.time.Instant.now().atOffset(java.time.ZoneOffset.UTC)
            .let { "%04d-%02d".format(it.year, it.monthValue) }

        // Seed a stale month entry alongside valid current-month entries
        prefs.putString("pendingQuotaQueue", "alice@example.com|2020-01=999999")

        settings.addOfflinePendingQuotaBytes("Alice@Example.com", 400_000L)
        settings.addOfflinePendingQuotaBytes("alice@example.com", 100_000L)
        settings.addOfflinePendingQuotaBytes("guest", 250_000L)

        assertEquals(500_000L, settings.peekOfflinePendingQuotaBytes("alice@example.com"))
        assertEquals(250_000L, settings.peekOfflinePendingQuotaBytes("guest"))
        assertEquals(0L, settings.peekOfflinePendingQuotaBytes("bob@example.com"))
        // Stale month should have been pruned
        val rawStored = prefs.getString("pendingQuotaQueue", "") ?: ""
        assertTrue(!rawStored.contains("2020-01"), "Stale month should be pruned: $rawStored")
        assertTrue(rawStored.contains("alice@example.com|$currentMonth=500000"))

        settings.subtractOfflinePendingQuotaBytes("alice@example.com", 200_000L)
        assertEquals(300_000L, settings.peekOfflinePendingQuotaBytes("alice@example.com"))

        settings.clearOfflinePendingQuotaBytes("alice@example.com")
        assertEquals(0L, settings.peekOfflinePendingQuotaBytes("alice@example.com"))
        assertEquals(250_000L, settings.peekOfflinePendingQuotaBytes("guest"))
    }

    @Test
    fun logoutFlushesFinalDeltaBeforeDisconnectAndAlwaysCallsDeleteSessionsForGuests() = runBlocking {
        val recordedCalls = CopyOnWriteArrayList<String>()
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/v1/quota/report") { exchange ->
            val reqBody = exchange.requestBody.bufferedReader().readText()
            recordedCalls += "POST /v1/quota/report:$reqBody"
            val body = """{"month":"2026-10","usedBytes":500000,"limitBytes":2147483648,"remainingBytes":2146983648,"resetsAt":1800000000000,"exceeded":false,"unlimited":false}"""
            val bytes = body.toByteArray()
            exchange.sendResponseHeaders(200, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.createContext("/v1/sessions") { exchange ->
            val reqBody = exchange.requestBody.bufferedReader().readText()
            recordedCalls += "${exchange.requestMethod} /v1/sessions:$reqBody"
            val body = """{"ok":true}"""
            val bytes = body.toByteArray()
            exchange.sendResponseHeaders(200, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.createContext("/v1/account") { exchange ->
            recordedCalls += "${exchange.requestMethod} /v1/account"
            val bytes = """{"ok":true}""".toByteArray()
            exchange.sendResponseHeaders(200, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
        val apiUrl = "http://127.0.0.1:${server.address.port}"
        try {
            val prefs = InMemoryPreferencesStore()
            val settingsStore = DesktopSettingsStore(prefs)
            settingsStore.sessionToken = "guest-session-token"
            settingsStore.isGuest = true
            settingsStore.plan = "free"
            val driver = FakeTunnelDriver(initiallyActive = true)
            val client = DesktopVpnClient(
                apiBase = apiUrl,
                settingsStore = settingsStore,
                tunnelDriver = driver,
            )

            // Even for guests, logout must revoke only the session and pass finalDeltaBytes
            client.logout(finalDeltaBytes = 123_456L)

            assertTrue(
                recordedCalls.any { it.startsWith("DELETE /v1/sessions:") && it.contains("123456") },
                "Expected DELETE /v1/sessions with deltaBytes, got: $recordedCalls",
            )
            assertTrue(
                recordedCalls.none { it.contains("/v1/account") },
                "Guest logout must never call DELETE /v1/account, got: $recordedCalls",
            )
            assertEquals(null, settingsStore.sessionToken)
            assertEquals(0L, settingsStore.peekOfflinePendingQuotaBytes("guest"))
        } finally {
            server.stop(0)
        }
    }
}

