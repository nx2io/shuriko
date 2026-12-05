package dev.shuriko.vpn.feature.pro.domain

import com.revenuecat.purchases.CustomerInfo
import com.revenuecat.purchases.PurchasesError
import com.revenuecat.purchases.PurchasesErrorCode
import dev.shuriko.vpn.R
import dev.shuriko.vpn.app.model.AppUiState
import dev.shuriko.vpn.connect.QuotaSnapshot
import dev.shuriko.vpn.core.billing.BillingCoordinator
import dev.shuriko.vpn.core.billing.RevenueCatBilling
import dev.shuriko.vpn.core.billing.RevenueCatRestoreOutcome
import dev.shuriko.vpn.core.billing.StripeBilling
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * Handles RevenueCat purchase completion, purchase restore, paywall errors,
 * and background entitlement updates.
 */
class RevenueCatEventHandler(
    private val scope: CoroutineScope,
    private val uiState: MutableStateFlow<AppUiState>,
    private val coordinator: BillingCoordinator,
    private val hasSession: () -> Boolean,
    private val localizedString: (Int, Array<out Any>) -> String,
    private val isWarnSoon: (String, Long?) -> Boolean,
    private val onApplyQuota: (QuotaSnapshot, String, ((String, Long, Long?) -> Unit)?) -> Unit,
    private val onPlanUpdated: (String, String?) -> Unit,
    private val onRefreshServers: () -> Unit,
) {
    private fun str(resId: Int, vararg args: Any): String = localizedString(resId, args)

    fun onPurchaseCompleted(
        customerInfo: CustomerInfo,
        revenueCatBilling: RevenueCatBilling,
        stripeBilling: StripeBilling,
        runtimeSync: (String, Long, Long?) -> Unit,
    ) {
        uiState.update {
            it.copy(
                paywallDialogVisible = false,
                proActivating = true,
                statusBanner = null,
            )
        }
        syncAfterRevenueCatEvent(
            activeLocal = revenueCatBilling.hasShurikoPro(customerInfo),
            revenueCatBilling = revenueCatBilling,
            stripeBilling = stripeBilling,
            runtimeSync = runtimeSync,
            successBanner = str(R.string.pro_msg_revenuecat_verified),
            pendingBanner = str(R.string.pro_msg_revenuecat_sync_pending),
        )
    }

    fun onRestoreCompleted(
        customerInfo: CustomerInfo,
        revenueCatBilling: RevenueCatBilling,
        stripeBilling: StripeBilling,
        runtimeSync: (String, Long, Long?) -> Unit,
    ) {
        uiState.update {
            it.copy(
                paywallDialogVisible = false,
                proActivating = true,
                statusBanner = null,
            )
        }
        if (!revenueCatBilling.hasShurikoPro(customerInfo)) {
            uiState.update {
                it.copy(
                    proActivating = false,
                    statusBanner = str(R.string.pro_msg_restore_none),
                )
            }
            return
        }
        syncAfterRevenueCatEvent(
            activeLocal = true,
            revenueCatBilling = revenueCatBilling,
            stripeBilling = stripeBilling,
            runtimeSync = runtimeSync,
            successBanner = str(R.string.pro_msg_restore_success),
            pendingBanner = str(R.string.pro_msg_revenuecat_sync_pending),
        )
    }

    fun onPaywallError(
        error: PurchasesError,
        revenueCatBilling: RevenueCatBilling,
    ) {
        if (error.code == PurchasesErrorCode.PurchaseCancelledError) return
        val message = revenueCatBilling.humanReadableError(error)
        if (message.isNotBlank()) {
            uiState.update {
                it.copy(
                    proActivating = false,
                    statusBanner = message,
                )
            }
        }
    }

    fun restorePurchases(
        revenueCatBilling: RevenueCatBilling,
        stripeBilling: StripeBilling,
        runtimeSync: (String, Long, Long?) -> Unit,
    ) {
        if (!revenueCatBilling.isConfigured) {
            uiState.update { it.copy(statusBanner = str(R.string.pro_msg_rc_not_configured)) }
            return
        }
        uiState.update { it.copy(proActivating = true, statusBanner = null) }
        scope.launch {
            val token = coordinator.ensureBillingAccountToken(uiState.value.billingAccountToken, stripeBilling)
            if (!token.isNullOrBlank()) {
                uiState.update { it.copy(billingAccountToken = token) }
                revenueCatBilling.identifyUser(token)
            }
            when (val outcome = revenueCatBilling.restorePurchases()) {
                is RevenueCatRestoreOutcome.ActivePro -> {
                    syncAfterRevenueCatEvent(
                        activeLocal = true,
                        revenueCatBilling = revenueCatBilling,
                        stripeBilling = stripeBilling,
                        runtimeSync = runtimeSync,
                        successBanner = str(R.string.pro_msg_restore_success),
                        pendingBanner = str(R.string.pro_msg_revenuecat_sync_pending),
                    )
                }

                is RevenueCatRestoreOutcome.NoActiveSubscription -> {
                    uiState.update {
                        it.copy(
                            proActivating = false,
                            statusBanner = str(R.string.pro_msg_restore_none),
                        )
                    }
                }

                is RevenueCatRestoreOutcome.Failed -> {
                    uiState.update {
                        it.copy(
                            proActivating = false,
                            statusBanner = outcome.message,
                        )
                    }
                }
            }
        }
    }

    fun onBackgroundEntitlementUpdate(
        hasActivePro: Boolean,
        revenueCatBilling: RevenueCatBilling,
        stripeBilling: StripeBilling,
        runtimeSync: (String, Long, Long?) -> Unit,
    ) {
        if (!hasSession() || uiState.value.isGuest) return
        val currentlyPaid = uiState.value.plan == "paid"
        if (hasActivePro != currentlyPaid) {
            syncAfterRevenueCatEvent(
                activeLocal = hasActivePro,
                revenueCatBilling = revenueCatBilling,
                stripeBilling = stripeBilling,
                runtimeSync = runtimeSync,
                successBanner = null,
                pendingBanner = null,
            )
        }
    }

    private fun syncAfterRevenueCatEvent(
        activeLocal: Boolean,
        revenueCatBilling: RevenueCatBilling,
        stripeBilling: StripeBilling,
        runtimeSync: (String, Long, Long?) -> Unit,
        successBanner: String?,
        pendingBanner: String?,
    ) {
        scope.launch {
            val synced = coordinator.syncAfterRevenueCatEvent(revenueCatBilling, stripeBilling)
            if (synced != null && synced.isPaid) {
                synced.quota?.let { onApplyQuota(it, "paid", runtimeSync) }
                onPlanUpdated("paid", successBanner)
                onRefreshServers()
            } else if (activeLocal) {
                uiState.update {
                    it.copy(
                        proActivating = false,
                        statusBanner = pendingBanner ?: it.statusBanner,
                    )
                }
                delay(2_500L)
                val retryStatus = coordinator.fetchEntitlementStatus(stripeBilling)
                if (retryStatus?.isPaid == true) {
                    retryStatus.quota?.let { onApplyQuota(it, "paid", runtimeSync) }
                    onPlanUpdated("paid", successBanner)
                    onRefreshServers()
                }
            } else {
                val nextPlan = if (synced?.isPaid == true) "paid" else "free"
                synced?.quota?.let { onApplyQuota(it, nextPlan, runtimeSync) }
                uiState.update {
                    it.copy(
                        plan = nextPlan,
                        proActivating = false,
                        warnSoon = isWarnSoon(nextPlan, it.tokenExpiresAtMs),
                    )
                }
            }
        }
    }
}
