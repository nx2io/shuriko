package dev.shuriko.vpn.feature.pro.domain

import dev.shuriko.vpn.app.model.AppScreen
import dev.shuriko.vpn.app.model.AppUiState
import dev.shuriko.vpn.connect.FREE_MONTHLY_QUOTA_BYTES
import dev.shuriko.vpn.connect.QuotaSnapshot
import dev.shuriko.vpn.core.billing.BillingCoordinator
import dev.shuriko.vpn.core.billing.RevenueCatBilling
import dev.shuriko.vpn.core.billing.StripeBilling
import dev.shuriko.vpn.core.storage.VpnPreferencesStore
import dev.shuriko.vpn.feature.pro.model.ProPlansUiState
import dev.shuriko.vpn.testutil.AndroidTestFixtures.createFakeActivity
import dev.shuriko.vpn.testutil.AndroidTestFixtures.createPreferencesStore
import dev.shuriko.vpn.testutil.AndroidTestFixtures.fakeLocalizedString
import dev.shuriko.vpn.testutil.AndroidTestFixtures.waitUntil
import dev.shuriko.vpn.testutil.FakeControlApiServer
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

class BillingActionHandlerTest {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Unconfined)

    @AfterTest
    fun tearDown() = scope.cancel()

    @Test
    fun applyQuotaSnapshotAndOnPlanUpdatedEnforceFreeLimitAndClearWhenPaid() {
        FakeControlApiServer { 200 to "{}" }.use { server ->
            val api = server.createControlApi().apply { session = "s1" }
            val state = MutableStateFlow(AppUiState(plan = "free", quotaExceededModalVisible = true))
            val handler = BillingActionHandler(
                scope = scope,
                uiState = state,
                coordinator = BillingCoordinator(api),
                hasSession = { !api.session.isNullOrBlank() },
                localizedString = fakeLocalizedString(),
                isWarnSoon = { _, _ -> false },
                onOpenUpgradeDialog = {},
                onNavigateToPro = {},
                onRefreshServers = {},
            )

            var syncedUsed = -1L
            handler.applyQuotaSnapshot(
                QuotaSnapshot(
                    month = "2026-04",
                    usedBytes = FREE_MONTHLY_QUOTA_BYTES,
                    limitBytes = FREE_MONTHLY_QUOTA_BYTES,
                    remainingBytes = 0L,
                    exceeded = true,
                    resetsAtMs = 1_800_000_000_000L,
                ),
                plan = "free",
                runtimeSync = { _, used, _ -> syncedUsed = used },
            )
            assertTrue(state.value.quotaExceeded)
            assertEquals(FREE_MONTHLY_QUOTA_BYTES, syncedUsed)

            handler.onPlanUpdated("paid", banner = "Pro active")
            assertEquals("paid", state.value.plan)
            assertFalse(state.value.quotaExceeded)
            assertFalse(state.value.quotaExceededModalVisible)
            assertEquals("Pro active", state.value.statusBanner)
        }
    }

    @Test
    fun syncBillingDrainsOfflinePendingQuotaAndUpdatesAccountState() {
        FakeControlApiServer { req ->
            when (req.path) {
                "/v1/billing/status" -> 200 to """
                    {
                      "plan": "free",
                      "billingAccountToken": "bat-free-1",
                      "quota": {"month": "2026-04", "usedBytes": 1000, "limitBytes": 5368709120, "exceeded": false, "resetsAtMs": 1777593600000}
                    }
                """.trimIndent()
                "/v1/quota/report" -> 200 to """
                    {"month": "2026-04", "usedBytes": 1500, "limitBytes": 5368709120, "exceeded": false, "resetsAtMs": 1777593600000}
                """.trimIndent()
                else -> 404 to "{}"
            }
        }.use { server ->
            val api = server.createControlApi().apply { session = "sess-1" }
            val prefs = createPreferencesStore()
            val month = VpnPreferencesStore.currentUtcMonthKey()
            prefs.addOfflinePendingQuotaBytes("user@example.com", 500L, month)

            val state = MutableStateFlow(AppUiState(email = "user@example.com", plan = "free"))
            val handler = BillingActionHandler(
                scope = scope,
                uiState = state,
                coordinator = BillingCoordinator(api),
                hasSession = { !api.session.isNullOrBlank() },
                localizedString = fakeLocalizedString(),
                isWarnSoon = { _, _ -> false },
                onOpenUpgradeDialog = {},
                onNavigateToPro = {},
                onRefreshServers = {},
                prefs = prefs,
            )

            val stripe = StripeBilling(api)
            handler.syncBillingAndQuota(stripe, RevenueCatBilling(api)) { _, _, _ -> }
            waitUntil { state.value.paywallWarmupSettled }

            assertEquals("bat-free-1", state.value.billingAccountToken)
            assertEquals(1_500L, state.value.quotaUsedBytes)
            assertTrue(state.value.paywallWarmupSettled)
            assertEquals(0L, prefs.peekOfflinePendingQuotaBytes("user@example.com", month))
        }
    }

    @Test
    fun openProUpgradeSubscribeProAndVerifyStripeHandleGuestDevAndUnavailablePaths() {
        FakeControlApiServer { req ->
            when (req.path) {
                "/v1/billing/dev" -> 200 to """{"plan":"paid"}"""
                "/v1/billing/status" -> 200 to """{"plan":"paid","billingAccountToken":"bat-1"}"""
                else -> 404 to "{}"
            }
        }.use { server ->
            val api = server.createControlApi().apply { session = "sess-1" }
            val state = MutableStateFlow(AppUiState(screen = AppScreen.HOME, isGuest = true))
            var openedUpgrade = 0
            var navigatedPro = 0
            var refreshedServers = 0

            val handler = BillingActionHandler(
                scope = scope,
                uiState = state,
                coordinator = BillingCoordinator(api),
                hasSession = { true },
                localizedString = fakeLocalizedString(),
                isWarnSoon = { _, _ -> false },
                onOpenUpgradeDialog = { openedUpgrade++ },
                onNavigateToPro = { navigatedPro++ },
                onRefreshServers = { refreshedServers++ },
            )

            val rc = RevenueCatBilling(api)
            val stripe = StripeBilling(api)

            // Guest opens upgrade modal
            handler.openProUpgrade(rc, stripe)
            assertEquals(1, openedUpgrade)

            // Non-guest with unconfigured RevenueCat falls back to Pro screen
            state.value = state.value.copy(isGuest = false)
            handler.openProUpgrade(rc, stripe)
            assertEquals(1, navigatedPro)

            // loadProPlans reports Unavailable when RevenueCat is not configured
            handler.loadProPlans(rc, stripe)
            assertTrue(state.value.proPlansState is ProPlansUiState.Unavailable)

            // Dev subscribePro activates paid plan in DEV build
            handler.subscribePro(createFakeActivity(), stripe, rc)
            waitUntil { state.value.plan == "paid" }
            assertEquals("paid", state.value.plan)
            assertEquals(1, refreshedServers)

            // verifyStripeSubscriptionStatus verifies paid status
            state.value = state.value.copy(plan = "free")
            handler.verifyStripeSubscriptionStatus(stripe, silent = false)
            waitUntil { state.value.plan == "paid" }
            assertEquals("paid", state.value.plan)
            assertNotNull(state.value.statusBanner)
        }
    }
}
