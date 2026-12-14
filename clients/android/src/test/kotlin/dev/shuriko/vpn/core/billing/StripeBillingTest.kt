package dev.shuriko.vpn.core.billing

import dev.shuriko.vpn.connect.BillingInterval
import dev.shuriko.vpn.testutil.FakeControlApiServer
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class StripeBillingTest {

    @Test
    fun fetchesBillingPlansAndCheckoutSessionAndReturnsNullOnHttpFailure() {
        FakeControlApiServer { req ->
            when (req.path) {
                "/v1/billing/plans" -> 200 to """
                    {
                      "available": true,
                      "discountPercent": 50,
                      "freeMonthlyQuotaBytes": 2147483648,
                      "plans": [
                        {"id": "m1", "interval": "month", "unitAmount": 999, "currency": "usd", "formattedPrice": "$9.99"},
                        {"id": "y1", "interval": "year", "unitAmount": 5999, "currency": "usd", "formattedPrice": "$59.99"}
                      ]
                    }
                """.trimIndent()
                "/v1/billing/stripe/checkout" -> 200 to """{"sessionId":"cs_123","checkoutUrl":"https://checkout.stripe.com/pay/cs_123"}"""
                "/v1/billing/status" -> 200 to """
                    {
                      "plan": "paid",
                      "billingAccountToken": "bat-1",
                      "quota": {"month": "2026-04", "usedBytes": 100, "limitBytes": null, "exceeded": false, "resetsAtMs": 1777593600000}
                    }
                """.trimIndent()
                else -> 404 to "{}"
            }
        }.use { server ->
            val stripe = StripeBilling(server.createControlApi())
            val catalog = stripe.fetchBillingPlans()
            assertNotNull(catalog)
            assertTrue(catalog.available)
            assertEquals(50, catalog.discountPercent)

            val checkout = stripe.createCheckoutSession(BillingInterval.YEARLY)
            assertNotNull(checkout)
            assertEquals("https://checkout.stripe.com/pay/cs_123", checkout.checkoutUrl)
            assertTrue(server.requests.last().body.contains("yearly"))

            val entitlement = stripe.fetchEntitlementStatus()
            assertNotNull(entitlement)
            assertTrue(entitlement.isPaid)
            assertEquals("bat-1", entitlement.billingAccountToken)
        }

        FakeControlApiServer { 503 to """{"error":"unavailable"}""" }.use { server ->
            val stripe = StripeBilling(server.createControlApi())
            assertNull(stripe.fetchBillingPlans())
            assertNull(stripe.createCheckoutSession(BillingInterval.MONTHLY))
            assertNull(stripe.fetchEntitlementStatus())
        }
    }

    @Test
    fun fetchesAndReportsQuotaDeltas() {
        FakeControlApiServer { req ->
            when (req.path) {
                "/v1/quota" -> 200 to """{"month":"2026-04","usedBytes":500,"limitBytes":2147483648,"exceeded":false,"resetsAtMs":1777593600000}"""
                "/v1/quota/report" -> 200 to """{"month":"2026-04","usedBytes":1500,"limitBytes":2147483648,"exceeded":false,"resetsAtMs":1777593600000}"""
                else -> 404 to "{}"
            }
        }.use { server ->
            val stripe = StripeBilling(server.createControlApi())
            val fetched = stripe.fetchQuotaStatus()
            assertNotNull(fetched)
            assertEquals(500L, fetched.usedBytes)
            assertFalse(fetched.exceeded)

            // Non-positive delta delegates to GET /v1/quota
            val zeroReport = stripe.reportQuotaDelta(0L)
            assertNotNull(zeroReport)
            assertEquals("/v1/quota", server.requests.last().path)

            val reported = stripe.reportQuotaDelta(1_000L)
            assertNotNull(reported)
            assertEquals(1_500L, reported.usedBytes)
            assertEquals("/v1/quota/report", server.requests.last().path)
            assertTrue(server.requests.last().body.contains("1000"))
        }
    }
}
