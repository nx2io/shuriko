package dev.shuriko.vpn.desktop.feature.pro.logic

import dev.shuriko.vpn.connect.BillingInterval
import dev.shuriko.vpn.desktop.app.model.DesktopAppUiState
import dev.shuriko.vpn.desktop.app.model.DesktopProPlansState
import dev.shuriko.vpn.desktop.app.model.DesktopScreen
import dev.shuriko.vpn.desktop.testutil.DesktopTestFixtures
import dev.shuriko.vpn.desktop.testutil.FakeDesktopSystemBridge
import dev.shuriko.vpn.desktop.testutil.LocalFakeControlServer
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.runBlocking
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicInteger
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DesktopBillingCoordinatorTest {

    @Test
    fun webBillingLoadsOfferingsLaunchesPurchaseLinkAutoPollsAndOpensPortal() = runBlocking {
        val checkoutBodies = CopyOnWriteArrayList<String>()
        val syncAttempts = AtomicInteger(0)

        LocalFakeControlServer().use { srv ->
            srv.handle("/v1/billing/plans") {
                200 to """
                    {
                      "available": true,
                      "discountPercent": 40,
                      "freeMonthlyQuotaBytes": 5368709120,
                      "plans": [
                        {"id":"shuriko_web_monthly","packageId":"${'$'}rc_monthly","interval":"month","unitAmount":500,"currency":"usd","formattedPrice":"${'$'}5.00"},
                        {"id":"shuriko_web_yearly","packageId":"${'$'}rc_annual","interval":"year","unitAmount":3600,"currency":"usd","formattedPrice":"${'$'}36.00","equivalentMonthlyFormatted":"${'$'}3.00"}
                      ]
                    }
                """.trimIndent()
            }
            srv.handle("/v1/billing/web/checkout") { exchange ->
                checkoutBodies += exchange.requestBody.bufferedReader().readText()
                200 to """
                    {
                      "sessionId": "rcw_test_123",
                      "checkoutUrl": "https://pay.rev.cat/shuriko_token/11111111-1111-4111-8111-111111111111?package_id=%24rc_annual",
                      "provider": "revenuecat_web"
                    }
                """.trimIndent()
            }
            srv.handle("/v1/billing/revenuecat/sync") {
                val attempt = syncAttempts.incrementAndGet()
                if (attempt >= 2) {
                    200 to """{"plan":"paid","accessExpiresAt":1900000000000,"managementUrl":"https://billing.revenuecat.com/portal/session_xyz"}"""
                } else {
                    200 to """{"plan":"free","accessExpiresAt":null}"""
                }
            }
            srv.handle("/v1/billing/status") {
                val paid = syncAttempts.get() >= 2
                if (paid) {
                    200 to """{"plan":"paid","accessExpiresAt":1900000000000,"billingAccountToken":"11111111-1111-4111-8111-111111111111","quota":{"month":"2026-10","usedBytes":0,"limitBytes":null,"remainingBytes":null,"resetsAt":1800000000000,"exceeded":false}}"""
                } else {
                    200 to """{"plan":"free","accessExpiresAt":null,"billingAccountToken":"11111111-1111-4111-8111-111111111111","quota":{"month":"2026-10","usedBytes":100,"limitBytes":5368709120,"remainingBytes":5368709020,"resetsAt":1800000000000,"exceeded":false}}"""
                }
            }
            srv.start()

            val settingsStore = DesktopTestFixtures.createSettingsStore().apply {
                sessionToken = "test-session-token"
                plan = "free"
            }
            val bridge = FakeDesktopSystemBridge()
            val client = DesktopTestFixtures.createTestVpnClient(
                apiBase = srv.baseUrl,
                settingsStore = settingsStore,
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
                DesktopTestFixtures.awaitCondition { uiState.value.proPlansState is DesktopProPlansState.Ready }
                val ready = uiState.value.proPlansState as DesktopProPlansState.Ready
                assertEquals("\$rc_annual", ready.catalog.yearly?.packageId)
                assertEquals(40, ready.catalog.discountPercent)

                // 2. Launch Web Purchase Link checkout -> opens browser and starts auto-polling
                coordinator.startWebCheckout()
                DesktopTestFixtures.awaitCondition { uiState.value.plan == "paid" }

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
                DesktopTestFixtures.awaitCondition { bridge.openedUrls.size == 2 }
                assertEquals("https://billing.revenuecat.com/portal/session_xyz", bridge.openedUrls[1])
                assertNotNull(settingsStore.plan)
                assertEquals("paid", settingsStore.plan)
            } finally {
                scope.cancel()
            }
        }
    }

    @Test
    fun stopCheckoutPollingCancelsActiveBackgroundLoopAndRejectsInsecurePortalUrls() = runBlocking {
        val syncAttempts = AtomicInteger(0)
        LocalFakeControlServer().use { srv ->
            srv.handle("/v1/billing/web/checkout") {
                200 to """{"sessionId":"rcw_2","checkoutUrl":"https://pay.rev.cat/tok/11111111-1111-4111-8111-111111111111","provider":"revenuecat_web"}"""
            }
            srv.handle("/v1/billing/revenuecat/sync") {
                syncAttempts.incrementAndGet()
                200 to """{"plan":"free","accessExpiresAt":null}"""
            }
            srv.handle("/v1/billing/status") {
                200 to """{"plan":"free","accessExpiresAt":null,"billingAccountToken":"11111111-1111-4111-8111-111111111111"}"""
            }
            srv.start()

            val bridge = FakeDesktopSystemBridge()
            val settingsStore = DesktopTestFixtures.createSettingsStore().apply {
                sessionToken = "sess"
            }
            val client = DesktopTestFixtures.createTestVpnClient(
                apiBase = srv.baseUrl,
                settingsStore = settingsStore,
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
                DesktopTestFixtures.awaitCondition { uiState.value.proPolling }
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
            }
        }
    }

    @Test
    fun webPurchaseLinkLaunchesEvenWhenInlinePlansAreUnavailable() = runBlocking {
        LocalFakeControlServer().use { srv ->
            srv.handle("/v1/billing/plans") {
                200 to """{"available":false,"plans":[],"discountPercent":null,"freeMonthlyQuotaBytes":5368709120}"""
            }
            srv.handle("/v1/billing/web/checkout") {
                200 to """{"sessionId":"rcw_link_only","checkoutUrl":"https://pay.rev.cat/shuriko_token/11111111-1111-4111-8111-111111111111","provider":"revenuecat_web"}"""
            }
            srv.handle("/v1/billing/revenuecat/sync") {
                200 to """{"plan":"paid","accessExpiresAt":1900000000000}"""
            }
            srv.handle("/v1/billing/status") {
                200 to """{"plan":"paid","accessExpiresAt":1900000000000,"billingAccountToken":"11111111-1111-4111-8111-111111111111"}"""
            }
            srv.start()

            val bridge = FakeDesktopSystemBridge()
            val settingsStore = DesktopTestFixtures.createSettingsStore().apply {
                sessionToken = "sess"
            }
            val client = DesktopTestFixtures.createTestVpnClient(
                apiBase = srv.baseUrl,
                settingsStore = settingsStore,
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
                DesktopTestFixtures.awaitCondition {
                    uiState.value.proPlansState == DesktopProPlansState.WebPurchaseLink(expectedLink)
                }
                assertEquals(expectedLink, uiState.value.proCheckoutUrl)
                assertTrue(coordinator.copyCheckoutLink())
                assertEquals(expectedLink, bridge.copiedTexts.firstOrNull())

                coordinator.openCheckoutLink()
                DesktopTestFixtures.awaitCondition { bridge.openedUrls.isNotEmpty() }
                assertEquals(expectedLink, bridge.openedUrls.first())
                DesktopTestFixtures.awaitCondition { uiState.value.plan == "paid" }
                assertFalse(uiState.value.proPolling)
                assertNull(uiState.value.proCheckoutUrl)
            } finally {
                scope.cancel()
            }
        }
    }

    @Test
    fun proPlansStateIsUnavailableWhenBothPlansAndWebCheckoutFail() = runBlocking {
        LocalFakeControlServer().use { srv ->
            srv.handle("/v1/billing/plans") {
                200 to """{"available":false,"plans":[],"discountPercent":null,"freeMonthlyQuotaBytes":5368709120}"""
            }
            srv.handle("/v1/billing/web/checkout") {
                502 to """{"error":"web_checkout_unavailable"}"""
            }
            srv.start()

            val settingsStore = DesktopTestFixtures.createSettingsStore().apply {
                sessionToken = "sess"
            }
            val client = DesktopTestFixtures.createTestVpnClient(
                apiBase = srv.baseUrl,
                settingsStore = settingsStore,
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
                DesktopTestFixtures.awaitCondition { uiState.value.proPlansState == DesktopProPlansState.Unavailable }
                assertNull(uiState.value.proCheckoutUrl)
            } finally {
                scope.cancel()
            }
        }
    }

    @Test
    fun syncBillingAndQuotaFlushesOfflinePendingDeltaAndVerifyHandlesFreeOrFailure() = runBlocking {
        var syncStatus = 200
        val reportedDeltas = CopyOnWriteArrayList<String>()
        val syncHits = AtomicInteger(0)
        LocalFakeControlServer().use { srv ->
            srv.handle("/v1/billing/revenuecat/sync") {
                syncHits.incrementAndGet()
                syncStatus to """{"plan":"free","accessExpiresAt":null}"""
            }
            srv.handle("/v1/billing/status") {
                200 to """{"plan":"free","accessExpiresAt":null,"quota":{"month":"2026-10","usedBytes":100,"limitBytes":5368709120,"remainingBytes":5368709020,"resetsAt":1800000000000,"exceeded":false}}"""
            }
            srv.handle("/v1/quota/report") { ex ->
                reportedDeltas += ex.requestBody.bufferedReader().readText()
                200 to """{"month":"2026-10","usedBytes":50100,"limitBytes":5368709120,"remainingBytes":5368659020,"resetsAt":1800000000000,"exceeded":false}"""
            }
            srv.start()

            val settings = DesktopTestFixtures.createSettingsStore().apply {
                sessionToken = "sess"
                isGuest = true
                plan = "free"
                addOfflinePendingQuotaBytes("guest", 50_000L)
            }
            val client = DesktopTestFixtures.createTestVpnClient(apiBase = srv.baseUrl, settingsStore = settings)
            val uiState = MutableStateFlow(DesktopAppUiState(screen = DesktopScreen.PRO, isGuest = true))
            val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
            val coordinator = DesktopBillingCoordinator(
                client = client,
                uiState = uiState,
                scope = scope,
                ioDispatcher = Dispatchers.IO,
                onEnterHome = {},
            )
            try {
                coordinator.syncBillingAndQuota()
                DesktopTestFixtures.awaitCondition { uiState.value.quota.usedBytes == 50_100L }
                assertEquals(0L, settings.peekOfflinePendingQuotaBytes("guest"))
                assertTrue(reportedDeltas.single().contains("50000"))
                // Passive startup sync stays read-only: it must never post the mutating
                // RevenueCat reconciliation endpoint.
                assertEquals(0, syncHits.get())

                coordinator.verifyWebSubscription()
                DesktopTestFixtures.awaitCondition { !uiState.value.proBusy && uiState.value.proMessage == "pro_msg_subscription_not_found" }
                assertTrue(syncHits.get() >= 1)

                syncStatus = 500
                coordinator.verifyWebSubscription()
                DesktopTestFixtures.awaitCondition { !uiState.value.proBusy && uiState.value.proError && uiState.value.proMessage == "pro_msg_verify_failed" }
            } finally {
                scope.cancel()
            }
        }
    }
}
