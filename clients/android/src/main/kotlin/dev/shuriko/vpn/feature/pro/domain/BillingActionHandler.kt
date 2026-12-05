package dev.shuriko.vpn.feature.pro.domain

import android.app.Activity
import dev.shuriko.vpn.BuildConfig
import dev.shuriko.vpn.R
import dev.shuriko.vpn.app.model.AppUiState
import dev.shuriko.vpn.connect.FREE_MONTHLY_QUOTA_BYTES
import dev.shuriko.vpn.connect.QuotaSnapshot
import dev.shuriko.vpn.core.billing.BillingCoordinator
import dev.shuriko.vpn.core.billing.LoadPlansOutcome
import dev.shuriko.vpn.core.billing.PaywallPreloadState
import dev.shuriko.vpn.core.billing.RevenueCatBilling
import dev.shuriko.vpn.core.billing.RevenueCatPreloadCache
import dev.shuriko.vpn.core.billing.StripeBilling
import dev.shuriko.vpn.core.billing.StripeCheckoutResult
import dev.shuriko.vpn.core.storage.VpnPreferencesStore
import dev.shuriko.vpn.feature.pro.model.BillingProviderSource
import dev.shuriko.vpn.feature.pro.model.ProPlansUiState
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Handles Pro plan loading, subscription checkout, entitlement/quota sync, and Stripe verification.
 */
class BillingActionHandler(
    private val scope: CoroutineScope,
    private val uiState: MutableStateFlow<AppUiState>,
    private val coordinator: BillingCoordinator,
    private val hasSession: () -> Boolean,
    private val localizedString: (Int, Array<out Any>) -> String,
    private val isWarnSoon: (String, Long?) -> Boolean,
    private val onOpenUpgradeDialog: () -> Unit,
    private val onNavigateToPro: () -> Unit,
    private val onRefreshServers: () -> Unit,
    private val prefs: VpnPreferencesStore? = null,
) {
    val revenueCatEvents = RevenueCatEventHandler(
        scope = scope,
        uiState = uiState,
        coordinator = coordinator,
        hasSession = hasSession,
        localizedString = localizedString,
        isWarnSoon = isWarnSoon,
        onApplyQuota = ::applyQuotaSnapshot,
        onPlanUpdated = ::onPlanUpdated,
        onRefreshServers = onRefreshServers,
    )

    private var openingProUpgrade = false

    private fun str(resId: Int, vararg args: Any): String = localizedString(resId, args)

    fun applyQuotaSnapshot(
        quota: QuotaSnapshot,
        plan: String = uiState.value.plan,
        runtimeSync: ((String, Long, Long?) -> Unit)? = null,
    ) {
        val isPaid = plan == "paid"
        val effectiveLimit = quota.limitBytes ?: FREE_MONTHLY_QUOTA_BYTES
        val exceeded = !isPaid && (quota.exceeded || quota.usedBytes >= effectiveLimit)
        uiState.update {
            it.copy(
                quotaUsedBytes = quota.usedBytes,
                quotaLimitBytes = effectiveLimit,
                quotaResetsAtMs = quota.resetsAtMs.takeIf { ts -> ts > 0L },
                quotaExceeded = exceeded,
            )
        }
        runtimeSync?.invoke(quota.month, quota.usedBytes, quota.limitBytes)
    }

    fun onPlanUpdated(nextPlan: String, banner: String? = null) {
        uiState.update {
            it.copy(
                plan = nextPlan,
                proActivating = false,
                stripeCheckoutPending = false,
                quotaExceeded = if (nextPlan == "paid") false else it.quotaExceeded,
                quotaExceededModalVisible = if (nextPlan == "paid") false else it.quotaExceededModalVisible,
                warnSoon = isWarnSoon(nextPlan, it.tokenExpiresAtMs),
                statusBanner = banner,
            )
        }
    }

    fun syncBillingAndQuota(
        stripeBilling: StripeBilling,
        revenueCatBilling: RevenueCatBilling?,
        runtimeSync: (String, Long, Long?) -> Unit,
    ) {
        if (!hasSession()) return
        val rcConfigured = revenueCatBilling?.isConfigured == true
        uiState.update { it.copy(revenueCatConfigured = rcConfigured) }

        val safetyRevealJob = if (rcConfigured && !uiState.value.paywallWarmupSettled) {
            scope.launch {
                delay(5_000L)
                uiState.update { it.copy(paywallWarmupSettled = true) }
            }
        } else {
            null
        }

        scope.launch {
            try {
                val result = coordinator.syncEntitlementAndQuota(
                    isGuest = uiState.value.isGuest,
                    existingToken = uiState.value.billingAccountToken,
                    stripeBilling = stripeBilling,
                    revenueCatBilling = revenueCatBilling,
                )

                if (result != null) {
                    uiState.update {
                        it.copy(
                            plan = result.plan,
                            billingAccountToken = result.billingAccountToken,
                            revenueCatConfigured = rcConfigured,
                            warnSoon = isWarnSoon(result.plan, it.tokenExpiresAtMs),
                            quotaExceeded = if (result.plan == "paid") false else it.quotaExceeded,
                            quotaExceededModalVisible = if (result.plan == "paid") false else it.quotaExceededModalVisible,
                        )
                    }
                    if (result.syncedFromRevenueCat) {
                        onPlanUpdated("paid")
                    }
                    result.quota?.let { applyQuotaSnapshot(it, result.plan, runtimeSync) }
                    if (result.plan != "paid") {
                        drainOfflinePendingQuotaLocked(stripeBilling, runtimeSync)
                    }
                } else if (rcConfigured && RevenueCatPreloadCache.state.value is PaywallPreloadState.Loading) {
                    withTimeoutOrNull(4_000L) {
                        RevenueCatPreloadCache.state.first { it !is PaywallPreloadState.Loading }
                    }
                }
            } finally {
                safetyRevealJob?.cancel()
                uiState.update { it.copy(paywallWarmupSettled = true) }
            }
        }
    }

    fun drainOfflinePendingQuota(
        stripeBilling: StripeBilling,
        runtimeSync: (String, Long, Long?) -> Unit,
    ) {
        if (!hasSession() || uiState.value.plan == "paid") return
        scope.launch {
            drainOfflinePendingQuotaLocked(stripeBilling, runtimeSync)
        }
    }

    private suspend fun drainOfflinePendingQuotaLocked(
        stripeBilling: StripeBilling,
        runtimeSync: (String, Long, Long?) -> Unit,
    ) {
        val store = prefs ?: return
        val accountKey = resolveCurrentAccountKey(store) ?: return
        val pending = store.peekOfflinePendingQuotaBytes(accountKey)
        if (pending <= 0L) return
        val quota = coordinator.reportQuotaDelta(pending, stripeBilling) ?: return
        store.subtractOfflinePendingQuotaBytes(accountKey, pending)
        applyQuotaSnapshot(quota, uiState.value.plan, runtimeSync)
    }

    private fun resolveCurrentAccountKey(store: VpnPreferencesStore): String? {
        val state = uiState.value
        return if (state.isGuest) {
            VpnPreferencesStore.GUEST_ACCOUNT_KEY
        } else {
            VpnPreferencesStore.normalizeAccountKey(state.email) ?: store.sessionAccountKey
        }
    }

    fun reportQuotaDelta(
        deltaBytes: Long,
        stripeBilling: StripeBilling,
        runtimeSync: (String, Long, Long?) -> Unit,
        onReportFailed: (Long) -> Unit = {},
        onReportConfirmed: ((Long, String, Long, Long?) -> Unit)? = null,
    ) {
        if (deltaBytes <= 0L || !hasSession() || uiState.value.plan == "paid") return
        scope.launch {
            val quota = coordinator.reportQuotaDelta(deltaBytes, stripeBilling)
            if (quota == null) {
                onReportFailed(deltaBytes)
                return@launch
            }
            if (onReportConfirmed != null) {
                applyQuotaSnapshot(quota, uiState.value.plan, runtimeSync = null)
                onReportConfirmed(deltaBytes, quota.month, quota.usedBytes, quota.limitBytes)
            } else {
                applyQuotaSnapshot(quota, uiState.value.plan, runtimeSync)
            }
        }
    }

    fun loadProPlans(
        revenueCatBilling: RevenueCatBilling,
        stripeBilling: StripeBilling,
    ) {
        val rcConfigured = revenueCatBilling.isConfigured
        uiState.update {
            it.copy(
                proPlansState = ProPlansUiState.Loading,
                revenueCatConfigured = rcConfigured,
            )
        }
        scope.launch {
            when (
                val outcome = coordinator.loadLivePlans(
                    isGuest = uiState.value.isGuest,
                    existingToken = uiState.value.billingAccountToken,
                    revenueCatBilling = revenueCatBilling,
                    stripeBilling = stripeBilling,
                    onTokenResolved = { token -> uiState.update { it.copy(billingAccountToken = token) } },
                )
            ) {
                is LoadPlansOutcome.Loaded -> {
                    val loaded = outcome.result
                    uiState.update {
                        it.copy(
                            selectedBillingInterval = loaded.preferredInterval,
                            quotaLimitBytes = loaded.catalog.freeMonthlyQuotaBytes,
                            proPlansState = ProPlansUiState.Loaded(
                                monthly = loaded.catalog.monthly,
                                yearly = loaded.catalog.yearly,
                                discountPercent = loaded.catalog.discountPercent,
                                provider = loaded.provider,
                            ),
                        )
                    }
                }

                is LoadPlansOutcome.Unavailable -> {
                    val baseReason = str(R.string.pro_pricing_unavailable_body)
                    val reason = if ((BuildConfig.DEV || BuildConfig.DEBUG) && !outcome.diagnostic.isNullOrBlank()) {
                        "$baseReason\n\nDebug: ${outcome.diagnostic}"
                    } else {
                        baseReason
                    }
                    uiState.update {
                        it.copy(
                            proPlansState = ProPlansUiState.Unavailable(reason = reason),
                        )
                    }
                }
            }
        }
    }

    /**
     * Unified single-step entry point for every Pro / Upgrade CTA across the app:
     * - Active Pro users open the Pro membership status screen (with Manage Subscription).
     * - Guests see the global account-creation modal, which hands off straight into the Paywall.
     * - Free signed-in users open the RevenueCat Paywall directly (pre-warmed for instant entry),
     *   falling back automatically to the custom Pro screen (Stripe Web Checkout) only if
     *   RevenueCat is unconfigured or cannot load offerings/packages.
     */
    fun openProUpgrade(
        revenueCatBilling: RevenueCatBilling,
        stripeBilling: StripeBilling,
    ) {
        val currentState = uiState.value
        if (currentState.isPaid) {
            onNavigateToPro()
            return
        }
        if (currentState.isGuest) {
            onOpenUpgradeDialog()
            return
        }
        if (!revenueCatBilling.isConfigured) {
            onNavigateToPro()
            return
        }

        val cachedOffering = revenueCatBilling.snapshot.value.currentOffering
            ?: RevenueCatPreloadCache.cachedOffering
        if (
            revenueCatBilling.isUserIdentified(currentState.billingAccountToken) &&
            cachedOffering != null &&
            cachedOffering.availablePackages.isNotEmpty()
        ) {
            uiState.update {
                it.copy(
                    statusBanner = null,
                    revenueCatConfigured = true,
                    paywallWarmupSettled = true,
                    paywallDialogVisible = true,
                )
            }
            return
        }

        if (openingProUpgrade) return
        openingProUpgrade = true
        scope.launch {
            try {
                val token = coordinator.ensureBillingAccountToken(uiState.value.billingAccountToken, stripeBilling)
                if (!token.isNullOrBlank()) {
                    uiState.update { it.copy(billingAccountToken = token) }
                    revenueCatBilling.identifyUser(token)
                }
                val offering = withTimeoutOrNull(8_000L) {
                    revenueCatBilling.ensureCurrentOfferingCached()
                }
                if (offering != null && offering.availablePackages.isNotEmpty()) {
                    uiState.update {
                        it.copy(
                            statusBanner = null,
                            revenueCatConfigured = true,
                            paywallDialogVisible = true,
                        )
                    }
                } else {
                    onNavigateToPro()
                }
            } finally {
                openingProUpgrade = false
            }
        }
    }

    fun subscribePro(
        activity: Activity,
        stripeBilling: StripeBilling,
        revenueCatBilling: RevenueCatBilling?,
    ) {
        val currentState = uiState.value
        if (currentState.isGuest) {
            onOpenUpgradeDialog()
            uiState.update { it.copy(statusBanner = str(R.string.pro_msg_create_account_first)) }
            return
        }

        if (revenueCatBilling != null && revenueCatBilling.isConfigured) {
            val readyNow = revenueCatBilling.isUserIdentified(currentState.billingAccountToken) &&
                revenueCatBilling.snapshot.value.currentOffering != null
            if (readyNow) {
                uiState.update { it.copy(statusBanner = null, paywallDialogVisible = true) }
                return
            }
            uiState.update { it.copy(proActivating = true, statusBanner = null) }
            scope.launch {
                val token = coordinator.ensureBillingAccountToken(uiState.value.billingAccountToken, stripeBilling)
                if (!token.isNullOrBlank()) {
                    uiState.update { it.copy(billingAccountToken = token) }
                    revenueCatBilling.identifyUser(token)
                }
                val offering = withTimeoutOrNull(8_000L) {
                    revenueCatBilling.ensureCurrentOfferingCached()
                }
                if (offering != null && offering.availablePackages.isNotEmpty()) {
                    uiState.update {
                        it.copy(
                            proActivating = false,
                            paywallDialogVisible = true,
                        )
                    }
                } else {
                    uiState.update {
                        it.copy(
                            proActivating = false,
                            statusBanner = str(R.string.pro_pricing_unavailable_body),
                        )
                    }
                }
            }
            return
        }

        if (BuildConfig.DEV) {
            uiState.update { it.copy(proActivating = true, statusBanner = null) }
            scope.launch {
                when (val result = coordinator.startDevBillingOverride()) {
                    is StripeCheckoutResult.DevActivated -> {
                        onPlanUpdated(result.plan, str(R.string.pro_msg_activated_account))
                        onRefreshServers()
                    }
                    is StripeCheckoutResult.DevFailed -> {
                        uiState.update {
                            it.copy(
                                proActivating = false,
                                statusBanner = str(R.string.pro_msg_verify_failed),
                            )
                        }
                    }
                    else -> {
                        uiState.update {
                            it.copy(
                                proActivating = false,
                                statusBanner = str(R.string.pro_msg_rc_not_configured),
                            )
                        }
                    }
                }
            }
            return
        }

        uiState.update {
            it.copy(
                proActivating = false,
                statusBanner = str(R.string.pro_msg_rc_not_configured),
            )
        }
    }

    fun openCustomerCenter(
        revenueCatBilling: RevenueCatBilling,
        stripeBilling: StripeBilling,
    ) {
        if (uiState.value.isGuest) {
            onOpenUpgradeDialog()
            return
        }
        if (!revenueCatBilling.isConfigured) {
            onNavigateToPro()
            return
        }
        if (revenueCatBilling.isUserIdentified(uiState.value.billingAccountToken)) {
            uiState.update { it.copy(customerCenterVisible = true) }
            return
        }
        scope.launch {
            val token = coordinator.ensureBillingAccountToken(uiState.value.billingAccountToken, stripeBilling)
            if (!token.isNullOrBlank()) {
                uiState.update { it.copy(billingAccountToken = token) }
                revenueCatBilling.identifyUser(token)
            }
            uiState.update { it.copy(customerCenterVisible = true) }
        }
    }

    fun verifyStripeSubscriptionStatus(
        stripeBilling: StripeBilling,
        silent: Boolean,
    ) {
        if (!silent) {
            uiState.update { it.copy(proActivating = true, statusBanner = null) }
        }
        scope.launch {
            val status = coordinator.fetchEntitlementStatus(stripeBilling)
            if (status != null) {
                status.quota?.let { applyQuotaSnapshot(it, status.plan) }
                if (status.isPaid) {
                    onPlanUpdated("paid", str(R.string.pro_msg_subscription_verified))
                    onRefreshServers()
                } else {
                    uiState.update {
                        it.copy(
                            plan = "free",
                            proActivating = false,
                            statusBanner = if (silent) it.statusBanner else str(R.string.pro_msg_subscription_not_found),
                        )
                    }
                }
            } else if (!silent) {
                uiState.update {
                    it.copy(
                        proActivating = false,
                        statusBanner = str(R.string.pro_msg_verify_failed),
                    )
                }
            }
        }
    }
}
