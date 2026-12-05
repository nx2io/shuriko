package dev.shuriko.vpn.onboarding

import com.revenuecat.purchases.models.InstallmentsInfo
import com.revenuecat.purchases.models.Period
import com.revenuecat.purchases.models.Price
import com.revenuecat.purchases.models.PricingPhase
import com.revenuecat.purchases.models.PurchasingData
import com.revenuecat.purchases.models.RecurrenceMode
import com.revenuecat.purchases.models.SubscriptionOption
import com.revenuecat.purchases.PresentedOfferingContext
import com.revenuecat.purchases.ProductType
import dev.shuriko.vpn.app.model.AppScreen
import dev.shuriko.vpn.app.model.AppUiState
import dev.shuriko.vpn.core.billing.OnboardingIntroOffer
import dev.shuriko.vpn.core.billing.OnboardingPackageParser
import dev.shuriko.vpn.feature.onboarding.model.OnboardingStep
import dev.shuriko.vpn.feature.onboarding.model.VpnUseCase
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import java.time.LocalDate
import java.util.Locale

class OnboardingModelsAndParserTest {

    @Test
    fun onboardingStepsAdvanceAndRewindInOrder() {
        assertEquals(1, OnboardingStep.VALUE_PROP.stepNumber)
        assertNull(OnboardingStep.VALUE_PROP.previous())
        assertEquals(OnboardingStep.PERSONALIZATION, OnboardingStep.VALUE_PROP.next())

        assertEquals(OnboardingStep.VALUE_PROP, OnboardingStep.PERSONALIZATION.previous())
        assertEquals(OnboardingStep.TRUST, OnboardingStep.PERSONALIZATION.next())

        assertEquals(OnboardingStep.PERSONALIZATION, OnboardingStep.TRUST.previous())
        assertEquals(OnboardingStep.PERMISSIONS, OnboardingStep.TRUST.next())

        assertEquals(OnboardingStep.TRUST, OnboardingStep.PERMISSIONS.previous())
        assertEquals(OnboardingStep.PAYWALL, OnboardingStep.PERMISSIONS.next())

        assertEquals(OnboardingStep.PERMISSIONS, OnboardingStep.PAYWALL.previous())
        assertNull(OnboardingStep.PAYWALL.next())
        assertEquals(5, OnboardingStep.PAYWALL.stepNumber)
    }

    @Test
    fun vpnUseCasesRoundTripFromStorageKeys() {
        val keys = setOf("streaming", "public_wifi", "gaming", "unknown_key")
        val restored = VpnUseCase.fromKeys(keys)
        assertEquals(
            setOf(VpnUseCase.STREAMING, VpnUseCase.PUBLIC_WIFI, VpnUseCase.GAMING),
            restored,
        )
    }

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
        assertEquals("$24.99", resolved?.price?.formatted)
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
    fun freshAppUiStateDefaultsToOnboardingAndDismissiblePaywall() {
        val state = AppUiState()
        assertEquals(AppScreen.ONBOARDING, state.screen)
        assertTrue(state.onboarding.paywallDismissible)
        assertEquals(OnboardingStep.VALUE_PROP, state.onboarding.currentStep)
    }

    private class FakeSubscriptionOption(
        override val id: String,
        override val pricingPhases: List<PricingPhase>,
        override val tags: List<String> = emptyList(),
        override val presentedOfferingIdentifier: String? = null,
        override val presentedOfferingContext: PresentedOfferingContext? = null,
        override val installmentsInfo: InstallmentsInfo? = null,
    ) : SubscriptionOption {
        override val purchasingData: PurchasingData = object : PurchasingData {
            override val productId: String = "shuriko_pro_yearly"
            override val productType: ProductType = ProductType.SUBS
        }
    }
}
