package dev.shuriko.vpn.connect

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class StripeCheckoutClientTest {

    @Test
    fun stripeBillingParserExtractsCheckoutSessionEntitlementQuotaAndDynamicPlans() {
        val session = StripeBillingParser.parseCheckoutSession(
            """{"sessionId":"cs_test_123","checkoutUrl":"https://checkout.stripe.com/c/pay/cs_test_123"}""",
        )
        assertEquals("cs_test_123", session?.sessionId)
        assertEquals("https://checkout.stripe.com/c/pay/cs_test_123", session?.checkoutUrl)

        val status = StripeBillingParser.parseEntitlementStatus(
            """{"plan":"free","accessExpiresAt":null,"quota":{"month":"2026-10","usedBytes":1073741824,"limitBytes":5368709120,"remainingBytes":4294967296,"resetsAt":1793491200000,"exceeded":false}}""",
        )
        assertEquals(false, status?.isPaid)
        assertEquals("2026-10", status?.quota?.month)
        assertEquals(1073741824L, status?.quota?.usedBytes)
        assertEquals(false, status?.quota?.exceeded)

        val catalog = StripeBillingParser.parseBillingPlans(
            """{"available":true,"discountPercent":40,"freeMonthlyQuotaBytes":5368709120,"plans":[{"id":"price_m","interval":"month","unitAmount":500,"currency":"usd","formattedPrice":"$5.00"},{"id":"price_y","interval":"year","unitAmount":3600,"currency":"usd","formattedPrice":"$36.00","equivalentMonthlyFormatted":"$3.00"}]}""",
        )
        assertTrue(catalog.available)
        assertEquals(40, catalog.discountPercent)
        assertEquals("$5.00", catalog.monthly?.formattedPrice)
        assertEquals("$36.00", catalog.yearly?.formattedPrice)
        assertEquals("$3.00", catalog.yearly?.equivalentMonthlyFormatted)
    }

    @Test
    fun rejectsUnsafeCheckoutAndManagementUrlsAndParsesOptionalIntroFields() {
        assertNull(
            StripeBillingParser.parseCheckoutSession(
                """{"sessionId":"cs_1","checkoutUrl":"javascript:alert(1)"}""",
            ),
        )
        assertNull(StripeBillingParser.parseCheckoutSession("""{"sessionId":"cs_1"}"""))

        val unescaped = StripeBillingParser.parseCheckoutSession(
            """{"sessionId":"cs_2","checkoutUrl":"https:\/\/pay.rev.cat\/tok","provider":"revenuecat_web"}""",
        )
        assertEquals("https://pay.rev.cat/tok", unescaped?.checkoutUrl)
        assertEquals("revenuecat_web", unescaped?.provider)

        // Management URL must be https://
        val paidWithHttpPortal = StripeBillingParser.parseEntitlementStatus(
            """{"plan":"paid","accessExpiresAt":1900000000000,"managementUrl":"http://insecure.example/portal","billingAccountToken":"tok-1"}""",
        )
        assertEquals(true, paidWithHttpPortal?.isPaid)
        assertNull(paidWithHttpPortal?.managementUrl)
        assertEquals("tok-1", paidWithHttpPortal?.billingAccountToken)

        // Unlimited quota has null limitBytes and remainingBytes
        val unlimitedQuota = StripeBillingParser.parseQuotaSnapshot(
            """{"month":"2026-11","usedBytes":5000,"limitBytes":null,"remainingBytes":null,"resetsAt":1800000000000,"exceeded":false}""",
        )
        assertEquals(5000L, unlimitedQuota?.usedBytes)
        assertNull(unlimitedQuota?.limitBytes)
        assertNull(unlimitedQuota?.remainingBytes)

        // Catalog with available=true but empty plans resolves available=false
        val emptyCatalog = StripeBillingParser.parseBillingPlans(
            """{"available":true,"plans":[]}""",
        )
        assertFalse(emptyCatalog.available)
        assertEquals(FREE_MONTHLY_QUOTA_BYTES, emptyCatalog.freeMonthlyQuotaBytes)

        // Intro & trial fields parsed cleanly
        val introCatalog = StripeBillingParser.parseBillingPlans(
            """{"available":true,"plans":[{"id":"p1","packageId":"${'$'}rc_monthly","interval":"month","unitAmount":999,"currency":"usd","formattedPrice":"$9.99","introUnitAmount":499,"introFormattedPrice":"$4.99","introPeriodDuration":"P1M","introCycleCount":3,"introDiscountPercent":50,"trialPeriodDuration":"P7D"}]}""",
        )
        assertTrue(introCatalog.available)
        assertEquals(499L, introCatalog.monthly?.introUnitAmount)
        assertEquals("$4.99", introCatalog.monthly?.introFormattedPrice)
        assertEquals("P1M", introCatalog.monthly?.introPeriodDuration)
        assertEquals(3, introCatalog.monthly?.introCycleCount)
        assertEquals(50, introCatalog.monthly?.introDiscountPercent)
        assertEquals("P7D", introCatalog.monthly?.trialPeriodDuration)
    }
}
