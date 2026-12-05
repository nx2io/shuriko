package dev.shuriko.vpn.core.billing

import com.revenuecat.purchases.Offering
import com.revenuecat.purchases.Package
import com.revenuecat.purchases.PackageType
import com.revenuecat.purchases.models.Period
import com.revenuecat.purchases.models.PricingPhase
import com.revenuecat.purchases.models.RecurrenceMode
import com.revenuecat.purchases.models.SubscriptionOption
import dev.shuriko.vpn.connect.BillingInterval
import java.text.NumberFormat
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Currency
import java.util.Locale
import kotlin.math.roundToInt

/**
 * UI-ready representation of a Google Play introductory ("welcome") discount pricing phase
 * returned by RevenueCat for an eligible subscriber.
 */
data class OnboardingIntroOffer(
    val formattedPrice: String,
    val amountMicros: Long,
    val currencyCode: String,
    val discountPercent: Int?,
    val periodCount: Int,
    val periodUnit: Period.Unit,
    val billingCycleCount: Int,
    val equivalentMonthlyFormatted: String?,
    val renewalStartDateFormatted: String?,
) {
    val isMultiCycle: Boolean
        get() = billingCycleCount > 1

    val totalPeriodCount: Int
        get() = periodCount * billingCycleCount
}

/**
 * UI-ready representation of a RevenueCat subscription package including live Google Play
 * pricing, optional free-trial duration, optional welcome introductory discount, and computed
 * billing/renewal transition dates.
 */
data class OnboardingPaywallPlan(
    val packageId: String,
    val productId: String,
    val interval: BillingInterval,
    val formattedPrice: String,
    val equivalentMonthlyFormatted: String?,
    val discountPercent: Int?,
    val hasFreeTrial: Boolean,
    val trialPeriodCount: Int?,
    val trialPeriodUnit: Period.Unit?,
    val billingStartDateFormatted: String?,
    val rcPackage: Package,
    val introOffer: OnboardingIntroOffer? = null,
    val purchaseSubscriptionOption: SubscriptionOption? = null,
) {
    val hasIntroOffer: Boolean
        get() = introOffer != null
}

data class OnboardingPaywallOffering(
    val offeringId: String,
    val plans: List<OnboardingPaywallPlan>,
    val defaultPackageId: String,
) {
    val hasWelcomeDiscount: Boolean
        get() = plans.any { it.hasIntroOffer }

    val maxWelcomeDiscountPercent: Int?
        get() = plans.mapNotNull { it.introOffer?.discountPercent }.maxOrNull()

    val primaryWelcomePlan: OnboardingPaywallPlan?
        get() = plans.firstOrNull { it.interval == BillingInterval.YEARLY && it.hasIntroOffer }
            ?: plans.firstOrNull { it.hasIntroOffer }
}

/**
 * Parses a live RevenueCat [Offering] into transparent [OnboardingPaywallPlan] items with
 * localized prices, introductory welcome discounts, trial lengths, and computed billing dates.
 */
object OnboardingPackageParser {

    fun parseOffering(
        offering: Offering,
        locale: Locale = Locale.getDefault(),
        today: LocalDate = LocalDate.now(),
    ): OnboardingPaywallOffering? {
        if (offering.availablePackages.isEmpty()) return null

        val yearlyPkg = resolveYearlyPackage(offering)
        val monthlyPkg = resolveMonthlyPackage(offering)
        val orderedPackages = buildList {
            if (yearlyPkg != null) add(yearlyPkg to BillingInterval.YEARLY)
            if (monthlyPkg != null && monthlyPkg.identifier != yearlyPkg?.identifier) {
                add(monthlyPkg to BillingInterval.MONTHLY)
            }
            if (isEmpty()) {
                offering.availablePackages.forEach { pkg ->
                    val interval = if (isYearlyPackage(pkg)) BillingInterval.YEARLY else BillingInterval.MONTHLY
                    add(pkg to interval)
                }
            }
        }

        val resolvedOptions = orderedPackages.associate { (pkg, _) ->
            pkg.identifier to resolveSubscriptionOption(pkg)
        }

        val monthlyRegularPrice = monthlyPkg?.let { pkg ->
            resolvedOptions[pkg.identifier]?.fullPricePhase?.price ?: pkg.product.price
        }
        val yearlyRegularPrice = yearlyPkg?.let { pkg ->
            resolvedOptions[pkg.identifier]?.fullPricePhase?.price ?: pkg.product.price
        }
        val yearlyDiscountPercent = computeDiscountPercent(
            monthlyMicros = monthlyRegularPrice?.amountMicros,
            monthlyCurrency = monthlyRegularPrice?.currencyCode,
            yearlyMicros = yearlyRegularPrice?.amountMicros,
            yearlyCurrency = yearlyRegularPrice?.currencyCode,
        )

        val plans = orderedPackages.map { (pkg, interval) ->
            val option = resolvedOptions[pkg.identifier]
            val fullPhase = option?.fullPricePhase
            val regularPrice = fullPhase?.price ?: pkg.product.price
            val regularPeriod = fullPhase?.billingPeriod
                ?: pkg.product.period
                ?: defaultPeriodForInterval(interval)

            val eqMonthly = if (interval == BillingInterval.YEARLY && regularPrice.amountMicros > 0L) {
                formatCurrency((regularPrice.amountMicros / 1_000_000.0) / 12.0, regularPrice.currencyCode, locale)
            } else {
                null
            }

            val freePhase = resolveFreeTrialPhase(pkg, option)
            val trialPeriod = freePhase?.billingPeriod?.takeIf { it.value > 0 && it.unit != Period.Unit.UNKNOWN }
            val billingStart = trialPeriod?.let { period ->
                formatBillingStartDate(today, period, locale)
            }

            val introPhase = resolveIntroDiscountPhase(option, regularPrice.amountMicros, regularPrice.currencyCode, regularPeriod)
            val introOffer = introPhase?.let { phase ->
                buildIntroOffer(
                    introPhase = phase,
                    regularPriceMicros = regularPrice.amountMicros,
                    regularCurrency = regularPrice.currencyCode,
                    regularPeriod = regularPeriod,
                    interval = interval,
                    trialPeriod = trialPeriod,
                    today = today,
                    locale = locale,
                )
            }

            OnboardingPaywallPlan(
                packageId = pkg.identifier,
                productId = pkg.product.id,
                interval = interval,
                formattedPrice = regularPrice.formatted,
                equivalentMonthlyFormatted = eqMonthly,
                discountPercent = if (interval == BillingInterval.YEARLY) yearlyDiscountPercent else null,
                hasFreeTrial = trialPeriod != null,
                trialPeriodCount = trialPeriod?.value,
                trialPeriodUnit = trialPeriod?.unit,
                billingStartDateFormatted = billingStart,
                rcPackage = pkg,
                introOffer = introOffer,
                purchaseSubscriptionOption = option,
            )
        }

        if (plans.isEmpty()) return null

        val defaultId = resolveDefaultPackageId(plans)

        return OnboardingPaywallOffering(
            offeringId = offering.identifier,
            plans = plans,
            defaultPackageId = defaultId,
        )
    }

    internal fun resolveDefaultPackageId(plans: List<OnboardingPaywallPlan>): String {
        return plans.firstOrNull { it.interval == BillingInterval.YEARLY }?.packageId
            ?: plans.first().packageId
    }

    internal fun resolveSubscriptionOption(pkg: Package): SubscriptionOption? {
        val product = pkg.product
        val defaultOption = product.defaultOption
        if (defaultOption != null && hasEligiblePromotionalPhase(defaultOption)) {
            return defaultOption
        }
        val options = product.subscriptionOptions
        return options?.introOffer
            ?: defaultOption
            ?: options?.freeTrial
            ?: options?.basePlan
    }

    internal fun resolveFreeTrialPhase(
        pkg: Package,
        option: SubscriptionOption? = resolveSubscriptionOption(pkg),
    ): PricingPhase? {
        return option?.freePhase
            ?: pkg.product.defaultOption?.freePhase
            ?: pkg.product.subscriptionOptions?.freeTrial?.freePhase
    }

    private fun hasEligiblePromotionalPhase(option: SubscriptionOption): Boolean {
        return option.introPhase != null || option.freePhase != null
    }

    internal fun resolveIntroDiscountPhase(
        option: SubscriptionOption?,
        regularPriceMicros: Long,
        regularCurrency: String,
        regularPeriod: Period,
    ): PricingPhase? {
        if (option == null) return null
        val fullPhase = option.fullPricePhase
        val candidates = buildList {
            option.introPhase?.let(::add)
            option.pricingPhases.forEach { phase ->
                if (phase != fullPhase && phase.recurrenceMode != RecurrenceMode.INFINITE_RECURRING) {
                    if (none { it === phase }) add(phase)
                }
            }
        }
        return candidates.firstOrNull { phase ->
            phase.price.amountMicros > 0L &&
                phase.billingPeriod.value > 0 &&
                phase.billingPeriod.unit != Period.Unit.UNKNOWN &&
                isStrictlyDiscountedPhase(
                    introPriceMicros = phase.price.amountMicros,
                    introCurrency = phase.price.currencyCode,
                    introPeriod = phase.billingPeriod,
                    regularPriceMicros = regularPriceMicros,
                    regularCurrency = regularCurrency,
                    regularPeriod = regularPeriod,
                )
        }
    }

    private fun buildIntroOffer(
        introPhase: PricingPhase,
        regularPriceMicros: Long,
        regularCurrency: String,
        regularPeriod: Period,
        interval: BillingInterval,
        trialPeriod: Period?,
        today: LocalDate,
        locale: Locale,
    ): OnboardingIntroOffer {
        val introPrice = introPhase.price
        val introPeriod = introPhase.billingPeriod
        val cycleCount = when (introPhase.recurrenceMode) {
            RecurrenceMode.FINITE_RECURRING -> (introPhase.billingCycleCount ?: 1).coerceAtLeast(1)
            else -> 1
        }
        val discountPct = computeIntroDiscountPercent(
            introPriceMicros = introPrice.amountMicros,
            introCurrency = introPrice.currencyCode,
            introPeriod = introPeriod,
            regularPriceMicros = regularPriceMicros,
            regularCurrency = regularCurrency,
            regularPeriod = regularPeriod,
        )
        val isAnnualIntroPhase = (introPeriod.unit == Period.Unit.YEAR && introPeriod.value == 1) ||
            (introPeriod.unit == Period.Unit.MONTH && introPeriod.value == 12)
        val eqMonthly = if (interval == BillingInterval.YEARLY && isAnnualIntroPhase && introPrice.amountMicros > 0L) {
            formatCurrency((introPrice.amountMicros / 1_000_000.0) / 12.0, introPrice.currencyCode, locale)
        } else {
            null
        }
        val renewalDate = formatRenewalStartDate(
            today = today,
            trialPeriod = trialPeriod,
            introPeriod = introPeriod,
            introCycleCount = cycleCount,
            locale = locale,
        )
        return OnboardingIntroOffer(
            formattedPrice = introPrice.formatted,
            amountMicros = introPrice.amountMicros,
            currencyCode = introPrice.currencyCode,
            discountPercent = discountPct,
            periodCount = introPeriod.value,
            periodUnit = introPeriod.unit,
            billingCycleCount = cycleCount,
            equivalentMonthlyFormatted = eqMonthly,
            renewalStartDateFormatted = renewalDate,
        )
    }

    internal fun isStrictlyDiscountedPhase(
        introPriceMicros: Long,
        introCurrency: String,
        introPeriod: Period,
        regularPriceMicros: Long,
        regularCurrency: String,
        regularPeriod: Period,
    ): Boolean {
        if (introPriceMicros <= 0L || regularPriceMicros <= 0L) return false
        if (!introCurrency.equals(regularCurrency, ignoreCase = true)) return false
        if (introPeriod.unit == regularPeriod.unit && introPeriod.value == regularPeriod.value) {
            return introPriceMicros < regularPriceMicros
        }
        val introDays = periodToApproxDays(introPeriod) ?: return false
        val regularDays = periodToApproxDays(regularPeriod) ?: return false
        return (introPriceMicros.toDouble() / introDays) < (regularPriceMicros.toDouble() / regularDays)
    }

    internal fun computeIntroDiscountPercent(
        introPriceMicros: Long,
        introCurrency: String,
        introPeriod: Period,
        regularPriceMicros: Long,
        regularCurrency: String,
        regularPeriod: Period,
    ): Int? {
        if (introPriceMicros <= 0L || regularPriceMicros <= 0L) return null
        if (!introCurrency.equals(regularCurrency, ignoreCase = true)) return null
        if (introPeriod.unit == regularPeriod.unit && introPeriod.value == regularPeriod.value) {
            if (introPriceMicros >= regularPriceMicros) return null
            return (((regularPriceMicros - introPriceMicros).toDouble() / regularPriceMicros.toDouble()) * 100.0)
                .roundToInt()
                .takeIf { it > 0 }
        }
        val introDays = periodToApproxDays(introPeriod) ?: return null
        val regularDays = periodToApproxDays(regularPeriod) ?: return null
        val introRatePerDay = introPriceMicros.toDouble() / introDays
        val regularRatePerDay = regularPriceMicros.toDouble() / regularDays
        if (introRatePerDay >= regularRatePerDay) return null
        return (((regularRatePerDay - introRatePerDay) / regularRatePerDay) * 100.0)
            .roundToInt()
            .takeIf { it > 0 }
    }

    internal fun formatBillingStartDate(
        today: LocalDate,
        trialPeriod: Period,
        locale: Locale,
    ): String? {
        val startDate = advanceDate(today, trialPeriod, cycles = 1) ?: return null
        return formatLocalizedDate(startDate, locale)
    }

    internal fun formatRenewalStartDate(
        today: LocalDate,
        trialPeriod: Period?,
        introPeriod: Period,
        introCycleCount: Int = 1,
        locale: Locale,
    ): String? {
        val afterTrial = if (trialPeriod != null && trialPeriod.value > 0 && trialPeriod.unit != Period.Unit.UNKNOWN) {
            advanceDate(today, trialPeriod, cycles = 1) ?: return null
        } else {
            today
        }
        val renewalDate = advanceDate(afterTrial, introPeriod, cycles = introCycleCount.coerceAtLeast(1)) ?: return null
        return formatLocalizedDate(renewalDate, locale)
    }

    private fun advanceDate(base: LocalDate, period: Period, cycles: Int): LocalDate? {
        if (period.value <= 0 || cycles <= 0) return null
        val total = period.value.toLong() * cycles.toLong()
        return when (period.unit) {
            Period.Unit.DAY -> base.plusDays(total)
            Period.Unit.WEEK -> base.plusWeeks(total)
            Period.Unit.MONTH -> base.plusMonths(total)
            Period.Unit.YEAR -> base.plusYears(total)
            Period.Unit.UNKNOWN -> null
        }
    }

    private fun formatLocalizedDate(date: LocalDate, locale: Locale): String =
        runCatching {
            date.format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(locale))
        }.getOrElse { date.toString() }

    private fun periodToApproxDays(period: Period): Double? {
        if (period.value <= 0) return null
        val unitDays = when (period.unit) {
            Period.Unit.DAY -> 1.0
            Period.Unit.WEEK -> 7.0
            Period.Unit.MONTH -> 30.0
            Period.Unit.YEAR -> 365.0
            Period.Unit.UNKNOWN -> return null
        }
        return period.value * unitDays
    }

    private fun defaultPeriodForInterval(interval: BillingInterval): Period = when (interval) {
        BillingInterval.YEARLY -> Period(1, Period.Unit.YEAR, "P1Y")
        BillingInterval.MONTHLY -> Period(1, Period.Unit.MONTH, "P1M")
    }

    private fun resolveYearlyPackage(offering: Offering): Package? =
        offering.annual ?: offering.availablePackages.firstOrNull(::isYearlyPackage)

    private fun resolveMonthlyPackage(offering: Offering): Package? =
        offering.monthly ?: offering.availablePackages.firstOrNull { pkg ->
            val period = pkg.product.period
            pkg.packageType == PackageType.MONTHLY ||
                pkg.identifier.equals(RevenueCatBilling.PACKAGE_ID_MONTHLY, ignoreCase = true) ||
                pkg.identifier.contains("month", ignoreCase = true) ||
                pkg.product.id.contains("month", ignoreCase = true) ||
                (period?.unit == Period.Unit.MONTH && period.value == 1)
        }

    private fun isYearlyPackage(pkg: Package): Boolean {
        val period = pkg.product.period
        return pkg.packageType == PackageType.ANNUAL ||
            pkg.identifier.equals(RevenueCatBilling.PACKAGE_ID_YEARLY, ignoreCase = true) ||
            pkg.identifier.contains("year", ignoreCase = true) ||
            pkg.identifier.contains("annual", ignoreCase = true) ||
            pkg.product.id.contains("year", ignoreCase = true) ||
            pkg.product.id.contains("annual", ignoreCase = true) ||
            period?.unit == Period.Unit.YEAR ||
            (period?.unit == Period.Unit.MONTH && period.value == 12)
    }

    private fun computeDiscountPercent(
        monthlyMicros: Long?,
        monthlyCurrency: String?,
        yearlyMicros: Long?,
        yearlyCurrency: String?,
    ): Int? {
        if (monthlyMicros == null || yearlyMicros == null) return null
        if (monthlyMicros <= 0L || yearlyMicros <= 0L) return null
        if (monthlyCurrency == null || !monthlyCurrency.equals(yearlyCurrency, ignoreCase = true)) return null
        val annualized = monthlyMicros * 12L
        if (annualized <= yearlyMicros) return null
        return (((annualized - yearlyMicros).toDouble() / annualized.toDouble()) * 100.0)
            .roundToInt()
            .takeIf { it > 0 }
    }

    private fun formatCurrency(amount: Double, currencyCode: String, locale: Locale): String {
        return runCatching {
            val formatter = NumberFormat.getCurrencyInstance(locale)
            formatter.currency = Currency.getInstance(currencyCode)
            formatter.format(amount)
        }.getOrElse {
            String.format(locale, "%.2f %s", amount, currencyCode)
        }
    }
}
