package dev.shuriko.vpn.core.billing

import android.app.Activity
import android.util.Log
import dev.shuriko.vpn.BuildConfig
import dev.shuriko.vpn.connect.BillingEntitlementStatus
import dev.shuriko.vpn.connect.BillingInterval
import dev.shuriko.vpn.connect.DynamicBillingCatalog
import dev.shuriko.vpn.connect.QuotaSnapshot
import dev.shuriko.vpn.core.network.AppCheckTokenProvider
import dev.shuriko.vpn.core.network.ControlApi
import dev.shuriko.vpn.feature.pro.model.BillingProviderSource
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import dev.shuriko.vpn.core.json.optString
import dev.shuriko.vpn.core.json.parseJsonObject

data class BillingSyncResult(
    val plan: String,
    val billingAccountToken: String?,
    val quota: QuotaSnapshot?,
    val syncedFromRevenueCat: Boolean,
)

data class LoadedPlansResult(
    val catalog: DynamicBillingCatalog,
    val provider: BillingProviderSource,
    val preferredInterval: BillingInterval,
)

sealed interface LoadPlansOutcome {
    data class Loaded(val result: LoadedPlansResult) : LoadPlansOutcome
    data class Unavailable(val diagnostic: String?) : LoadPlansOutcome
}

sealed interface StripeCheckoutResult {
    data class DevActivated(val plan: String, val fromCheckout: Boolean) : StripeCheckoutResult
    data class CheckoutPending(val openedInBrowser: Boolean, val checkoutUrl: String) : StripeCheckoutResult
    data class DevFailed(val status: Int) : StripeCheckoutResult
    data object Unavailable : StripeCheckoutResult
}

/**
 * Coordinates billing and monthly quota operations across RevenueCat and Stripe APIs.
 */
class BillingCoordinator(
    private val api: ControlApi,
) {
    suspend fun ensureBillingAccountToken(
        existingToken: String?,
        stripeBilling: StripeBilling,
    ): String? {
        if (!existingToken.isNullOrBlank()) return existingToken
        if (api.session.isNullOrBlank()) return null
        val status = fetchEntitlementStatus(stripeBilling)
        return status?.billingAccountToken?.takeIf { it.isNotBlank() }
    }

    suspend fun fetchEntitlementStatus(stripeBilling: StripeBilling): BillingEntitlementStatus? =
        withContext(Dispatchers.IO) {
            runCatching {
                AppCheckTokenProvider.refresh(api)
                stripeBilling.fetchEntitlementStatus()
            }.getOrNull()
        }

    suspend fun syncEntitlementAndQuota(
        isGuest: Boolean,
        existingToken: String?,
        stripeBilling: StripeBilling,
        revenueCatBilling: RevenueCatBilling?,
    ): BillingSyncResult? {
        val status = fetchEntitlementStatus(stripeBilling) ?: return null
        var nextPlan = if (status.isPaid) "paid" else "free"
        var latestQuota = status.quota
        var syncedFromRc = false
        val billingToken = status.billingAccountToken ?: existingToken

        if (revenueCatBilling != null && revenueCatBilling.isConfigured) {
            if (!isGuest && !billingToken.isNullOrBlank()) {
                val rcInfo = revenueCatBilling.identifyUser(billingToken)
                if (revenueCatBilling.hasShurikoPro(rcInfo) && nextPlan != "paid") {
                    val synced = withContext(Dispatchers.IO) {
                        runCatching {
                            AppCheckTokenProvider.refresh(api)
                            revenueCatBilling.syncWithBackend()
                        }.getOrNull()
                    }
                    if (synced?.isPaid == true) {
                        nextPlan = "paid"
                        latestQuota = synced.quota ?: latestQuota
                        syncedFromRc = true
                    }
                }
                if (nextPlan != "paid") {
                    withTimeoutOrNull(8_000L) {
                        runCatching { revenueCatBilling.ensureCurrentOfferingCached() }
                    }
                }
            } else if (isGuest && nextPlan != "paid") {
                val hasAnonymousPro = revenueCatBilling.snapshot.value.hasActiveProEntitlement ||
                    revenueCatBilling.hasShurikoPro(revenueCatBilling.refreshCustomerInfo())
                if (hasAnonymousPro) {
                    nextPlan = "paid"
                    syncedFromRc = true
                }
            }
        }

        return BillingSyncResult(
            plan = nextPlan,
            billingAccountToken = billingToken,
            quota = latestQuota,
            syncedFromRevenueCat = syncedFromRc,
        )
    }

    suspend fun reportQuotaDelta(
        deltaBytes: Long,
        stripeBilling: StripeBilling,
    ): QuotaSnapshot? = withContext(Dispatchers.IO) {
        runCatching {
            AppCheckTokenProvider.refresh(api)
            stripeBilling.reportQuotaDelta(deltaBytes)
        }.getOrNull()
    }

    suspend fun loadLivePlans(
        isGuest: Boolean,
        existingToken: String?,
        revenueCatBilling: RevenueCatBilling,
        stripeBilling: StripeBilling,
        onTokenResolved: (String) -> Unit,
    ): LoadPlansOutcome {
        if (revenueCatBilling.isConfigured && !isGuest) {
            val token = ensureBillingAccountToken(existingToken, stripeBilling)
            if (!token.isNullOrBlank()) {
                onTokenResolved(token)
                revenueCatBilling.identifyUser(token)
            }
        }

        val rcOutcome = if (revenueCatBilling.isConfigured) {
            withTimeoutOrNull(12_000L) { revenueCatBilling.fetchLiveCatalogResult() }
                ?: RevenueCatCatalogResult.Unavailable("Timed out waiting for RevenueCat/Google Play offerings (12s).")
        } else {
            RevenueCatCatalogResult.Unavailable("RevenueCat SDK not configured (REVENUECAT_API_KEY was empty at build time).")
        }

        if (rcOutcome is RevenueCatCatalogResult.Loaded) {
            val rcCatalog = rcOutcome.catalog
            if (rcCatalog.available && (rcCatalog.monthly != null || rcCatalog.yearly != null)) {
                val preferred = if (rcCatalog.yearly != null) BillingInterval.YEARLY else BillingInterval.MONTHLY
                return LoadPlansOutcome.Loaded(
                    LoadedPlansResult(
                        catalog = rcCatalog,
                        provider = BillingProviderSource.REVENUECAT,
                        preferredInterval = preferred,
                    ),
                )
            }
        }

        val diagnostic = (rcOutcome as? RevenueCatCatalogResult.Unavailable)?.diagnostic
        if (!diagnostic.isNullOrBlank()) {
            Log.w("ShurikoBilling", "Google Play pricing unavailable: $diagnostic")
        }
        return LoadPlansOutcome.Unavailable(diagnostic = diagnostic)
    }

    /**
     * External web checkout (Stripe) is strictly disabled on Android to comply with
     * Google Play Payments Policy. In DEV builds only, `/v1/billing/dev` may be used for local testing.
     */
    suspend fun startDevBillingOverride(): StripeCheckoutResult {
        if (BuildConfig.DEV) {
            val response = withContext(Dispatchers.IO) {
                runCatching { api.post("/v1/billing/dev", "{}") }.getOrNull()
            }
            return if (response?.status == 200) {
                val nextPlan = parseJsonObject(response.body).optString("plan", "paid")
                StripeCheckoutResult.DevActivated(plan = nextPlan, fromCheckout = false)
            } else {
                StripeCheckoutResult.DevFailed(status = response?.status ?: 0)
            }
        }
        return StripeCheckoutResult.Unavailable
    }

    suspend fun syncAfterRevenueCatEvent(
        revenueCatBilling: RevenueCatBilling,
        stripeBilling: StripeBilling,
    ): BillingEntitlementStatus? {
        return withContext(Dispatchers.IO) {
            runCatching {
                AppCheckTokenProvider.refresh(api)
                revenueCatBilling.syncWithBackend()
            }.getOrNull()
        } ?: fetchEntitlementStatus(stripeBilling)
    }
}
