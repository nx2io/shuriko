package dev.shuriko.vpn.core.billing

import com.revenuecat.purchases.PackageType
import com.revenuecat.purchases.models.Period
import dev.shuriko.vpn.connect.BillingInterval
import dev.shuriko.vpn.connect.FREE_MONTHLY_QUOTA_BYTES
import dev.shuriko.vpn.testutil.AndroidTestFixtures.makeTestOffering
import dev.shuriko.vpn.testutil.AndroidTestFixtures.makeTestPackage
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class RevenueCatCatalogMapperTest {

    @Test
    fun mapsYearlyAndMonthlyPackagesAndComputesDiscountPercent() {
        val yearlyPkg = makeTestPackage(
            identifier = "yearly",
            packageType = PackageType.ANNUAL,
            productId = "shuriko_pro_yearly",
            priceFormatted = "$49.99",
            priceMicros = 49_990_000L,
            currencyCode = "USD",
            period = Period(1, Period.Unit.YEAR, "P1Y"),
        )
        val monthlyPkg = makeTestPackage(
            identifier = "monthly",
            packageType = PackageType.MONTHLY,
            productId = "shuriko_pro_monthly",
            priceFormatted = "$9.99",
            priceMicros = 9_990_000L,
            currencyCode = "USD",
            period = Period(1, Period.Unit.MONTH, "P1M"),
        )

        val catalog = RevenueCatCatalogMapper.mapOfferingToCatalog(
            makeTestOffering("default", listOf(monthlyPkg, yearlyPkg)),
        )
        assertNotNull(catalog)
        assertTrue(catalog.available)
        assertEquals(FREE_MONTHLY_QUOTA_BYTES, catalog.freeMonthlyQuotaBytes)
        assertEquals(BillingInterval.YEARLY, catalog.yearly?.interval)
        assertEquals(4999L, catalog.yearly?.unitAmount)
        assertNotNull(catalog.yearly?.equivalentMonthlyFormatted)
        assertEquals(BillingInterval.MONTHLY, catalog.monthly?.interval)
        assertEquals(999L, catalog.monthly?.unitAmount)
        assertNull(catalog.monthly?.equivalentMonthlyFormatted)
        // (999*12 - 4999) / (999*12) = 58.3% -> 58
        assertEquals(58, catalog.discountPercent)
    }

    @Test
    fun returnsNullWhenNeitherMonthlyNorYearlyPackageMatches() {
        val lifetimeOnly = makeTestPackage(
            identifier = "lifetime",
            packageType = PackageType.LIFETIME,
            productId = "shuriko_lifetime",
            priceFormatted = "$199.00",
            priceMicros = 199_000_000L,
            period = null,
        )
        assertNull(
            RevenueCatCatalogMapper.mapOfferingToCatalog(
                makeTestOffering("default", listOf(lifetimeOnly)),
            ),
        )
    }

    @Test
    fun omitsDiscountWhenCurrenciesDifferOrYearlyIsNotCheaper() {
        val yearlyEur = makeTestPackage(
            identifier = "yearly",
            packageType = PackageType.ANNUAL,
            productId = "shuriko_pro_yearly",
            priceFormatted = "€59.99",
            priceMicros = 59_990_000L,
            currencyCode = "EUR",
            period = Period(1, Period.Unit.YEAR, "P1Y"),
        )
        val monthlyUsd = makeTestPackage(
            identifier = "monthly",
            packageType = PackageType.MONTHLY,
            productId = "shuriko_pro_monthly",
            priceFormatted = "$5.99",
            priceMicros = 5_990_000L,
            currencyCode = "USD",
            period = Period(1, Period.Unit.MONTH, "P1M"),
        )
        val catalog = RevenueCatCatalogMapper.mapOfferingToCatalog(
            makeTestOffering("default", listOf(monthlyUsd, yearlyEur)),
        )
        assertNotNull(catalog)
        assertNull(catalog.discountPercent)
    }
}
