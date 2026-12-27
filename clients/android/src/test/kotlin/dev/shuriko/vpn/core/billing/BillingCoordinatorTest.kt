package dev.shuriko.vpn.core.billing

import dev.shuriko.vpn.testutil.FakeControlApiServer
import kotlinx.coroutines.runBlocking
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class BillingCoordinatorTest {

    @Test
    fun ensureBillingAccountTokenReusesExistingOrFetchesFromApi() = runBlocking {
        FakeControlApiServer { req ->
            if (req.path == "/v1/billing/status") {
                200 to """{"plan":"free","billingAccountToken":"fetched-tok-1"}"""
            } else {
                404 to "{}"
            }
        }.use { server ->
            val api = server.createControlApi()
            val coordinator = BillingCoordinator(api)
            val stripe = StripeBilling(api)

            assertEquals("existing-tok", coordinator.ensureBillingAccountToken("existing-tok", stripe))
            assertTrue(server.requests.isEmpty())

            // Without session, returns null
            assertNull(coordinator.ensureBillingAccountToken(null, stripe))
            assertTrue(server.requests.isEmpty())

            api.session = "sess-1"
            assertEquals("fetched-tok-1", coordinator.ensureBillingAccountToken(null, stripe))
            assertEquals(1, server.requests.size)
        }
    }

    @Test
    fun syncEntitlementAndQuotaAndReportQuotaDeltaWorkAgainstControlApi() = runBlocking {
        FakeControlApiServer { req ->
            when (req.path) {
                "/v1/billing/status" -> 200 to """
                    {
                      "plan": "paid",
                      "billingAccountToken": "bat-99",
                      "quota": {"month": "2026-04", "usedBytes": 42, "limitBytes": null, "exceeded": false, "resetsAtMs": 1777593600000}
                    }
                """.trimIndent()
                "/v1/quota/report" -> 200 to """
                    {"month": "2026-04", "usedBytes": 1042, "limitBytes": 5368709120, "exceeded": false, "resetsAtMs": 1777593600000}
                """.trimIndent()
                "/v1/billing/dev" -> 200 to """{"plan": "paid"}"""
                else -> 404 to "{}"
            }
        }.use { server ->
            val api = server.createControlApi().apply { session = "sess-1" }
            val coordinator = BillingCoordinator(api)
            val stripe = StripeBilling(api)
            val rc = RevenueCatBilling(api)

            val sync = coordinator.syncEntitlementAndQuota(
                isGuest = false,
                existingToken = null,
                stripeBilling = stripe,
                revenueCatBilling = rc,
            )
            assertNotNull(sync)
            assertEquals("paid", sync.plan)
            assertEquals("bat-99", sync.billingAccountToken)
            assertEquals(42L, sync.quota?.usedBytes)

            val reported = coordinator.reportQuotaDelta(1_000L, stripe)
            assertNotNull(reported)
            assertEquals(1_042L, reported.usedBytes)

            val dev = coordinator.startDevBillingOverride()
            assertTrue(dev is StripeCheckoutResult.DevActivated)
            assertEquals("paid", dev.plan)

            val plans = coordinator.loadLivePlans(
                isGuest = false,
                existingToken = "bat-99",
                revenueCatBilling = rc,
                stripeBilling = stripe,
                onTokenResolved = {},
            )
            assertTrue(plans is LoadPlansOutcome.Unavailable)
        }
    }

    @Test
    fun syncAfterRevenueCatEventFallsBackToStripeStatusWhenRcSyncFails() = runBlocking {
        FakeControlApiServer { req ->
            when (req.path) {
                "/v1/billing/revenuecat/sync" -> 500 to "{}"
                "/v1/billing/status" -> 200 to """{"plan": "paid", "billingAccountToken": "bat-fallback"}"""
                else -> 404 to "{}"
            }
        }.use { server ->
            val api = server.createControlApi().apply { session = "sess-1" }
            val coordinator = BillingCoordinator(api)
            val status = coordinator.syncAfterRevenueCatEvent(RevenueCatBilling(api), StripeBilling(api))
            assertNotNull(status)
            assertTrue(status.isPaid)
            assertEquals("bat-fallback", status.billingAccountToken)
        }
    }
}
