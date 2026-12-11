package dev.shuriko.vpn.desktop

import com.sun.net.httpserver.HttpServer
import dev.shuriko.vpn.connect.BillingInterval
import dev.shuriko.vpn.connect.TargetOs
import dev.shuriko.vpn.desktop.app.model.DesktopAppUiState
import dev.shuriko.vpn.desktop.app.model.DesktopProPlansState
import dev.shuriko.vpn.desktop.app.model.DesktopScreen
import dev.shuriko.vpn.desktop.core.DesktopVpnClient
import dev.shuriko.vpn.desktop.core.platform.DesktopPreferencesStore
import dev.shuriko.vpn.desktop.core.platform.DesktopSystemBridge
import dev.shuriko.vpn.desktop.core.platform.DesktopTunnelDriver
import dev.shuriko.vpn.desktop.core.storage.DesktopSettingsStore
import dev.shuriko.vpn.desktop.feature.pro.logic.DesktopBillingCoordinator
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.runBlocking
import java.net.InetSocketAddress
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicInteger
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

class DesktopWebBillingTest {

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

    private class RecordingSystemBridge : DesktopSystemBridge {
        override val hostOs: TargetOs = TargetOs.LINUX
        val openedUrls = CopyOnWriteArrayList<String>()
        val copiedTexts = CopyOnWriteArrayList<String>()
        override fun isSystemDarkTheme(): Boolean = false
        override fun openUrlInBrowser(url: String): Boolean {
            openedUrls += url
            return true
        }
        override fun copyToClipboard(text: String): Boolean {
            copiedTexts += text
            return true
        }
    }

    private class NoOpTunnelDriver : DesktopTunnelDriver {
        override val hostOs: TargetOs = TargetOs.LINUX
        override fun isWireGuardInstalled(): Boolean = true
        override fun isTunnelActive(): Boolean = false
        override fun start(configText: String): Boolean = true
        override fun reconfigure(configText: String): Boolean = true
        override fun stop(): Boolean = true
        override fun cleanupOrphanedTunnel(): Boolean = false
        override fun trafficTotals(): Pair<Long, Long>? = null
    }

    private suspend fun awaitCondition(timeoutMs: Long = 3_000L, predicate: () -> Boolean) {
        val deadline = System.currentTimeMillis() + timeoutMs
        while (System.currentTimeMillis() < deadline) {
            if (predicate()) return
            delay(15L)
        }
        assertTrue(predicate(), "Condition not met within ${timeoutMs}ms")
    }

    @Test
    fun webBillingLoadsOfferingsLaunchesPurchaseLinkAutoPollsAndOpensPortal() = runBlocking {
        val checkoutBodies = CopyOnWriteArrayList<String>()
        val syncAttempts = AtomicInteger(0)

        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/v1/billing/plans") { exchange ->
            val body = """
                {
                  "available": true,
                  "discountPercent": 40,
                  "freeMonthlyQuotaBytes": 2147483648,
                  "plans": [
                    {"id":"shuriko_web_monthly","packageId":"${'$'}rc_monthly","interval":"month","unitAmount":500,"currency":"usd","formattedPrice":"${'$'}5.00"},
                    {"id":"shuriko_web_yearly","packageId":"${'$'}rc_annual","interval":"year","unitAmount":3600,"currency":"usd","formattedPrice":"${'$'}36.00","equivalentMonthlyFormatted":"${'$'}3.00"}
                  ]
                }
            """.trimIndent()
            val bytes = body.toByteArray()
            exchange.sendResponseHeaders(200, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.createContext("/v1/billing/web/checkout") { exchange ->
            checkoutBodies += exchange.requestBody.bufferedReader().readText()
            val body = """
                {
                  "sessionId": "rcw_test_123",
                  "checkoutUrl": "https://pay.rev.cat/shuriko_token/11111111-1111-4111-8111-111111111111?package_id=%24rc_annual",
                  "provider": "revenuecat_web"
                }
            """.trimIndent()
            val bytes = body.toByteArray()
            exchange.sendResponseHeaders(200, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.createContext("/v1/billing/revenuecat/sync") { exchange ->
            val attempt = syncAttempts.incrementAndGet()
            val body = if (attempt >= 2) {
                """{"plan":"paid","accessExpiresAt":1900000000000,"managementUrl":"https://billing.revenuecat.com/portal/session_xyz"}"""
            } else {
                """{"plan":"free","accessExpiresAt":null}"""
            }
            val bytes = body.toByteArray()
            exchange.sendResponseHeaders(200, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.createContext("/v1/billing/status") { exchange ->
            val paid = syncAttempts.get() >= 2
            val body = if (paid) {
                """{"plan":"paid","accessExpiresAt":1900000000000,"billingAccountToken":"11111111-1111-4111-8111-111111111111","quota":{"month":"2026-10","usedBytes":0,"limitBytes":null,"remainingBytes":null,"resetsAt":1800000000000,"exceeded":false}}"""
            } else {
                """{"plan":"free","accessExpiresAt":null,"billingAccountToken":"11111111-1111-4111-8111-111111111111","quota":{"month":"2026-10","usedBytes":100,"limitBytes":2147483648,"remainingBytes":2147483548,"resetsAt":1800000000000,"exceeded":false}}"""
            }
            val bytes = body.toByteArray()
            exchange.sendResponseHeaders(200, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()

        val apiUrl = "http://127.0.0.1:${server.address.port}"
        val prefs = InMemoryPreferencesStore()
        val settingsStore = DesktopSettingsStore(prefs).apply {
            sessionToken = "test-session-token"
            plan = "free"
        }
        val bridge = RecordingSystemBridge()
        val client = DesktopVpnClient(
            apiBase = apiUrl,
            settingsStore = settingsStore,
            tunnelDriver = NoOpTunnelDriver(),
            systemBridge = bridge,
        )
        val uiState = MutableStateFlow(
            DesktopAppUiState(
                screen = DesktopScreen.PRO,
                plan = "free",
                selectedBillingInterval = BillingInterval.YEARLY,
            ),
        )
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
        val coordinator = DesktopBillingCoordinator(
            client = client,
            uiState = uiState,
            scope = scope,
            ioDispatcher = Dispatchers.IO,
            onEnterHome = {},
            pollIntervalMs = 30L,
            maxPollDurationMs = 5_000L,
        )

        try {
            // 1. Load live RevenueCat Web Billing plans
            coordinator.loadBillingPlans()
            awaitCondition { uiState.value.proPlansState is DesktopProPlansState.Ready }
            val ready = uiState.value.proPlansState as DesktopProPlansState.Ready
            assertEquals("\$rc_annual", ready.catalog.yearly?.packageId)
            assertEquals(40, ready.catalog.discountPercent)

            // 2. Launch Web Purchase Link checkout -> opens browser and starts auto-polling
            coordinator.startWebCheckout()
            awaitCondition { uiState.value.plan == "paid" }

            assertTrue(checkoutBodies.any { it.contains(""""interval":"yearly"""") && it.contains(""""packageId":"${'$'}rc_annual"""") })
            assertEquals(
                "https://pay.rev.cat/shuriko_token/11111111-1111-4111-8111-111111111111?package_id=%24rc_annual",
                bridge.openedUrls.firstOrNull(),
            )
            assertFalse(uiState.value.proPolling)
            assertEquals("pro_msg_revenuecat_verified", uiState.value.proMessage)
            assertEquals("https://billing.revenuecat.com/portal/session_xyz", uiState.value.proManagementUrl)
            assertTrue(syncAttempts.get() >= 2)

            // 3. Open Manage Subscription portal in browser
            coordinator.openManageSubscription()
            awaitCondition { bridge.openedUrls.size == 2 }
            assertEquals("https://billing.revenuecat.com/portal/session_xyz", bridge.openedUrls[1])
            assertNotNull(settingsStore.plan)
            assertEquals("paid", settingsStore.plan)
        } finally {
            scope.cancel()
            server.stop(0)
        }
    }

    @Test
    fun stopCheckoutPollingCancelsActiveBackgroundLoopAndRejectsInsecurePortalUrls() = runBlocking {
        val syncAttempts = AtomicInteger(0)
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/v1/billing/web/checkout") { exchange ->
            val body = """{"sessionId":"rcw_2","checkoutUrl":"https://pay.rev.cat/tok/11111111-1111-4111-8111-111111111111","provider":"revenuecat_web"}"""
            val bytes = body.toByteArray()
            exchange.sendResponseHeaders(200, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.createContext("/v1/billing/revenuecat/sync") { exchange ->
            syncAttempts.incrementAndGet()
            val bytes = """{"plan":"free","accessExpiresAt":null}""".toByteArray()
            exchange.sendResponseHeaders(200, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.createContext("/v1/billing/status") { exchange ->
            val bytes = """{"plan":"free","accessExpiresAt":null,"billingAccountToken":"11111111-1111-4111-8111-111111111111"}""".toByteArray()
            exchange.sendResponseHeaders(200, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()

        val bridge = RecordingSystemBridge()
        val settingsStore = DesktopSettingsStore(InMemoryPreferencesStore()).apply {
            sessionToken = "sess"
        }
        val client = DesktopVpnClient(
            apiBase = "http://127.0.0.1:${server.address.port}",
            settingsStore = settingsStore,
            tunnelDriver = NoOpTunnelDriver(),
            systemBridge = bridge,
        )
        val uiState = MutableStateFlow(DesktopAppUiState(screen = DesktopScreen.PRO))
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
        val coordinator = DesktopBillingCoordinator(
            client = client,
            uiState = uiState,
            scope = scope,
            ioDispatcher = Dispatchers.IO,
            onEnterHome = {},
            pollIntervalMs = 25L,
            maxPollDurationMs = 5_000L,
        )

        try {
            coordinator.startWebCheckout()
            awaitCondition { uiState.value.proPolling }
            coordinator.stopCheckoutPolling()
            assertFalse(uiState.value.proPolling)
            val countAfterStop = syncAttempts.get()
            delay(100L)
            assertEquals(countAfterStop, syncAttempts.get())

            // Non-HTTPS portal URLs must be rejected
            assertFalse(client.openManagementPortal("http://insecure.example/portal"))
            assertFalse(client.openManagementPortal("javascript:alert(1)"))
        } finally {
            scope.cancel()
            server.stop(0)
        }
    }

    @Test
    fun webPurchaseLinkLaunchesEvenWhenInlinePlansAreUnavailable() = runBlocking {
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/v1/billing/plans") { exchange ->
            val bytes = """{"available":false,"plans":[],"discountPercent":null,"freeMonthlyQuotaBytes":2147483648}""".toByteArray()
            exchange.sendResponseHeaders(200, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.createContext("/v1/billing/web/checkout") { exchange ->
            val bytes = """{"sessionId":"rcw_link_only","checkoutUrl":"https://pay.rev.cat/shuriko_token/11111111-1111-4111-8111-111111111111","provider":"revenuecat_web"}""".toByteArray()
            exchange.sendResponseHeaders(200, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.createContext("/v1/billing/revenuecat/sync") { exchange ->
            val bytes = """{"plan":"paid","accessExpiresAt":1900000000000}""".toByteArray()
            exchange.sendResponseHeaders(200, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.createContext("/v1/billing/status") { exchange ->
            val bytes = """{"plan":"paid","accessExpiresAt":1900000000000,"billingAccountToken":"11111111-1111-4111-8111-111111111111"}""".toByteArray()
            exchange.sendResponseHeaders(200, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()

        val bridge = RecordingSystemBridge()
        val settingsStore = DesktopSettingsStore(InMemoryPreferencesStore()).apply {
            sessionToken = "sess"
        }
        val client = DesktopVpnClient(
            apiBase = "http://127.0.0.1:${server.address.port}",
            settingsStore = settingsStore,
            tunnelDriver = NoOpTunnelDriver(),
            systemBridge = bridge,
        )
        val uiState = MutableStateFlow(DesktopAppUiState(screen = DesktopScreen.PRO))
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
        val coordinator = DesktopBillingCoordinator(
            client = client,
            uiState = uiState,
            scope = scope,
            ioDispatcher = Dispatchers.IO,
            onEnterHome = {},
            pollIntervalMs = 25L,
            maxPollDurationMs = 3_000L,
        )

        try {
            coordinator.loadBillingPlans()
            val expectedLink = "https://pay.rev.cat/shuriko_token/11111111-1111-4111-8111-111111111111"
            awaitCondition {
                uiState.value.proPlansState is DesktopProPlansState.Ready &&
                    uiState.value.proCheckoutUrl == expectedLink
            }
            val fallbackCatalog = (uiState.value.proPlansState as DesktopProPlansState.Ready).catalog
            assertEquals("$36.00", fallbackCatalog.yearly?.formattedPrice)
            assertEquals("$5.00", fallbackCatalog.monthly?.formattedPrice)
            assertEquals(expectedLink, uiState.value.proCheckoutUrl)
            assertTrue(coordinator.copyCheckoutLink())
            assertEquals(expectedLink, bridge.copiedTexts.firstOrNull())

            coordinator.openCheckoutLink()
            awaitCondition { bridge.openedUrls.isNotEmpty() }
            assertEquals(expectedLink, bridge.openedUrls.first())
            awaitCondition { uiState.value.plan == "paid" }
            assertFalse(uiState.value.proPolling)
            assertEquals(null, uiState.value.proCheckoutUrl)
        } finally {
            scope.cancel()
            server.stop(0)
        }
    }

    @Test
    fun proPlansStateIsUnavailableWhenBothPlansAndWebCheckoutFail() = runBlocking {
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/v1/billing/plans") { exchange ->
            val bytes = """{"available":false,"plans":[],"discountPercent":null,"freeMonthlyQuotaBytes":2147483648}""".toByteArray()
            exchange.sendResponseHeaders(200, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.createContext("/v1/billing/web/checkout") { exchange ->
            val bytes = """{"error":"web_checkout_unavailable"}""".toByteArray()
            exchange.sendResponseHeaders(502, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()

        val bridge = RecordingSystemBridge()
        val settingsStore = DesktopSettingsStore(InMemoryPreferencesStore()).apply {
            sessionToken = "sess"
        }
        val client = DesktopVpnClient(
            apiBase = "http://127.0.0.1:${server.address.port}",
            settingsStore = settingsStore,
            tunnelDriver = NoOpTunnelDriver(),
            systemBridge = bridge,
        )
        val uiState = MutableStateFlow(DesktopAppUiState(screen = DesktopScreen.PRO))
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
        val coordinator = DesktopBillingCoordinator(
            client = client,
            uiState = uiState,
            scope = scope,
            ioDispatcher = Dispatchers.IO,
            onEnterHome = {},
        )

        try {
            coordinator.loadBillingPlans()
            awaitCondition { uiState.value.proPlansState is DesktopProPlansState.Ready }
            val fallbackCatalog = (uiState.value.proPlansState as DesktopProPlansState.Ready).catalog
            assertEquals("$36.00", fallbackCatalog.yearly?.formattedPrice)
            assertEquals("$5.00", fallbackCatalog.monthly?.formattedPrice)
            assertEquals(40, fallbackCatalog.discountPercent)
            assertEquals(null, uiState.value.proCheckoutUrl)
        } finally {
            scope.cancel()
            server.stop(0)
        }
    }
}
