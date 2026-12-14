package dev.shuriko.vpn.core.billing

import com.revenuecat.purchases.PackageType
import com.revenuecat.purchases.models.Period
import com.revenuecat.purchases.models.Price
import com.revenuecat.purchases.models.PricingPhase
import com.revenuecat.purchases.models.RecurrenceMode
import dev.shuriko.vpn.connect.BillingInterval
import dev.shuriko.vpn.testutil.AndroidTestFixtures.makeTestOffering
import dev.shuriko.vpn.testutil.AndroidTestFixtures.makeTestPackage
import dev.shuriko.vpn.testutil.FakeSubscriptionOption
import java.time.LocalDate
import java.util.Locale
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class OnboardingPackageParserTest {

    @Test
    fun billingStartDateComputesAccurateTrialEndDates() {
        val baseDate = LocalDate.of(2026, 3, 10)
        assertEquals(
            "Mar 17, 2026",
            OnboardingPackageParser.formatBillingStartDate(
                today = baseDate,
                trialPeriod = Period(7, Period.Unit.DAY, "P7D"),
                locale = Locale.US,
            ),
        )
        assertEquals(
            "Mar 24, 2026",
            OnboardingPackageParser.formatBillingStartDate(
                today = baseDate,
                trialPeriod = Period(2, Period.Unit.WEEK, "P2W"),
                locale = Locale.US,
            ),
        )
        assertEquals(
            "Apr 10, 2026",
            OnboardingPackageParser.formatBillingStartDate(
                today = baseDate,
                trialPeriod = Period(1, Period.Unit.MONTH, "P1M"),
                locale = Locale.US,
            ),
        )
        assertNull(
            OnboardingPackageParser.formatBillingStartDate(
                today = baseDate,
                trialPeriod = Period(0, Period.Unit.DAY, "P0D"),
                locale = Locale.US,
            ),
        )
        assertNull(
            OnboardingPackageParser.formatBillingStartDate(
                today = baseDate,
                trialPeriod = Period(7, Period.Unit.UNKNOWN, ""),
                locale = Locale.US,
            ),
        )
    }

    @Test
    fun introDiscountPercentComputesSamePeriodAndNormalizedSavings() {
        val oneYear = Period(1, Period.Unit.YEAR, "P1Y")
        val oneMonth = Period(1, Period.Unit.MONTH, "P1M")

        // Yearly intro: $24.99 vs $49.99 -> 50% off
        assertEquals(
            50,
            OnboardingPackageParser.computeIntroDiscountPercent(
                introPriceMicros = 24_990_000L,
                introCurrency = "USD",
                introPeriod = oneYear,
                regularPriceMicros = 49_990_000L,
                regularCurrency = "USD",
                regularPeriod = oneYear,
            ),
        )

        // Monthly intro: $1.99 vs $4.99 -> 60% off
        assertEquals(
            60,
            OnboardingPackageParser.computeIntroDiscountPercent(
                introPriceMicros = 1_990_000L,
                introCurrency = "USD",
                introPeriod = oneMonth,
                regularPriceMicros = 4_990_000L,
                regularCurrency = "USD",
                regularPeriod = oneMonth,
            ),
        )

        // Cross-period intro: $2.00 for 1 month vs $48.00 for 1 year (~49% off daily rate)
        assertEquals(
            49,
            OnboardingPackageParser.computeIntroDiscountPercent(
                introPriceMicros = 2_000_000L,
                introCurrency = "USD",
                introPeriod = oneMonth,
                regularPriceMicros = 48_000_000L,
                regularCurrency = "USD",
                regularPeriod = oneYear,
            ),
        )

        // Non-discounted or mismatched currency yields null and fails strict discount check
        assertNull(
            OnboardingPackageParser.computeIntroDiscountPercent(
                introPriceMicros = 49_990_000L,
                introCurrency = "USD",
                introPeriod = oneYear,
                regularPriceMicros = 49_990_000L,
                regularCurrency = "USD",
                regularPeriod = oneYear,
            ),
        )
        assertFalse(
            OnboardingPackageParser.isStrictlyDiscountedPhase(
                introPriceMicros = 50_000_000L,
                introCurrency = "USD",
                introPeriod = oneYear,
                regularPriceMicros = 49_990_000L,
                regularCurrency = "USD",
                regularPeriod = oneYear,
            ),
        )
        assertFalse(
            OnboardingPackageParser.isStrictlyDiscountedPhase(
                introPriceMicros = 24_990_000L,
                introCurrency = "EUR",
                introPeriod = oneYear,
                regularPriceMicros = 49_990_000L,
                regularCurrency = "USD",
                regularPeriod = oneYear,
            ),
        )
    }

    @Test
    fun ineligibleBasePlanOptionProducesNoIntroDiscountPhase() {
        val oneYear = Period(1, Period.Unit.YEAR, "P1Y")
        val fullPhase = PricingPhase(
            billingPeriod = oneYear,
            recurrenceMode = RecurrenceMode.INFINITE_RECURRING,
            billingCycleCount = null,
            price = Price("$49.99", 49_990_000L, "USD"),
        )
        val basePlanOnlyOption = FakeSubscriptionOption(
            id = "yearly-base",
            pricingPhases = listOf(fullPhase),
        )

        val resolved = OnboardingPackageParser.resolveIntroDiscountPhase(
            option = basePlanOnlyOption,
            regularPriceMicros = fullPhase.price.amountMicros,
            regularCurrency = fullPhase.price.currencyCode,
            regularPeriod = oneYear,
        )
        assertNull(resolved)
    }

    @Test
    fun eligibleIntroOfferOptionResolvesDiscountedPhase() {
        val oneYear = Period(1, Period.Unit.YEAR, "P1Y")
        val introPhase = PricingPhase(
            billingPeriod = oneYear,
            recurrenceMode = RecurrenceMode.FINITE_RECURRING,
            billingCycleCount = 1,
            price = Price("$24.99", 24_990_000L, "USD"),
        )
        val fullPhase = PricingPhase(
            billingPeriod = oneYear,
            recurrenceMode = RecurrenceMode.INFINITE_RECURRING,
            billingCycleCount = null,
            price = Price("$49.99", 49_990_000L, "USD"),
        )
        val introOption = FakeSubscriptionOption(
            id = "yearly-base:welcome-50",
            pricingPhases = listOf(introPhase, fullPhase),
        )

        val resolved = OnboardingPackageParser.resolveIntroDiscountPhase(
            option = introOption,
            regularPriceMicros = fullPhase.price.amountMicros,
            regularCurrency = fullPhase.price.currencyCode,
            regularPeriod = oneYear,
        )
        assertNotNull(resolved)
        assertEquals("$24.99", resolved.price.formatted)
    }

    @Test
    fun renewalStartDateHandlesSingleCycleMultiCycleAndChainedTrialPhases() {
        val baseDate = LocalDate.of(2026, 3, 10)

        // Single-period yearly intro -> full renewal in 1 year
        assertEquals(
            "Mar 10, 2027",
            OnboardingPackageParser.formatRenewalStartDate(
                today = baseDate,
                trialPeriod = null,
                introPeriod = Period(1, Period.Unit.YEAR, "P1Y"),
                introCycleCount = 1,
                locale = Locale.US,
            ),
        )

        // Multi-cycle monthly intro (3 cycles of 1 month) -> full renewal in 3 months
        assertEquals(
            "Jun 10, 2026",
            OnboardingPackageParser.formatRenewalStartDate(
                today = baseDate,
                trialPeriod = null,
                introPeriod = Period(1, Period.Unit.MONTH, "P1M"),
                introCycleCount = 3,
                locale = Locale.US,
            ),
        )

        // Chained 7-day free trial + 3 monthly intro cycles -> Mar 17 + 3 months = Jun 17, 2026
        assertEquals(
            "Jun 17, 2026",
            OnboardingPackageParser.formatRenewalStartDate(
                today = baseDate,
                trialPeriod = Period(7, Period.Unit.DAY, "P7D"),
                introPeriod = Period(1, Period.Unit.MONTH, "P1M"),
                introCycleCount = 3,
                locale = Locale.US,
            ),
        )
    }

    @Test
    fun introOfferModelExposesCycleAndDurationHelpers() {
        val multiCycle = OnboardingIntroOffer(
            formattedPrice = "$1.99",
            amountMicros = 1_990_000L,
            currencyCode = "USD",
            discountPercent = 60,
            periodCount = 1,
            periodUnit = Period.Unit.MONTH,
            billingCycleCount = 3,
            equivalentMonthlyFormatted = null,
            renewalStartDateFormatted = "Jun 10, 2026",
        )
        assertTrue(multiCycle.isMultiCycle)
        assertEquals(3, multiCycle.totalPeriodCount)

        val singleAnnual = OnboardingIntroOffer(
            formattedPrice = "$24.99",
            amountMicros = 24_990_000L,
            currencyCode = "USD",
            discountPercent = 50,
            periodCount = 1,
            periodUnit = Period.Unit.YEAR,
            billingCycleCount = 1,
            equivalentMonthlyFormatted = "$2.08",
            renewalStartDateFormatted = "Mar 10, 2027",
        )
        assertFalse(singleAnnual.isMultiCycle)
        assertEquals(1, singleAnnual.totalPeriodCount)
    }

    @Test
    fun parseOfferingMapsYearlyAndMonthlyPackagesTrialsAndWelcomeDiscounts() {
        val emptyOffering = makeTestOffering("empty", emptyList())
        assertNull(OnboardingPackageParser.parseOffering(emptyOffering))

        val oneYear = Period(1, Period.Unit.YEAR, "P1Y")
        val oneMonth = Period(1, Period.Unit.MONTH, "P1M")
        val sevenDays = Period(7, Period.Unit.DAY, "P7D")

        val trialPhase = PricingPhase(
            billingPeriod = sevenDays,
            recurrenceMode = RecurrenceMode.FINITE_RECURRING,
            billingCycleCount = 1,
            price = Price("$0.00", 0L, "USD"),
        )
        val yearlyIntroPhase = PricingPhase(
            billingPeriod = oneYear,
            recurrenceMode = RecurrenceMode.FINITE_RECURRING,
            billingCycleCount = 1,
            price = Price("$29.99", 29_990_000L, "USD"),
        )
        val yearlyFullPhase = PricingPhase(
            billingPeriod = oneYear,
            recurrenceMode = RecurrenceMode.INFINITE_RECURRING,
            billingCycleCount = null,
            price = Price("$59.99", 59_990_000L, "USD"),
        )
        val yearlyOption = FakeSubscriptionOption(
            id = "yearly-welcome",
            pricingPhases = listOf(trialPhase, yearlyIntroPhase, yearlyFullPhase),
        )
        val yearlyPkg = makeTestPackage(
            identifier = "\$rc_annual",
            packageType = PackageType.ANNUAL,
            productId = "shuriko_pro_yearly",
            priceFormatted = "$59.99",
            priceMicros = 59_990_000L,
            period = oneYear,
            options = listOf(yearlyOption),
            defaultOption = yearlyOption,
        )
        val monthlyPkg = makeTestPackage(
            identifier = "\$rc_monthly",
            packageType = PackageType.MONTHLY,
            productId = "shuriko_pro_monthly",
            priceFormatted = "$9.99",
            priceMicros = 9_990_000L,
            period = oneMonth,
        )

        val parsed = OnboardingPackageParser.parseOffering(
            offering = makeTestOffering("default", listOf(monthlyPkg, yearlyPkg)),
            locale = Locale.US,
            today = LocalDate.of(2026, 3, 10),
        )
        assertNotNull(parsed)
        assertEquals("default", parsed.offeringId)
        assertEquals("\$rc_annual", parsed.defaultPackageId)
        assertTrue(parsed.hasWelcomeDiscount)
        assertEquals(50, parsed.maxWelcomeDiscountPercent)
        assertEquals(BillingInterval.YEARLY, parsed.primaryWelcomePlan?.interval)

        val yearlyPlan = parsed.plans.first { it.interval == BillingInterval.YEARLY }
        assertTrue(yearlyPlan.hasFreeTrial)
        assertEquals(7, yearlyPlan.trialPeriodCount)
        assertEquals(Period.Unit.DAY, yearlyPlan.trialPeriodUnit)
        assertEquals("Mar 17, 2026", yearlyPlan.billingStartDateFormatted)
        assertEquals(50, yearlyPlan.discountPercent)
        assertNotNull(yearlyPlan.equivalentMonthlyFormatted)
        assertEquals("$29.99", yearlyPlan.introOffer?.formattedPrice)
        assertEquals("Mar 17, 2027", yearlyPlan.introOffer?.renewalStartDateFormatted)
    }
}
