package dev.shuriko.vpn.feature.pro.domain

import com.revenuecat.purchases.PurchasesError
import com.revenuecat.purchases.PurchasesErrorCode
import dev.shuriko.vpn.app.model.AppUiState
import dev.shuriko.vpn.core.billing.BillingCoordinator
import dev.shuriko.vpn.core.billing.RevenueCatBilling
import dev.shuriko.vpn.core.billing.StripeBilling
import dev.shuriko.vpn.testutil.AndroidTestFixtures.fakeLocalizedString
import dev.shuriko.vpn.testutil.AndroidTestFixtures.makeTestCustomerInfo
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
import kotlin.test.assertNull
import kotlin.test.assertTrue

class RevenueCatEventHandlerTest {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Unconfined)

    @AfterTest
    fun tearDown() = scope.cancel()

    @Test
    fun onPurchaseCompletedAndOnRestoreCompletedSyncPaidPlanAndQuota() {
        FakeControlApiServer { req ->
            when (req.path) {
                "/v1/billing/revenuecat/sync" -> 200 to """
                    {"plan":"paid","quota":{"month":"2026-04","usedBytes":0,"limitBytes":null,"exceeded":false,"resetsAtMs":1777593600000}}
                """.trimIndent()
                else -> 404 to "{}"
            }
        }.use { server ->
            val api = server.createControlApi().apply { session = "sess-1" }
            val state = MutableStateFlow(AppUiState(plan = "free", paywallDialogVisible = true))
            var updatedPlan: String? = null
            var refreshedServers = 0
            var appliedQuota = false

            val handler = RevenueCatEventHandler(
                scope = scope,
                uiState = state,
                coordinator = BillingCoordinator(api),
                hasSession = { true },
                localizedString = fakeLocalizedString(),
                isWarnSoon = { _, _ -> false },
                onApplyQuota = { _, _, _ -> appliedQuota = true },
                onPlanUpdated = { plan, banner ->
                    updatedPlan = plan
                    state.value = state.value.copy(plan = plan, proActivating = false, statusBanner = banner)
                },
                onRefreshServers = { refreshedServers++ },
            )

            val rc = RevenueCatBilling(api)
            val stripe = StripeBilling(api)

            handler.onPurchaseCompleted(
                customerInfo = makeTestCustomerInfo(hasActivePro = true),
                revenueCatBilling = rc,
                stripeBilling = stripe,
                runtimeSync = { _, _, _ -> },
            )
            waitUntil { updatedPlan == "paid" }
            assertFalse(state.value.paywallDialogVisible)
            assertEquals("paid", updatedPlan)
            assertTrue(appliedQuota)
            assertEquals(1, refreshedServers)

            // Restore with inactive customerInfo stops activating and sets status banner
            handler.onRestoreCompleted(
                customerInfo = makeTestCustomerInfo(hasActivePro = false),
                revenueCatBilling = rc,
                stripeBilling = stripe,
                runtimeSync = { _, _, _ -> },
            )
            assertFalse(state.value.proActivating)
            assertNotNull(state.value.statusBanner)
        }
    }

    @Test
    fun onPaywallErrorIgnoresCancellationAndBackgroundEntitlementIgnoresGuests() {
        FakeControlApiServer { req ->
            if (req.path == "/v1/billing/revenuecat/sync") 200 to """{"plan":"paid"}""" else 404 to "{}"
        }.use { server ->
            val api = server.createControlApi().apply { session = "sess-1" }
            val state = MutableStateFlow(AppUiState(plan = "free", isGuest = true))
            var planUpdatedCalls = 0

            val handler = RevenueCatEventHandler(
                scope = scope,
                uiState = state,
                coordinator = BillingCoordinator(api),
                hasSession = { true },
                localizedString = fakeLocalizedString(),
                isWarnSoon = { _, _ -> false },
                onApplyQuota = { _, _, _ -> },
                onPlanUpdated = { _, _ -> planUpdatedCalls++ },
                onRefreshServers = {},
            )
            val rc = RevenueCatBilling(api)
            val stripe = StripeBilling(api)

            handler.onPaywallError(PurchasesError(PurchasesErrorCode.PurchaseCancelledError, "cancel"), rc)
            assertNull(state.value.statusBanner)

            handler.onPaywallError(PurchasesError(PurchasesErrorCode.NetworkError, "net"), rc)
            assertNotNull(state.value.statusBanner)

            // Guest ignores background entitlement update
            handler.onBackgroundEntitlementUpdate(true, rc, stripe) { _, _, _ -> }
            assertEquals(0, planUpdatedCalls)

            // Signed-in free user updates on active background entitlement
            state.value = state.value.copy(isGuest = false)
            handler.onBackgroundEntitlementUpdate(true, rc, stripe) { _, _, _ -> }
            waitUntil { planUpdatedCalls == 1 }
            assertEquals(1, planUpdatedCalls)
        }
    }
}
