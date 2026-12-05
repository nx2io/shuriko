package dev.shuriko.vpn.core.billing

import com.revenuecat.purchases.Offering
import com.revenuecat.purchases.Package
import com.revenuecat.purchases.PackageType
import com.revenuecat.purchases.models.Period
import dev.shuriko.vpn.connect.BillingInterval
import dev.shuriko.vpn.connect.DynamicBillingCatalog
import dev.shuriko.vpn.connect.DynamicPlanOffer
import dev.shuriko.vpn.connect.FREE_MONTHLY_QUOTA_BYTES
import java.text.NumberFormat
import java.util.Currency
import kotlin.math.roundToInt

/**
 * Pure mapper converting a RevenueCat [Offering] into localized [DynamicBillingCatalog] offers.
 */
internal object RevenueCatCatalogMapper {

    fun mapOfferingToCatalog(offering: Offering): DynamicBillingCatalog? {
        val yearlyPkg = resolveYearlyPackage(offering)
        val monthlyPkg = resolveMonthlyPackage(offering)
        val yearlyOffer = yearlyPkg?.toDynamicOffer(BillingInterval.YEARLY)
        val monthlyOffer = monthlyPkg?.toDynamicOffer(BillingInterval.MONTHLY)

        if (yearlyOffer == null && monthlyOffer == null) {
            return null
        }

        val discountPercent = computeYearlyDiscountPercent(monthlyOffer, yearlyOffer)
        return DynamicBillingCatalog(
            available = true,
            monthly = monthlyOffer,
            yearly = yearlyOffer,
            discountPercent = discountPercent,
            freeMonthlyQuotaBytes = FREE_MONTHLY_QUOTA_BYTES,
        )
    }

    private fun resolveYearlyPackage(offering: Offering): Package? {
        return offering.annual
            ?: offering.availablePackages.firstOrNull { pkg ->
                val period = pkg.product.period
                pkg.packageType == PackageType.ANNUAL ||
                    pkg.identifier.equals(RevenueCatBilling.PACKAGE_ID_YEARLY, ignoreCase = true) ||
                    pkg.identifier.contains("year", ignoreCase = true) ||
                    pkg.identifier.contains("annual", ignoreCase = true) ||
                    pkg.product.id.contains("year", ignoreCase = true) ||
                    pkg.product.id.contains("annual", ignoreCase = true) ||
                    period?.unit == Period.Unit.YEAR ||
                    (period?.unit == Period.Unit.MONTH && period.value == 12)
            }
    }

    private fun resolveMonthlyPackage(offering: Offering): Package? {
        return offering.monthly
            ?: offering.availablePackages.firstOrNull { pkg ->
                val period = pkg.product.period
                pkg.packageType == PackageType.MONTHLY ||
                    pkg.identifier.equals(RevenueCatBilling.PACKAGE_ID_MONTHLY, ignoreCase = true) ||
                    pkg.identifier.contains("month", ignoreCase = true) ||
                    pkg.product.id.contains("month", ignoreCase = true) ||
                    (period?.unit == Period.Unit.MONTH && period.value == 1)
            }
    }

    private fun Package.toDynamicOffer(interval: BillingInterval): DynamicPlanOffer {
        val price = product.price
        val amountMicros = price.amountMicros
        val unitAmountCents = (amountMicros / 10_000L).coerceAtLeast(0L)
        val currencyCode = price.currencyCode
        val eqMonthly = if (interval == BillingInterval.YEARLY && amountMicros > 0L) {
            formatCurrencyAmount((amountMicros / 1_000_000.0) / 12.0, currencyCode)
        } else {
            null
        }
        return DynamicPlanOffer(
            id = product.id,
            interval = interval,
            unitAmount = unitAmountCents,
            currency = currencyCode,
            formattedPrice = price.formatted,
            equivalentMonthlyFormatted = eqMonthly,
        )
    }

    private fun computeYearlyDiscountPercent(
        monthly: DynamicPlanOffer?,
        yearly: DynamicPlanOffer?,
    ): Int? {
        if (monthly == null || yearly == null) return null
        if (!monthly.currency.equals(yearly.currency, ignoreCase = true)) return null
        if (monthly.unitAmount <= 0L || yearly.unitAmount <= 0L) return null
        val annualized = monthly.unitAmount * 12L
        if (annualized <= yearly.unitAmount) return null
        return (((annualized - yearly.unitAmount).toDouble() / annualized.toDouble()) * 100.0)
            .roundToInt()
            .takeIf { it > 0 }
    }

    private fun formatCurrencyAmount(amount: Double, currencyCode: String): String {
        return runCatching {
            val formatter = NumberFormat.getCurrencyInstance()
            formatter.currency = Currency.getInstance(currencyCode)
            formatter.format(amount)
        }.getOrElse {
            String.format("%.2f %s", amount, currencyCode)
        }
    }
}
