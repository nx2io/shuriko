package dev.shuriko.vpn.core.billing

import com.revenuecat.purchases.Purchases
import com.revenuecat.purchases.PurchasesError
import com.revenuecat.purchases.PurchasesErrorCode
import dev.shuriko.vpn.core.network.ControlApi
import dev.shuriko.vpn.testutil.AndroidTestFixtures.createFakeActivity
import dev.shuriko.vpn.testutil.AndroidTestFixtures.makeTestCustomerInfo
import dev.shuriko.vpn.testutil.AndroidTestFixtures.makeTestPackage
import dev.shuriko.vpn.testutil.FakeControlApiServer
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Assumptions.assumeTrue
import org.junit.jupiter.api.DisplayName
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class RevenueCatBillingTest {

    @Test
    fun hasShurikoProChecksActiveEntitlement() {
        FakeControlApiServer { 200 to "{}" }.use { server ->
            val billing = RevenueCatBilling(server.createControlApi())
            assertFalse(billing.hasShurikoPro(null))
            assertFalse(billing.hasShurikoPro(makeTestCustomerInfo(hasActivePro = false)))
            assertTrue(billing.hasShurikoPro(makeTestCustomerInfo(hasActivePro = true)))
        }
    }

    @Test
    fun humanReadableErrorMapsKnownPlayAndConfigCodes() {
        FakeControlApiServer { 200 to "{}" }.use { server ->
            val billing = RevenueCatBilling(server.createControlApi())
            assertEquals(
                "",
                billing.humanReadableError(PurchasesError(PurchasesErrorCode.PurchaseCancelledError, "cancelled")),
            )
            assertTrue(
                billing.humanReadableError(PurchasesError(PurchasesErrorCode.NetworkError, "net"))
                    .contains("Network error", ignoreCase = true),
            )
            assertTrue(
                billing.humanReadableError(PurchasesError(PurchasesErrorCode.PaymentPendingError, "pend"))
                    .contains("pending", ignoreCase = true),
            )
            assertTrue(
                billing.humanReadableError(PurchasesError(PurchasesErrorCode.ProductAlreadyPurchasedError, "owned"))
                    .contains("Restore Purchases", ignoreCase = true),
            )
            assertTrue(
                billing.humanReadableError(PurchasesError(PurchasesErrorCode.StoreProblemError, "store"))
                    .contains("temporarily unavailable", ignoreCase = true),
            )
            assertTrue(
                billing.humanReadableError(PurchasesError(PurchasesErrorCode.ConfigurationError, "cfg"))
                    .contains("temporarily unavailable", ignoreCase = true),
            )
            assertEquals(
                "Custom store message",
                billing.humanReadableError(PurchasesError(PurchasesErrorCode.UnknownError, "Custom store message")),
            )
        }
    }

    @Test
    fun syncWithBackendPostsRevenueCatSyncAndFallsBackToBillingStatus() = runBlocking {
        FakeControlApiServer { req ->
            when (req.path) {
                "/v1/billing/revenuecat/sync" -> 200 to """
                    {
                      "plan": "paid",
                      "billingAccountToken": "acct-rc-1",
                      "quota": {"month": "2026-04", "usedBytes": 1234, "limitBytes": null, "exceeded": false, "resetsAtMs": 1777593600000}
                    }
                """.trimIndent()
                else -> 404 to "{}"
            }
        }.use { server ->
            val billing = RevenueCatBilling(server.createControlApi())
            val synced = billing.syncWithBackend()
            assertNotNull(synced)
            assertTrue(synced.isPaid)
            assertEquals("acct-rc-1", synced.billingAccountToken)
            assertEquals("/v1/billing/revenuecat/sync", server.requests.single().path)
        }

        FakeControlApiServer { req ->
            when (req.path) {
                "/v1/billing/revenuecat/sync" -> 502 to """{"error":"upstream"}"""
                "/v1/billing/status" -> 200 to """{"plan": "free", "billingAccountToken": "acct-rc-2"}"""
                else -> 404 to "{}"
            }
        }.use { server ->
            val billing = RevenueCatBilling(server.createControlApi())
            val fallback = billing.syncWithBackend()
            assertNotNull(fallback)
            assertFalse(fallback.isPaid)
            assertEquals("acct-rc-2", fallback.billingAccountToken)
            assertEquals(listOf("/v1/billing/revenuecat/sync", "/v1/billing/status"), server.requests.map { it.path })
        }
    }

    @Test
    fun unconfiguredSdkMethodsFailGracefullyWithoutThrowing() = runBlocking {
        FakeControlApiServer { 200 to "{}" }.use { server ->
            val billing = RevenueCatBilling(server.createControlApi())
            assertFalse(billing.isConfigured)
            assertFalse(billing.isUserIdentified("tok-1"))
            assertNull(billing.identifyUser("tok-1"))
            assertNull(billing.refreshCustomerInfo())
            assertFalse(billing.checkExistingProOnReinstall())
            assertTrue(billing.restorePurchases() is RevenueCatRestoreOutcome.Failed)
            assertTrue(billing.purchasePackage(createFakeActivity(), makeTestPackage()) is RevenueCatPurchaseOutcome.Failed)
            assertTrue(billing.fetchCurrentOfferingOutcome() is RevenueCatOfferingOutcome.Unavailable)
            assertTrue(billing.fetchLiveCatalogResult() is RevenueCatCatalogResult.Unavailable)
            assertNull(billing.fetchLiveCatalog())
        }
    }

    @Test
    @DisplayName("[STAGING] Purchases.sharedInstance live purchase and restore flow")
    fun stagingPurchasesSharedInstanceLivePurchaseAndRestoreFlow() = runBlocking {
        assumeTrue(
            System.getenv("SHURIKO_STAGING_DEVICE") == "1",
            "[STAGING] Requires physical/emulator Android device with Play Store & Purchases.configure()",
        )
        val apiBase = System.getenv("SHURIKO_STAGING_API_BASE")?.takeIf { it.isNotBlank() }
            ?: "https://api.shuriko.cc"
        val billingToken = System.getenv("SHURIKO_STAGING_BILLING_TOKEN")?.takeIf { it.isNotBlank() }
            ?: "staging-test-billing-token"
        val api = ControlApi(apiBase).apply {
            session = System.getenv("SHURIKO_STAGING_SESSION")?.takeIf { it.isNotBlank() }
        }
        val billing = RevenueCatBilling(api)
        assertTrue(Purchases.isConfigured, "Purchases SDK must be configured in staging environment")
        assertTrue(billing.isConfigured)

        val identified = billing.identifyUser(billingToken)
        assertNotNull(identified, "identifyUser should return CustomerInfo from RevenueCat")
        assertTrue(billing.isUserIdentified(billingToken))

        val offeringOutcome = billing.fetchCurrentOfferingOutcome(forceRefresh = true)
        assertTrue(offeringOutcome is RevenueCatOfferingOutcome.Loaded, "Expected loaded offering, got $offeringOutcome")
        assertTrue(offeringOutcome.offering.availablePackages.isNotEmpty())

        val catalogOutcome = billing.fetchLiveCatalogResult()
        assertTrue(catalogOutcome is RevenueCatCatalogResult.Loaded, "Expected loaded catalog, got $catalogOutcome")
        assertTrue(catalogOutcome.catalog.available)

        val restoreOutcome = billing.restorePurchases()
        assertFalse(restoreOutcome is RevenueCatRestoreOutcome.Failed, "Restore failed: $restoreOutcome")

        if (!api.session.isNullOrBlank()) {
            val synced = billing.syncWithBackend()
            assertNotNull(synced, "Expected backend sync entitlement status")
        }

        billing.logOut()
        assertFalse(billing.isUserIdentified(billingToken))
    }
}
