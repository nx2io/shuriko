package dev.shuriko.vpn.feature.onboarding.domain

import com.revenuecat.purchases.CustomerInfo
import com.revenuecat.purchases.Package
import com.revenuecat.purchases.PurchasesError
import com.revenuecat.purchases.PurchasesErrorCode
import com.revenuecat.purchases.models.Period
import com.revenuecat.purchases.models.StoreTransaction
import dev.shuriko.vpn.R
import dev.shuriko.vpn.app.model.AppScreen
import dev.shuriko.vpn.app.model.AppUiState
import dev.shuriko.vpn.connect.QuotaSnapshot
import dev.shuriko.vpn.core.analytics.OnboardingAnalyticsTracker
import dev.shuriko.vpn.core.billing.BillingCoordinator
import dev.shuriko.vpn.core.billing.OnboardingPackageParser
import dev.shuriko.vpn.core.billing.RevenueCatBilling
import dev.shuriko.vpn.core.billing.RevenueCatOfferingOutcome
import dev.shuriko.vpn.core.billing.RevenueCatRestoreOutcome
import dev.shuriko.vpn.core.billing.StripeBilling
import dev.shuriko.vpn.core.storage.VpnPreferencesStore
import dev.shuriko.vpn.feature.auth.data.AuthCallResult
import dev.shuriko.vpn.feature.auth.data.AuthRepository
import dev.shuriko.vpn.feature.home.model.HomeViewMode
import dev.shuriko.vpn.feature.onboarding.model.OnboardingPaywallState
import dev.shuriko.vpn.feature.onboarding.model.OnboardingStep
import dev.shuriko.vpn.feature.onboarding.model.VpnUseCase
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.util.Locale

/**
 * Coordinates the 5-step first-launch onboarding funnel, RevenueCat subscriber attributes,
 * custom Compose paywall offerings/purchases/restores, anonymous-first guest session setup,
 * and Firebase Analytics event logging.
 */
class OnboardingActionHandler(
    private val scope: CoroutineScope,
    private val uiState: MutableStateFlow<AppUiState>,
    private val prefs: VpnPreferencesStore,
    private val authRepository: AuthRepository,
    private val billingCoordinator: BillingCoordinator,
    private val analytics: OnboardingAnalyticsTracker,
    private val hasSession: () -> Boolean,
    private val localizedString: (Int, Array<out Any>) -> String,
    private val resolveLocale: () -> Locale,
    private val onServersRefreshNeeded: () -> Unit,
    private val onQuotaSnapshot: (QuotaSnapshot, String) -> Unit,
) {
    private var lastTrackedStep: OnboardingStep? = null
    private var paywallViewedLoggedForOffering: String? = null
    private var activePurchasePackage: Package? = null

    private fun str(resId: Int, vararg args: Any): String = localizedString(resId, args)

    fun onStepDisplayed(step: OnboardingStep) {
        if (lastTrackedStep == step) return
        lastTrackedStep = step
        analytics.trackStepViewed(step.analyticsName, step.stepNumber)
    }

    fun advanceFromValueProp() {
        analytics.trackStepCompleted(
            stepName = OnboardingStep.VALUE_PROP.analyticsName,
            stepIndex = OnboardingStep.VALUE_PROP.stepNumber,
        )
        moveToStep(OnboardingStep.PERSONALIZATION)
    }

    fun openLoginFromOnboarding() {
        analytics.trackStepCompleted(
            stepName = OnboardingStep.VALUE_PROP.analyticsName,
            stepIndex = OnboardingStep.VALUE_PROP.stepNumber,
            extras = mapOf("action" to "login"),
        )
        uiState.update {
            it.copy(
                screen = AppScreen.AUTH,
                authReturnToOnboarding = true,
                authError = null,
                statusBanner = null,
            )
        }
    }

    fun returnToOnboardingFromAuth() {
        uiState.update {
            it.copy(
                screen = AppScreen.ONBOARDING,
                authReturnToOnboarding = false,
                authError = null,
            )
        }
    }

    fun toggleUseCase(useCase: VpnUseCase) {
        uiState.update { state ->
            val current = state.onboarding.selectedUseCases
            val updated = if (useCase in current) current - useCase else current + useCase
            state.copy(
                onboarding = state.onboarding.copy(selectedUseCases = updated),
            )
        }
    }

    fun continueFromPersonalization(revenueCatBilling: RevenueCatBilling) {
        val selected = uiState.value.onboarding.selectedUseCases
        val keys = selected.map { it.storageKey }.sorted()
        prefs.onboardingUseCases = keys.toSet()

        if (keys.isNotEmpty()) {
            revenueCatBilling.setSubscriberAttributes(
                mapOf(
                    "vpn_use_cases" to keys.joinToString(","),
                    "vpn_primary_use_case" to keys.first(),
                ),
            )
            analytics.trackStepCompleted(
                stepName = OnboardingStep.PERSONALIZATION.analyticsName,
                stepIndex = OnboardingStep.PERSONALIZATION.stepNumber,
                extras = mapOf("use_cases" to keys.joinToString(",")),
            )
        } else {
            analytics.trackStepSkipped(
                stepName = OnboardingStep.PERSONALIZATION.analyticsName,
                stepIndex = OnboardingStep.PERSONALIZATION.stepNumber,
            )
        }
        moveToStep(OnboardingStep.TRUST)
    }

    fun skipPersonalization() {
        analytics.trackStepSkipped(
            stepName = OnboardingStep.PERSONALIZATION.analyticsName,
            stepIndex = OnboardingStep.PERSONALIZATION.stepNumber,
        )
        moveToStep(OnboardingStep.TRUST)
    }

    fun continueFromTrust() {
        analytics.trackStepCompleted(
            stepName = OnboardingStep.TRUST.analyticsName,
            stepIndex = OnboardingStep.TRUST.stepNumber,
        )
        moveToStep(OnboardingStep.PERMISSIONS)
    }

    fun syncInitialPermissionStates(vpnGranted: Boolean, notificationsGranted: Boolean) {
        uiState.update { state ->
            state.copy(
                onboarding = state.onboarding.copy(
                    vpnPermissionGranted = vpnGranted || state.onboarding.vpnPermissionGranted,
                    notificationPermissionGranted = notificationsGranted || state.onboarding.notificationPermissionGranted,
                ),
            )
        }
    }

    fun onVpnPermissionResult(granted: Boolean) {
        if (granted) {
            prefs.vpnDisclosureAccepted = true
        }
        uiState.update { state ->
            state.copy(
                vpnDisclosureAccepted = state.vpnDisclosureAccepted || granted,
                onboarding = state.onboarding.copy(
                    vpnPermissionGranted = granted,
                    vpnPermissionDeclined = !granted,
                ),
            )
        }
    }

    fun onNotificationPermissionResult(granted: Boolean) {
        uiState.update { state ->
            state.copy(
                onboarding = state.onboarding.copy(
                    notificationPermissionGranted = granted,
                    notificationPermissionDeclined = !granted,
                ),
            )
        }
    }

    fun continueFromPermissions(
        skipped: Boolean,
        revenueCatBilling: RevenueCatBilling,
    ) {
        val onboarding = uiState.value.onboarding
        // User has seen the clear VpnService & Zero-Log explanation in Step 4.
        prefs.vpnDisclosureAccepted = true
        uiState.update { it.copy(vpnDisclosureAccepted = true) }

        if (skipped) {
            analytics.trackStepSkipped(
                stepName = OnboardingStep.PERMISSIONS.analyticsName,
                stepIndex = OnboardingStep.PERMISSIONS.stepNumber,
            )
        } else {
            analytics.trackStepCompleted(
                stepName = OnboardingStep.PERMISSIONS.analyticsName,
                stepIndex = OnboardingStep.PERMISSIONS.stepNumber,
                extras = mapOf(
                    "vpn_granted" to onboarding.vpnPermissionGranted.toString(),
                    "notifications_granted" to onboarding.notificationPermissionGranted.toString(),
                ),
            )
        }
        moveToStep(OnboardingStep.PAYWALL)
        loadPaywallOffering(revenueCatBilling, forceRefresh = false)
    }

    fun navigateBackStep(): Boolean {
        val current = uiState.value.onboarding.currentStep
        val prev = current.previous() ?: return false
        moveToStep(prev)
        return true
    }

    fun loadPaywallOffering(
        revenueCatBilling: RevenueCatBilling,
        forceRefresh: Boolean = false,
    ) {
        if (!forceRefresh) {
            val preloaded = revenueCatBilling.snapshot.value.currentOffering
                ?.takeIf { it.availablePackages.isNotEmpty() }
                ?: dev.shuriko.vpn.core.billing.RevenueCatPreloadCache.cachedOffering
                    ?.takeIf { it.availablePackages.isNotEmpty() }
            if (preloaded != null) {
                uiState.update { state ->
                    state.copy(
                        revenueCatConfigured = true,
                        onboarding = state.onboarding.copy(
                            paywallState = OnboardingPaywallState.Ready(offering = preloaded),
                            paywallStatusMessage = null,
                            paywallStatusIsError = false,
                        ),
                    )
                }
                logPaywallViewedOnce(preloaded.identifier)
                return
            }
        }

        uiState.update { state ->
            state.copy(
                onboarding = state.onboarding.copy(
                    paywallState = OnboardingPaywallState.Loading,
                    paywallStatusMessage = null,
                    paywallStatusIsError = false,
                ),
            )
        }
        scope.launch {
            when (val outcome = revenueCatBilling.fetchCurrentOfferingOutcome(forceRefresh = forceRefresh)) {
                is RevenueCatOfferingOutcome.Loaded -> {
                    uiState.update { state ->
                        state.copy(
                            revenueCatConfigured = true,
                            onboarding = state.onboarding.copy(
                                paywallState = OnboardingPaywallState.Ready(offering = outcome.offering),
                            ),
                        )
                    }
                    logPaywallViewedOnce(outcome.offering.identifier)
                }

                is RevenueCatOfferingOutcome.Unavailable -> {
                    uiState.update { state ->
                        state.copy(
                            onboarding = state.onboarding.copy(
                                paywallState = OnboardingPaywallState.Error(
                                    diagnostic = outcome.diagnostic,
                                ),
                            ),
                        )
                    }
                    logPaywallViewedOnce(null)
                }
            }
        }
    }

    fun onPaywallPurchaseStarted(rcPackage: Package) {
        activePurchasePackage = rcPackage
        uiState.update { state ->
            state.copy(
                onboarding = state.onboarding.copy(
                    paywallBusy = true,
                    paywallStatusMessage = null,
                    paywallStatusIsError = false,
                ),
            )
        }
    }

    fun onPaywallPurchaseCompleted(
        customerInfo: CustomerInfo,
        storeTransaction: StoreTransaction,
        revenueCatBilling: RevenueCatBilling,
        stripeBilling: StripeBilling,
        runtimeSync: (String, Long, Long?) -> Unit,
    ) {
        val startedPkg = activePurchasePackage
        activePurchasePackage = null

        val productId = startedPkg?.product?.id
            ?: storeTransaction.productIds.firstOrNull()
            ?: customerInfo.entitlements[RevenueCatBilling.ENTITLEMENT_SHURIKO_PRO]?.productIdentifier
            ?: "unknown"
        val packageId = startedPkg?.identifier ?: "revenuecat_paywall"
        val resolvedOption = startedPkg?.let(OnboardingPackageParser::resolveSubscriptionOption)
        val freePeriod = startedPkg?.let { OnboardingPackageParser.resolveFreeTrialPhase(it, resolvedOption)?.billingPeriod }
            ?.takeIf { it.value > 0 && it.unit != Period.Unit.UNKNOWN }
        val hasFreeTrial = freePeriod != null
        val fullPhase = resolvedOption?.fullPricePhase
        val regularPrice = fullPhase?.price ?: startedPkg?.product?.price
        val regularPeriod = fullPhase?.billingPeriod ?: startedPkg?.product?.period
        val introPhase = if (resolvedOption != null && regularPrice != null && regularPeriod != null) {
            OnboardingPackageParser.resolveIntroDiscountPhase(
                option = resolvedOption,
                regularPriceMicros = regularPrice.amountMicros,
                regularCurrency = regularPrice.currencyCode,
                regularPeriod = regularPeriod,
            )
        } else {
            null
        }
        val introDiscountPercent = if (introPhase != null && regularPrice != null && regularPeriod != null) {
            OnboardingPackageParser.computeIntroDiscountPercent(
                introPriceMicros = introPhase.price.amountMicros,
                introCurrency = introPhase.price.currencyCode,
                introPeriod = introPhase.billingPeriod,
                regularPriceMicros = regularPrice.amountMicros,
                regularCurrency = regularPrice.currencyCode,
                regularPeriod = regularPeriod,
            )
        } else {
            null
        }
        val hasIntroOffer = introPhase != null

        if (freePeriod != null) {
            analytics.trackTrialStarted(
                productId = productId,
                packageId = packageId,
                trialPeriod = formatTrialKey(freePeriod),
            )
        }
        analytics.trackPurchaseCompleted(
            productId = productId,
            packageId = packageId,
            hasTrial = hasFreeTrial,
            hasIntroOffer = hasIntroOffer,
            introDiscountPercent = introDiscountPercent,
        )
        analytics.trackStepCompleted(
            stepName = OnboardingStep.PAYWALL.analyticsName,
            stepIndex = OnboardingStep.PAYWALL.stepNumber,
            extras = buildMap {
                put("outcome", "purchased")
                put("product_id", productId)
                put("has_intro_offer", hasIntroOffer.toString())
                introDiscountPercent?.let { put("intro_discount_percent", it.toString()) }
            },
        )

        val hasActivePro = revenueCatBilling.hasShurikoPro(customerInfo)
        finishOnboardingToHome(
            unlockedPro = hasActivePro,
            banner = str(R.string.pro_msg_revenuecat_verified),
            revenueCatBilling = revenueCatBilling,
            stripeBilling = stripeBilling,
            runtimeSync = runtimeSync,
        )
    }

    fun onPaywallPurchaseCancelled() {
        activePurchasePackage = null
        uiState.update { state ->
            state.copy(
                onboarding = state.onboarding.copy(
                    paywallBusy = false,
                ),
            )
        }
    }

    fun onPaywallPurchaseError(
        error: PurchasesError,
        revenueCatBilling: RevenueCatBilling,
    ) {
        activePurchasePackage = null
        val message = if (error.code == PurchasesErrorCode.PurchaseCancelledError) {
            null
        } else {
            revenueCatBilling.humanReadableError(error).takeIf { it.isNotBlank() }
        }
        uiState.update { state ->
            state.copy(
                onboarding = state.onboarding.copy(
                    paywallBusy = false,
                    paywallStatusMessage = message,
                    paywallStatusIsError = message != null,
                ),
            )
        }
    }

    fun onPaywallRestoreStarted() {
        uiState.update { state ->
            state.copy(
                onboarding = state.onboarding.copy(
                    paywallBusy = true,
                    paywallStatusMessage = null,
                    paywallStatusIsError = false,
                ),
            )
        }
    }

    fun onPaywallRestoreCompleted(
        customerInfo: CustomerInfo,
        revenueCatBilling: RevenueCatBilling,
        stripeBilling: StripeBilling,
        runtimeSync: (String, Long, Long?) -> Unit,
    ) {
        if (revenueCatBilling.hasShurikoPro(customerInfo)) {
            analytics.trackRestoreCompleted(hasActivePro = true, source = "onboarding_paywall")
            analytics.trackStepCompleted(
                stepName = OnboardingStep.PAYWALL.analyticsName,
                stepIndex = OnboardingStep.PAYWALL.stepNumber,
                extras = mapOf("outcome" to "restored"),
            )
            finishOnboardingToHome(
                unlockedPro = true,
                banner = str(R.string.pro_msg_restore_success),
                revenueCatBilling = revenueCatBilling,
                stripeBilling = stripeBilling,
                runtimeSync = runtimeSync,
            )
        } else {
            analytics.trackRestoreCompleted(hasActivePro = false, source = "onboarding_paywall")
            uiState.update { state ->
                state.copy(
                    onboarding = state.onboarding.copy(
                        paywallBusy = false,
                        paywallStatusMessage = str(R.string.pro_msg_restore_none),
                        paywallStatusIsError = false,
                    ),
                )
            }
        }
    }

    fun onPaywallRestoreError(
        error: PurchasesError,
        revenueCatBilling: RevenueCatBilling,
    ) {
        analytics.trackRestoreCompleted(hasActivePro = false, source = "onboarding_paywall_error")
        val message = revenueCatBilling.humanReadableError(error).takeIf { it.isNotBlank() }
        uiState.update { state ->
            state.copy(
                onboarding = state.onboarding.copy(
                    paywallBusy = false,
                    paywallStatusMessage = message,
                    paywallStatusIsError = message != null,
                ),
            )
        }
    }

    fun restorePurchasesFromOnboarding(
        revenueCatBilling: RevenueCatBilling,
        stripeBilling: StripeBilling,
        runtimeSync: (String, Long, Long?) -> Unit,
    ) {
        if (uiState.value.onboarding.paywallBusy) return
        uiState.update { state ->
            state.copy(
                onboarding = state.onboarding.copy(
                    paywallBusy = true,
                    paywallStatusMessage = null,
                    paywallStatusIsError = false,
                ),
            )
        }
        scope.launch {
            when (val outcome = revenueCatBilling.restorePurchases()) {
                is RevenueCatRestoreOutcome.ActivePro -> {
                    analytics.trackRestoreCompleted(hasActivePro = true, source = "onboarding_paywall")
                    analytics.trackStepCompleted(
                        stepName = OnboardingStep.PAYWALL.analyticsName,
                        stepIndex = OnboardingStep.PAYWALL.stepNumber,
                        extras = mapOf("outcome" to "restored"),
                    )
                    finishOnboardingToHome(
                        unlockedPro = true,
                        banner = str(R.string.pro_msg_restore_success),
                        revenueCatBilling = revenueCatBilling,
                        stripeBilling = stripeBilling,
                        runtimeSync = runtimeSync,
                    )
                }

                is RevenueCatRestoreOutcome.NoActiveSubscription -> {
                    analytics.trackRestoreCompleted(hasActivePro = false, source = "onboarding_paywall")
                    uiState.update { state ->
                        state.copy(
                            onboarding = state.onboarding.copy(
                                paywallBusy = false,
                                paywallStatusMessage = str(R.string.pro_msg_restore_none),
                                paywallStatusIsError = false,
                            ),
                        )
                    }
                }

                is RevenueCatRestoreOutcome.Failed -> {
                    analytics.trackRestoreCompleted(hasActivePro = false, source = "onboarding_paywall_error")
                    uiState.update { state ->
                        state.copy(
                            onboarding = state.onboarding.copy(
                                paywallBusy = false,
                                paywallStatusMessage = outcome.message,
                                paywallStatusIsError = true,
                            ),
                        )
                    }
                }
            }
        }
    }

    fun dismissPaywallToFree(
        revenueCatBilling: RevenueCatBilling,
        stripeBilling: StripeBilling,
        runtimeSync: (String, Long, Long?) -> Unit,
    ) {
        if (!uiState.value.onboarding.paywallDismissible) return
        val offeringId = (uiState.value.onboarding.paywallState as? OnboardingPaywallState.Ready)
            ?.offering?.identifier
        analytics.trackPaywallDismissed(offeringId)
        analytics.trackStepSkipped(
            stepName = OnboardingStep.PAYWALL.analyticsName,
            stepIndex = OnboardingStep.PAYWALL.stepNumber,
        )
        finishOnboardingToHome(
            unlockedPro = false,
            banner = null,
            revenueCatBilling = revenueCatBilling,
            stripeBilling = stripeBilling,
            runtimeSync = runtimeSync,
        )
    }

    /**
     * Recognizes returning subscribers who reinstalled the app via RevenueCat customer info /
     * restore check so they bypass onboarding and land straight on Home with Pro active.
     */
    fun checkReinstallProSubscriber(
        revenueCatBilling: RevenueCatBilling,
        stripeBilling: StripeBilling,
        runtimeSync: (String, Long, Long?) -> Unit,
    ) {
        if (prefs.onboardingCompleted || !revenueCatBilling.isConfigured) return
        scope.launch {
            val hasPro = revenueCatBilling.checkExistingProOnReinstall()
            if (hasPro && uiState.value.screen == AppScreen.ONBOARDING) {
                analytics.trackRestoreCompleted(hasActivePro = true, source = "reinstall_auto_check")
                finishOnboardingToHome(
                    unlockedPro = true,
                    banner = str(R.string.pro_msg_restore_success),
                    revenueCatBilling = revenueCatBilling,
                    stripeBilling = stripeBilling,
                    runtimeSync = runtimeSync,
                )
            }
        }
    }

    fun markCompletedAfterLogin() {
        prefs.onboardingCompleted = true
        prefs.markHomeLayoutDefaulted()
        uiState.update {
            it.copy(
                onboardingCompleted = true,
                authReturnToOnboarding = false,
                homeViewMode = HomeViewMode.MAP,
                homeLayoutChosen = true,
            )
        }
    }

    /**
     * Ensures an anonymous guest session exists if the user previously completed onboarding
     * offline and is now landing on Home without a session token.
     */
    fun ensureGuestSessionIfMissing(
        revenueCatBilling: RevenueCatBilling,
        stripeBilling: StripeBilling,
        runtimeSync: (String, Long, Long?) -> Unit,
    ) {
        if (hasSession()) return
        scope.launch {
            when (val guestResult = authRepository.continueAsGuest()) {
                is AuthCallResult.Success -> {
                    val payload = guestResult.payload
                    val hasLocalPro = revenueCatBilling.isConfigured &&
                        (revenueCatBilling.snapshot.value.hasActiveProEntitlement ||
                            revenueCatBilling.hasShurikoPro(revenueCatBilling.refreshCustomerInfo()))
                    val effectivePlan = if (hasLocalPro || payload.plan == "paid") "paid" else payload.plan
                    uiState.update { state ->
                        state.copy(
                            isGuest = payload.isGuest,
                            hasPassword = false,
                            googleLinked = false,
                            plan = effectivePlan,
                        )
                    }
                    payload.quota?.let { quota ->
                        onQuotaSnapshot(quota, effectivePlan)
                        runtimeSync(quota.month, quota.usedBytes, quota.limitBytes)
                    }
                    onServersRefreshNeeded()
                }
                else -> Unit
            }
        }
    }

    private fun finishOnboardingToHome(
        unlockedPro: Boolean,
        banner: String?,
        revenueCatBilling: RevenueCatBilling,
        stripeBilling: StripeBilling,
        runtimeSync: (String, Long, Long?) -> Unit,
    ) {
        prefs.onboardingCompleted = true
        prefs.markHomeLayoutDefaulted()
        uiState.update { state ->
            state.copy(
                screen = AppScreen.HOME,
                onboardingCompleted = true,
                authReturnToOnboarding = false,
                homeViewMode = HomeViewMode.MAP,
                homeLayoutChosen = true,
                plan = if (unlockedPro) "paid" else state.plan,
                quotaExceeded = if (unlockedPro) false else state.quotaExceeded,
                statusBanner = banner,
                onboarding = state.onboarding.copy(
                    paywallBusy = false,
                    paywallStatusMessage = null,
                    paywallStatusIsError = false,
                ),
            )
        }

        scope.launch {
            if (!hasSession()) {
                when (val guestResult = authRepository.continueAsGuest()) {
                    is AuthCallResult.Success -> {
                        val payload = guestResult.payload
                        val effectivePlan = if (unlockedPro || payload.plan == "paid") "paid" else payload.plan
                        uiState.update { state ->
                            state.copy(
                                isGuest = payload.isGuest,
                                hasPassword = false,
                                googleLinked = false,
                                plan = effectivePlan,
                            )
                        }
                        payload.quota?.let { onQuotaSnapshot(it, effectivePlan) }
                    }
                    else -> {
                        // Home remains interactive; user can retry or sign in from Settings if offline.
                    }
                }
            }

            if (hasSession() && unlockedPro && !uiState.value.isGuest) {
                val synced = billingCoordinator.syncAfterRevenueCatEvent(revenueCatBilling, stripeBilling)
                synced?.quota?.let { quota ->
                    val resolvedPlan = if (synced.isPaid) "paid" else uiState.value.plan
                    onQuotaSnapshot(quota, resolvedPlan)
                    runtimeSync(quota.month, quota.usedBytes, quota.limitBytes)
                }
            }
            onServersRefreshNeeded()
        }
    }

    private fun moveToStep(step: OnboardingStep) {
        uiState.update { state ->
            state.copy(
                onboarding = state.onboarding.copy(
                    currentStep = step,
                    paywallStatusMessage = null,
                    paywallStatusIsError = false,
                ),
            )
        }
    }

    private fun logPaywallViewedOnce(offeringId: String?) {
        val key = offeringId ?: "unavailable"
        if (paywallViewedLoggedForOffering == key) return
        paywallViewedLoggedForOffering = key
        analytics.trackPaywallViewed(
            offeringId = offeringId,
            dismissible = uiState.value.onboarding.paywallDismissible,
        )
    }

    private fun formatTrialKey(period: Period): String {
        val unit = when (period.unit) {
            Period.Unit.DAY -> "day"
            Period.Unit.WEEK -> "week"
            Period.Unit.MONTH -> "month"
            Period.Unit.YEAR -> "year"
            else -> "period"
        }
        return "${period.value}_$unit"
    }
}
