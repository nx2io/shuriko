package dev.shuriko.vpn.desktop.feature.pro.logic

import dev.shuriko.vpn.connect.BillingEntitlementStatus
import dev.shuriko.vpn.connect.BillingInterval
import dev.shuriko.vpn.connect.DynamicBillingCatalog
import dev.shuriko.vpn.connect.DynamicPlanOffer
import dev.shuriko.vpn.connect.FREE_MONTHLY_QUOTA_BYTES
import dev.shuriko.vpn.desktop.app.model.DesktopAppUiState
import dev.shuriko.vpn.desktop.app.model.DesktopProPlansState
import dev.shuriko.vpn.desktop.app.model.DesktopScreen
import dev.shuriko.vpn.desktop.app.model.toDesktopQuota
import dev.shuriko.vpn.desktop.core.DesktopVpnClient
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Coordinates live RevenueCat Web Billing catalog loading, hosted Web Purchase Link checkout,
 * automatic post-checkout entitlement polling, Customer Portal launch, and monthly quota sync.
 */
class DesktopBillingCoordinator(
    private val client: DesktopVpnClient,
    private val uiState: MutableStateFlow<DesktopAppUiState>,
    private val scope: CoroutineScope,
    private val ioDispatcher: CoroutineDispatcher,
    private val onEnterHome: () -> Unit,
    private val pollIntervalMs: Long = DEFAULT_POLL_INTERVAL_MS,
    private val maxPollDurationMs: Long = DEFAULT_MAX_POLL_DURATION_MS,
) {
    private var checkoutPollJob: Job? = null

    fun loadBillingPlans() {
        uiState.update { it.copy(proPlansState = DesktopProPlansState.Loading) }
        scope.launch {
            val catalog = withContext(ioDispatcher) { client.fetchBillingPlans() }
            if (catalog != null && catalog.available) {
                uiState.update { state ->
                    state.copy(
                        proPlansState = DesktopProPlansState.Ready(catalog),
                        quota = state.quota.copy(limitBytes = catalog.freeMonthlyQuotaBytes),
                    )
                }
                return@launch
            }

            // Inline offerings from /v1/billing/plans are unavailable (e.g. server has not configured
            // REVENUECAT_WEB_API_KEY yet). Fetch the hosted purchase link if signed in, and fall back
            // to the standard Shuriko Pro pricing catalog so plans always render cleanly on desktop.
            val fallbackSession = if (client.sessionToken != null && !uiState.value.isGuest) {
                withContext(ioDispatcher) {
                    client.fetchWebCheckoutSession(interval = uiState.value.selectedBillingInterval)
                }
            } else {
                null
            }

            val freeQuotaBytes = catalog?.freeMonthlyQuotaBytes ?: FREE_MONTHLY_QUOTA_BYTES
            val fallbackCatalog = defaultDesktopBillingCatalog(freeQuotaBytes)

            uiState.update { state ->
                val updatedQuota = state.quota.copy(limitBytes = freeQuotaBytes)
                state.copy(
                    proPlansState = DesktopProPlansState.Ready(fallbackCatalog),
                    proCheckoutUrl = fallbackSession?.checkoutUrl ?: state.proCheckoutUrl,
                    quota = updatedQuota,
                )
            }
        }
    }

    fun selectBillingInterval(interval: BillingInterval) {
        uiState.update { it.copy(selectedBillingInterval = interval) }
    }

    fun startWebCheckout() {
        if (client.sessionToken == null) {
            // Ensure guest or registered account exists before checkout during onboarding
            uiState.update { it.copy(proBusy = true, proMessage = null, proError = false) }
            scope.launch {
                val guestRes = withContext(ioDispatcher) { client.continueAsGuest() }
                if (!guestRes.success) {
                    uiState.update {
                        it.copy(
                            proBusy = false,
                            proMessage = guestRes.errorMessage,
                            proError = true,
                        )
                    }
                    return@launch
                }
                launchCheckoutInternal()
            }
        } else {
            launchCheckoutInternal()
        }
    }

    private fun launchCheckoutInternal() {
        val state = uiState.value
        val interval = state.selectedBillingInterval
        val catalog = (state.proPlansState as? DesktopProPlansState.Ready)?.catalog
        val matchedPackageId = when (interval) {
            BillingInterval.YEARLY -> catalog?.yearly?.packageId
            BillingInterval.MONTHLY -> catalog?.monthly?.packageId
        }

        stopCheckoutPolling()
        uiState.update { it.copy(proBusy = true, proPolling = false, proMessage = null, proError = false) }
        scope.launch {
            val session = withContext(ioDispatcher) {
                client.launchWebCheckout(interval = interval, packageId = matchedPackageId)
            }
            if (session != null) {
                uiState.update {
                    it.copy(
                        proBusy = false,
                        proPolling = true,
                        proCheckoutUrl = session.checkoutUrl,
                        proPlansState = if (it.proPlansState is DesktopProPlansState.Unavailable) {
                            DesktopProPlansState.WebPurchaseLink(session.checkoutUrl)
                        } else {
                            it.proPlansState
                        },
                        proMessage = "RevenueCat Web Billing opened in your browser. Waiting automatically for confirmation…",
                        proError = false,
                    )
                }
                startCheckoutPolling()
            } else {
                uiState.update {
                    it.copy(
                        proBusy = false,
                        proPolling = false,
                        proMessage = "pro_msg_verify_failed",
                        proError = true,
                    )
                }
            }
        }
    }

    private fun startCheckoutPolling() {
        checkoutPollJob?.cancel()
        val deadlineMs = System.currentTimeMillis() + maxPollDurationMs
        checkoutPollJob = scope.launch {
            while (isActive && System.currentTimeMillis() < deadlineMs) {
                delay(pollIntervalMs)
                if (!isActive || client.sessionToken == null) break
                val currentScreen = uiState.value.screen
                if (currentScreen != DesktopScreen.PRO && currentScreen != DesktopScreen.ONBOARDING) {
                    break
                }
                val status = withContext(ioDispatcher) {
                    runCatching { client.verifyWebSubscription() }.getOrNull()
                }
                if (status != null && status.isPaid) {
                    applyPaidEntitlement(status)
                    return@launch
                }
            }
            // Polling window elapsed without activation; keep manual check available
            if (isActive && uiState.value.plan != "paid") {
                uiState.update {
                    it.copy(
                        proPolling = false,
                        proMessage = if (it.proPolling) {
                            "Checkout opened in your browser. Click Check Subscription Status once payment completes."
                        } else {
                            it.proMessage
                        },
                        proError = false,
                    )
                }
            }
        }
    }

    fun stopCheckoutPolling() {
        checkoutPollJob?.cancel()
        checkoutPollJob = null
        if (uiState.value.proPolling) {
            uiState.update { it.copy(proPolling = false) }
        }
    }

    fun verifyWebSubscription() {
        stopCheckoutPolling()
        uiState.update { it.copy(proBusy = true, proMessage = null, proError = false) }
        scope.launch {
            val status = withContext(ioDispatcher) { client.verifyWebSubscription() }
            if (status == null) {
                uiState.update {
                    it.copy(
                        proBusy = false,
                        proMessage = "pro_msg_verify_failed",
                        proError = true,
                    )
                }
            } else if (status.isPaid) {
                applyPaidEntitlement(status)
            } else {
                uiState.update {
                    it.copy(
                        proBusy = false,
                        plan = "free",
                        proManagementUrl = status.managementUrl,
                        quota = status.quota?.toDesktopQuota() ?: it.quota,
                        proMessage = "pro_msg_subscription_not_found",
                        proError = false,
                    )
                }
            }
        }
    }

    fun copyCheckoutLink(): Boolean {
        val url = uiState.value.proCheckoutUrl ?: return false
        return client.copyToClipboard(url)
    }

    fun openCheckoutLink() {
        val url = uiState.value.proCheckoutUrl
        if (url.isNullOrBlank()) {
            startWebCheckout()
            return
        }
        stopCheckoutPolling()
        scope.launch {
            val opened = withContext(ioDispatcher) { client.openUrlInBrowser(url) }
            if (opened) {
                uiState.update {
                    it.copy(
                        proPolling = true,
                        proMessage = "RevenueCat Web Billing opened in your browser. Waiting automatically for confirmation…",
                        proError = false,
                    )
                }
                startCheckoutPolling()
            } else {
                uiState.update {
                    it.copy(
                        proPolling = false,
                        proMessage = "Could not open the RevenueCat checkout link automatically. Copy the link below and open it in your browser.",
                        proError = true,
                    )
                }
            }
        }
    }

    fun openManageSubscription() {
        val url = uiState.value.proManagementUrl
        if (url.isNullOrBlank()) return
        scope.launch {
            val opened = withContext(ioDispatcher) { client.openManagementPortal(url) }
            if (!opened) {
                uiState.update {
                    it.copy(
                        proMessage = "Could not open the subscription management portal in your browser.",
                        proError = true,
                    )
                }
            }
        }
    }

    fun syncBillingAndQuota() {
        if (client.sessionToken == null) return
        scope.launch {
            val status = withContext(ioDispatcher) { client.fetchBillingStatus() }
            val nextPlan = status?.plan ?: uiState.value.plan
            var latestQuota = status?.quota ?: withContext(ioDispatcher) { client.fetchQuota() }

            if (nextPlan != "paid") {
                val accountKey = client.settingsStore.currentAccountKey()
                val pendingOffline = client.settingsStore.peekOfflinePendingQuotaBytes(accountKey)
                if (pendingOffline > 0L) {
                    val reported = withContext(ioDispatcher) {
                        runCatching { client.reportQuotaUsage(pendingOffline) }.getOrNull()
                    }
                    if (reported != null) {
                        client.settingsStore.subtractOfflinePendingQuotaBytes(accountKey, pendingOffline)
                        latestQuota = reported
                    }
                }
            }

            uiState.update { state ->
                state.copy(
                    plan = nextPlan,
                    proManagementUrl = status?.managementUrl ?: if (nextPlan == "paid") state.proManagementUrl else null,
                    quota = latestQuota?.toDesktopQuota() ?: state.quota,
                )
            }
        }
    }

    private fun applyPaidEntitlement(status: BillingEntitlementStatus) {
        stopCheckoutPolling()
        uiState.update {
            it.copy(
                proBusy = false,
                proPolling = false,
                plan = "paid",
                proCheckoutUrl = null,
                proManagementUrl = status.managementUrl ?: it.proManagementUrl,
                quota = status.quota?.toDesktopQuota() ?: it.quota.copy(exceeded = false),
                proMessage = "pro_msg_revenuecat_verified",
                proError = false,
            )
        }
        if (uiState.value.screen == DesktopScreen.ONBOARDING) {
            client.onboardingCompleted = true
            onEnterHome()
        }
    }

    companion object {
        const val DEFAULT_POLL_INTERVAL_MS: Long = 4_000L
        const val DEFAULT_MAX_POLL_DURATION_MS: Long = 5 * 60_000L

        /**
         * Standard Shuriko Pro catalog matching the official pricing page, used as a fallback
         * when `/v1/billing/plans` returns `available: false` or is temporarily unreachable.
         */
        fun defaultDesktopBillingCatalog(
            freeMonthlyQuotaBytes: Long = FREE_MONTHLY_QUOTA_BYTES,
        ): DynamicBillingCatalog = DynamicBillingCatalog(
            available = true,
            monthly = DynamicPlanOffer(
                id = "shuriko_pro_monthly",
                interval = BillingInterval.MONTHLY,
                unitAmount = 500L,
                currency = "usd",
                formattedPrice = "$5.00",
                packageId = "\$rc_monthly",
            ),
            yearly = DynamicPlanOffer(
                id = "shuriko_pro_yearly",
                interval = BillingInterval.YEARLY,
                unitAmount = 3600L,
                currency = "usd",
                formattedPrice = "$36.00",
                equivalentMonthlyFormatted = "$3.00",
                packageId = "\$rc_annual",
            ),
            discountPercent = 40,
            freeMonthlyQuotaBytes = freeMonthlyQuotaBytes,
        )
    }
}
