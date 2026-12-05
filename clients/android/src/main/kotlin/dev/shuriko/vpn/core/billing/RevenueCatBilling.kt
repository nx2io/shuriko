package dev.shuriko.vpn.core.billing

import android.app.Activity
import android.util.Log
import com.revenuecat.purchases.CacheFetchPolicy
import com.revenuecat.purchases.CustomerInfo
import com.revenuecat.purchases.Offering
import com.revenuecat.purchases.Package
import com.revenuecat.purchases.PurchaseParams
import com.revenuecat.purchases.Purchases
import com.revenuecat.purchases.PurchasesError
import com.revenuecat.purchases.PurchasesErrorCode
import com.revenuecat.purchases.PurchasesException
import com.revenuecat.purchases.awaitCustomerInfo
import com.revenuecat.purchases.awaitLogIn
import com.revenuecat.purchases.awaitLogOut
import com.revenuecat.purchases.awaitOfferings
import com.revenuecat.purchases.awaitPurchase
import com.revenuecat.purchases.awaitRestore
import com.revenuecat.purchases.interfaces.UpdatedCustomerInfoListener
import com.revenuecat.purchases.models.SubscriptionOption
import dev.shuriko.vpn.connect.BillingEntitlementStatus
import dev.shuriko.vpn.connect.DynamicBillingCatalog
import dev.shuriko.vpn.connect.StripeBillingParser
import dev.shuriko.vpn.core.network.ControlApi
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withContext

/**
 * Snapshot of the local RevenueCat SDK state for reactive UI updates.
 * Backend Control API remains the authority for minting paid RSAPBSSA blind tokens.
 */
data class RevenueCatSnapshot(
    val isConfigured: Boolean = false,
    val appUserId: String? = null,
    val hasActiveProEntitlement: Boolean = false,
    val activeProductId: String? = null,
    val expirationDateMs: Long? = null,
    val willRenew: Boolean = false,
    val currentOffering: Offering? = null,
)

sealed interface RevenueCatRestoreOutcome {
    data class ActivePro(val customerInfo: CustomerInfo) : RevenueCatRestoreOutcome
    data class NoActiveSubscription(val customerInfo: CustomerInfo) : RevenueCatRestoreOutcome
    data class Failed(val errorCode: PurchasesErrorCode?, val message: String) : RevenueCatRestoreOutcome
}

sealed interface RevenueCatCatalogResult {
    data class Loaded(val catalog: DynamicBillingCatalog) : RevenueCatCatalogResult
    data class Unavailable(
        val diagnostic: String,
        val errorCode: PurchasesErrorCode? = null,
    ) : RevenueCatCatalogResult
}

sealed interface RevenueCatPurchaseOutcome {
    data class Purchased(
        val customerInfo: CustomerInfo,
        val hasActivePro: Boolean,
    ) : RevenueCatPurchaseOutcome

    data object Cancelled : RevenueCatPurchaseOutcome

    data class Failed(
        val errorCode: PurchasesErrorCode?,
        val message: String,
    ) : RevenueCatPurchaseOutcome
}

sealed interface RevenueCatOfferingOutcome {
    data class Loaded(val offering: Offering) : RevenueCatOfferingOutcome
    data class Unavailable(
        val diagnostic: String,
        val errorCode: PurchasesErrorCode? = null,
    ) : RevenueCatOfferingOutcome
}

/**
 * Native Android RevenueCat manager for Shuriko VPN.
 *
 * - Entitlement ID: `shuriko_pro`
 * - Packages / products: `yearly` (`$rc_annual`) and `monthly` (`$rc_monthly`)
 * - Identity: bound exclusively to Shuriko's opaque `billingAccountToken` UUID (never email)
 * - Sync: calls `POST /v1/billing/revenuecat/sync` so Shuriko's Control Plane immediately
 *   updates `plan = "paid"` and unlocks paid blind tokens + removes the 2 GB/month cap.
 */
class RevenueCatBilling(
    private val api: ControlApi,
    private val onEntitlementChanged: (hasActivePro: Boolean, customerInfo: CustomerInfo) -> Unit = { _, _ -> },
) {
    companion object {
        const val ENTITLEMENT_SHURIKO_PRO = "shuriko_pro"
        const val PACKAGE_ID_YEARLY = "yearly"
        const val PACKAGE_ID_MONTHLY = "monthly"
    }

    private val mutableSnapshot = MutableStateFlow(
        RevenueCatSnapshot(
            isConfigured = Purchases.isConfigured,
            currentOffering = RevenueCatPreloadCache.cachedOffering,
        ),
    )
    val snapshot: StateFlow<RevenueCatSnapshot> = mutableSnapshot.asStateFlow()

    val isConfigured: Boolean
        get() = Purchases.isConfigured

    private var listenerAttached = false

    fun attachListener() {
        if (!Purchases.isConfigured || listenerAttached) return
        listenerAttached = true
        Purchases.sharedInstance.updatedCustomerInfoListener = UpdatedCustomerInfoListener { info ->
            applyCustomerInfo(info, notifyCallback = true)
        }
    }

    fun isUserIdentified(billingAccountToken: String?): Boolean {
        if (!Purchases.isConfigured || billingAccountToken.isNullOrBlank()) return false
        val normalized = billingAccountToken.trim().lowercase()
        return runCatching {
            val purchases = Purchases.sharedInstance
            purchases.appUserID.equals(normalized, ignoreCase = true) && !purchases.isAnonymous
        }.getOrDefault(false)
    }

    /**
     * Associates RevenueCat with Shuriko's opaque `billingAccountToken` UUID so subscriptions
     * roam across devices while keeping user email addresses completely out of RevenueCat.
     */
    suspend fun identifyUser(billingAccountToken: String): CustomerInfo? {
        if (!Purchases.isConfigured) return null
        val normalized = billingAccountToken.trim().lowercase()
        if (normalized.isEmpty()) return null
        return runCatching {
            val purchases = Purchases.sharedInstance
            if (purchases.appUserID.equals(normalized, ignoreCase = true) && !purchases.isAnonymous) {
                val info = purchases.awaitCustomerInfo(CacheFetchPolicy.CACHED_OR_FETCHED)
                applyCustomerInfo(info, notifyCallback = false)
                info
            } else {
                val result = purchases.awaitLogIn(normalized)
                applyCustomerInfo(result.customerInfo, notifyCallback = false)
                result.customerInfo
            }
        }.getOrNull()
    }

    /**
     * Resets RevenueCat to a fresh anonymous ID when the user signs out or deletes their account.
     */
    suspend fun logOut() {
        if (!Purchases.isConfigured) return
        runCatching {
            val purchases = Purchases.sharedInstance
            if (!purchases.isAnonymous) {
                val info = purchases.awaitLogOut()
                applyCustomerInfo(info, notifyCallback = false)
            } else {
                mutableSnapshot.value = RevenueCatSnapshot(isConfigured = true)
            }
        }
    }

    /**
     * Fetches the latest CustomerInfo directly from RevenueCat servers.
     */
    suspend fun refreshCustomerInfo(): CustomerInfo? {
        if (!Purchases.isConfigured) return null
        return runCatching {
            val info = Purchases.sharedInstance.awaitCustomerInfo(CacheFetchPolicy.FETCH_CURRENT)
            applyCustomerInfo(info, notifyCallback = false)
            info
        }.getOrNull()
    }

    /**
     * Restores previous Google Play purchases linked to this device's Play account.
     */
    suspend fun restorePurchases(): RevenueCatRestoreOutcome {
        if (!Purchases.isConfigured) {
            return RevenueCatRestoreOutcome.Failed(
                errorCode = null,
                message = "In-app billing is not configured on this build.",
            )
        }
        return try {
            val info = Purchases.sharedInstance.awaitRestore()
            applyCustomerInfo(info, notifyCallback = false)
            if (hasShurikoPro(info)) {
                RevenueCatRestoreOutcome.ActivePro(info)
            } else {
                RevenueCatRestoreOutcome.NoActiveSubscription(info)
            }
        } catch (err: PurchasesException) {
            RevenueCatRestoreOutcome.Failed(
                errorCode = err.code,
                message = humanReadableError(err.error),
            )
        } catch (err: Exception) {
            RevenueCatRestoreOutcome.Failed(
                errorCode = null,
                message = err.message ?: "Could not restore purchases.",
            )
        }
    }

    /**
     * Initiates a Google Play purchase for a specific RevenueCat [Package], optionally targeting
     * the exact resolved [SubscriptionOption] (e.g., an eligible introductory welcome discount).
     * Works seamlessly for both anonymous and identified RevenueCat users.
     */
    suspend fun purchasePackage(
        activity: Activity,
        rcPackage: Package,
        subscriptionOption: SubscriptionOption? = null,
    ): RevenueCatPurchaseOutcome {
        if (!Purchases.isConfigured) {
            return RevenueCatPurchaseOutcome.Failed(
                errorCode = null,
                message = "In-app billing is not configured on this build.",
            )
        }
        return try {
            val purchaseParams = if (subscriptionOption != null) {
                PurchaseParams.Builder(activity, subscriptionOption).build()
            } else {
                PurchaseParams.Builder(activity, rcPackage).build()
            }
            val result = Purchases.sharedInstance.awaitPurchase(purchaseParams)
            applyCustomerInfo(result.customerInfo, notifyCallback = false)
            RevenueCatPurchaseOutcome.Purchased(
                customerInfo = result.customerInfo,
                hasActivePro = hasShurikoPro(result.customerInfo),
            )
        } catch (err: PurchasesException) {
            if (err.code == PurchasesErrorCode.PurchaseCancelledError) {
                RevenueCatPurchaseOutcome.Cancelled
            } else {
                RevenueCatPurchaseOutcome.Failed(
                    errorCode = err.code,
                    message = humanReadableError(err.error),
                )
            }
        } catch (err: Exception) {
            RevenueCatPurchaseOutcome.Failed(
                errorCode = null,
                message = err.message ?: "Subscription could not be completed. Please try again.",
            )
        }
    }

    /**
     * Fetches the current RevenueCat [Offering] directly for the custom onboarding paywall,
     * returning a structured diagnostic message when unavailable.
     */
    suspend fun fetchCurrentOfferingOutcome(forceRefresh: Boolean = false): RevenueCatOfferingOutcome {
        if (!Purchases.isConfigured) {
            return RevenueCatOfferingOutcome.Unavailable(
                diagnostic = "Google Play Billing is not configured on this build (REVENUECAT_API_KEY is empty).",
            )
        }
        if (!forceRefresh) {
            val cached = snapshot.value.currentOffering?.takeIf { it.availablePackages.isNotEmpty() }
                ?: RevenueCatPreloadCache.cachedOffering?.takeIf { it.availablePackages.isNotEmpty() }
            if (cached != null) {
                mutableSnapshot.value = mutableSnapshot.value.copy(
                    isConfigured = true,
                    currentOffering = cached,
                )
                return RevenueCatOfferingOutcome.Loaded(cached)
            }
        }
        return try {
            val offerings = Purchases.sharedInstance.awaitOfferings()
            val current = RevenueCatPreloadCache.resolveCurrentOffering(offerings)
            if (current == null || current.availablePackages.isEmpty()) {
                RevenueCatOfferingOutcome.Unavailable(
                    diagnostic = "No active subscription plans are available in the current RevenueCat offering.",
                )
            } else {
                mutableSnapshot.value = mutableSnapshot.value.copy(
                    isConfigured = true,
                    currentOffering = current,
                )
                RevenueCatPreloadCache.publishOffering(current)
                RevenueCatOfferingOutcome.Loaded(current)
            }
        } catch (err: PurchasesException) {
            RevenueCatOfferingOutcome.Unavailable(
                diagnostic = humanReadableError(err.error).ifBlank { err.message },
                errorCode = err.code,
            )
        } catch (err: Exception) {
            RevenueCatOfferingOutcome.Unavailable(
                diagnostic = err.message ?: "Could not load subscription plans.",
            )
        }
    }

    /**
     * Saves custom RevenueCat subscriber attributes (e.g., onboarding VPN use-case goals).
     */
    fun setSubscriberAttributes(attributes: Map<String, String>) {
        if (!Purchases.isConfigured || attributes.isEmpty()) return
        runCatching {
            Purchases.sharedInstance.setAttributes(attributes)
        }.onFailure { err ->
            Log.w("ShurikoBilling", "Failed to set RevenueCat attributes: ${err.message}")
        }
    }

    /**
     * Checks whether this Play Store account already holds an active Shuriko Pro entitlement
     * (e.g., after reinstalling the app).
     */
    suspend fun checkExistingProOnReinstall(): Boolean {
        if (!Purchases.isConfigured) return false
        val currentInfo = refreshCustomerInfo()
        if (hasShurikoPro(currentInfo)) return true
        return when (restorePurchases()) {
            is RevenueCatRestoreOutcome.ActivePro -> true
            else -> false
        }
    }

    /**
     * Queries RevenueCat Offerings and maps the configured `yearly` and `monthly` packages
     * into live localized [DynamicBillingCatalog] offers without hardcoded fallback prices.
     */
    suspend fun fetchLiveCatalog(): DynamicBillingCatalog? {
        return (fetchLiveCatalogResult() as? RevenueCatCatalogResult.Loaded)?.catalog
    }

    suspend fun fetchLiveCatalogResult(): RevenueCatCatalogResult {
        if (!Purchases.isConfigured) {
            val detail = "RevenueCat SDK not configured (check REVENUECAT_API_KEY at build time)."
            Log.w("ShurikoBilling", detail)
            return RevenueCatCatalogResult.Unavailable(diagnostic = detail)
        }
        val offerings = try {
            Purchases.sharedInstance.awaitOfferings()
        } catch (err: PurchasesException) {
            val extra = err.underlyingErrorMessage?.takeIf { it.isNotBlank() }?.let { " ($it)" }.orEmpty()
            val detail = "RevenueCat ${err.code}: ${err.message}$extra"
            Log.w("ShurikoBilling", "awaitOfferings failed: $detail")
            return RevenueCatCatalogResult.Unavailable(diagnostic = detail, errorCode = err.code)
        } catch (err: Exception) {
            val detail = "RevenueCat offerings error: ${err.message ?: err.javaClass.simpleName}"
            Log.w("ShurikoBilling", detail, err)
            return RevenueCatCatalogResult.Unavailable(diagnostic = detail)
        }

        val current = RevenueCatPreloadCache.resolveCurrentOffering(offerings)
        if (current == null) {
            val detail = "RevenueCat returned 0 offerings. Confirm a Current Offering is set for this app."
            Log.w("ShurikoBilling", detail)
            return RevenueCatCatalogResult.Unavailable(diagnostic = detail)
        }

        mutableSnapshot.value = mutableSnapshot.value.copy(
            isConfigured = true,
            currentOffering = current,
        )

        if (current.availablePackages.isEmpty()) {
            val detail = "Offering '${current.identifier}' has 0 Play Store packages. Verify the APK is signed and uploaded to a Google Play testing track, and Play products are attached to this offering."
            Log.w("ShurikoBilling", detail)
            return RevenueCatCatalogResult.Unavailable(diagnostic = detail)
        }

        RevenueCatPreloadCache.publishOffering(current)

        val catalog = RevenueCatCatalogMapper.mapOfferingToCatalog(current)
        if (catalog == null) {
            val pkgSummary = current.availablePackages.joinToString { "${it.identifier}:${it.product.id}" }
            val detail = "Offering '${current.identifier}' packages [$pkgSummary] did not match monthly/yearly plans."
            Log.w("ShurikoBilling", detail)
            return RevenueCatCatalogResult.Unavailable(diagnostic = detail)
        }

        return RevenueCatCatalogResult.Loaded(catalog)
    }

    /**
     * Returns the already-cached Current Offering immediately if loaded, joins an in-flight
     * launch preload if running, or fetches once before presenting the Paywall so presentation
     * has zero loading-skeleton flash.
     */
    suspend fun ensureCurrentOfferingCached(): Offering? {
        snapshot.value.currentOffering
            ?.takeIf { it.availablePackages.isNotEmpty() }
            ?.let { return it }

        RevenueCatPreloadCache.cachedOffering?.let { preloaded ->
            mutableSnapshot.value = mutableSnapshot.value.copy(
                isConfigured = true,
                currentOffering = preloaded,
            )
            return preloaded
        }

        val preloadState = RevenueCatPreloadCache.state.value
        if (preloadState is PaywallPreloadState.Loading) {
            val settled = RevenueCatPreloadCache.state.first { it !is PaywallPreloadState.Loading }
            if (settled is PaywallPreloadState.Ready) {
                mutableSnapshot.value = mutableSnapshot.value.copy(
                    isConfigured = true,
                    currentOffering = settled.offering,
                )
                return settled.offering
            }
        }

        fetchLiveCatalogResult()
        return snapshot.value.currentOffering
    }

    /**
     * Asks Shuriko's Control Plane API (`POST /v1/billing/revenuecat/sync`) to verify
     * this account's `shuriko_pro` entitlement directly against RevenueCat so paid blind
     * tokens and unlimited quota activate immediately without waiting for webhook delivery.
     */
    suspend fun syncWithBackend(): BillingEntitlementStatus? = withContext(Dispatchers.IO) {
        val syncResponse = runCatching { api.post("/v1/billing/revenuecat/sync", "{}") }.getOrNull()
        if (syncResponse != null && syncResponse.status == 200) {
            val parsed = StripeBillingParser.parseEntitlementStatus(syncResponse.body)
            if (parsed != null) return@withContext parsed
        }
        val fallbackResponse = runCatching { api.get("/v1/billing/status") }.getOrNull()
        if (fallbackResponse != null && fallbackResponse.status == 200) {
            return@withContext StripeBillingParser.parseEntitlementStatus(fallbackResponse.body)
        }
        null
    }

    fun hasShurikoPro(customerInfo: CustomerInfo?): Boolean {
        return customerInfo?.entitlements?.get(ENTITLEMENT_SHURIKO_PRO)?.isActive == true
    }

    fun humanReadableError(error: PurchasesError): String = when (error.code) {
        PurchasesErrorCode.PurchaseCancelledError -> ""
        PurchasesErrorCode.NetworkError ->
            "Network error while contacting Google Play. Check your connection and try again."
        PurchasesErrorCode.PaymentPendingError ->
            "Your payment is pending confirmation in Google Play. Pro will unlock automatically once cleared."
        PurchasesErrorCode.ProductAlreadyPurchasedError ->
            "You already own Shuriko Pro on this Google Play account. Tap Restore Purchases to sync it."
        PurchasesErrorCode.StoreProblemError,
        PurchasesErrorCode.PurchaseNotAllowedError,
        -> "Google Play Billing is temporarily unavailable on this device."
        PurchasesErrorCode.ConfigurationError,
        PurchasesErrorCode.InvalidCredentialsError,
        -> "Google Play Billing is temporarily unavailable. Please try again later."
        else -> error.underlyingErrorMessage?.takeIf { it.isNotBlank() }
            ?: error.message.takeIf { it.isNotBlank() }
            ?: "Subscription could not be completed. Please try again."
    }

    private fun applyCustomerInfo(info: CustomerInfo, notifyCallback: Boolean) {
        val proEntitlement = info.entitlements[ENTITLEMENT_SHURIKO_PRO]
        val isActive = proEntitlement?.isActive == true
        mutableSnapshot.value = mutableSnapshot.value.copy(
            isConfigured = true,
            appUserId = info.originalAppUserId,
            hasActiveProEntitlement = isActive,
            activeProductId = proEntitlement?.productIdentifier,
            expirationDateMs = proEntitlement?.expirationDate?.time,
            willRenew = proEntitlement?.willRenew == true,
        )
        if (notifyCallback) {
            onEntitlementChanged(isActive, info)
        }
    }
}
