package dev.shuriko.vpn.app

import android.app.Activity
import android.app.Application
import androidx.annotation.StringRes
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.revenuecat.purchases.CustomerInfo
import com.revenuecat.purchases.Package
import com.revenuecat.purchases.Purchases
import com.revenuecat.purchases.PurchasesError
import com.revenuecat.purchases.models.StoreTransaction
import dev.shuriko.vpn.BuildConfig
import dev.shuriko.vpn.R
import dev.shuriko.vpn.VpnApplication
import dev.shuriko.vpn.app.model.AppScreen
import dev.shuriko.vpn.app.model.AppUiState
import dev.shuriko.vpn.connect.BillingInterval
import dev.shuriko.vpn.connect.ConnectInput
import dev.shuriko.vpn.connect.ConnectStep
import dev.shuriko.vpn.connect.connectStep
import dev.shuriko.vpn.core.analytics.DiagnosticsController
import dev.shuriko.vpn.core.analytics.FirebaseOnboardingAnalytics
import dev.shuriko.vpn.core.billing.BillingCoordinator
import dev.shuriko.vpn.core.billing.RevenueCatBilling
import dev.shuriko.vpn.core.billing.StripeBilling
import dev.shuriko.vpn.core.network.BlindTokenClient
import dev.shuriko.vpn.core.network.ControlApi
import dev.shuriko.vpn.core.network.HeldToken
import dev.shuriko.vpn.core.platform.DeviceIdentityProvider
import dev.shuriko.vpn.core.platform.InstalledAppsProvider
import dev.shuriko.vpn.core.storage.VpnPreferencesStore
import dev.shuriko.vpn.core.tunnel.ConnectionPhase
import dev.shuriko.vpn.core.tunnel.VpnConnectionController
import dev.shuriko.vpn.core.ui.theme.AppLanguage
import dev.shuriko.vpn.core.ui.theme.ThemeMode
import dev.shuriko.vpn.feature.auth.data.AuthRepository
import dev.shuriko.vpn.feature.auth.domain.AuthActionHandler
import dev.shuriko.vpn.feature.auth.model.AuthMode
import dev.shuriko.vpn.feature.home.domain.TunnelSessionUseCase
import dev.shuriko.vpn.feature.home.model.HomeViewMode
import dev.shuriko.vpn.feature.onboarding.domain.OnboardingActionHandler
import dev.shuriko.vpn.feature.onboarding.model.OnboardingStep
import dev.shuriko.vpn.feature.onboarding.model.VpnUseCase
import dev.shuriko.vpn.feature.pro.domain.BillingActionHandler
import dev.shuriko.vpn.feature.servers.data.ServersRepository
import dev.shuriko.vpn.feature.servers.domain.ServersActionHandler
import dev.shuriko.vpn.feature.servers.model.ServerFilter
import dev.shuriko.vpn.feature.servers.model.ServerNode
import dev.shuriko.vpn.feature.servers.model.ServersListState
import dev.shuriko.vpn.feature.settings.data.SettingsRepository
import dev.shuriko.vpn.feature.settings.domain.SettingsActionHandler
import dev.shuriko.vpn.feature.settings.model.DnsServerOption
import dev.shuriko.vpn.feature.settings.model.LocalNetworkOption
import dev.shuriko.vpn.feature.settings.model.SplitTunnelingMode
import dev.shuriko.vpn.feature.settings.model.VpnProtocolOption
import dev.shuriko.vpn.feature.home.ui.WorldGeoJsonCache
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import java.util.Locale

/**
 * Thin coordinator ViewModel exposing a single [AppUiState] stream and delegating
 * domain logic and I/O to feature repositories and action handlers.
 */
class VpnAppViewModel(application: Application) : AndroidViewModel(application) {
    private val prefs = VpnPreferencesStore(application)
    val api = ControlApi(BuildConfig.API_BASE).apply {
        session = prefs.sessionToken
        deviceId = DeviceIdentityProvider.hashedDeviceId(application)
        addressCache.loadSerialized(prefs.cachedHostIpsJson)
    }
    val held: HeldToken = prefs.loadHeldToken()
    val spareTokenPool = prefs.loadSpareTokenPool()

    private val authRepository = AuthRepository(api, prefs, application)
    private val serversRepository = ServersRepository(api)
    private val settingsRepository = SettingsRepository(application, prefs)
    private val billingCoordinator = BillingCoordinator(api)
    private val tunnelSessionUseCase = TunnelSessionUseCase(api, application.packageName)
    private val onboardingAnalytics = FirebaseOnboardingAnalytics(
        context = application,
        diagnosticsEnabledProvider = { mutableUiState.value.diagnosticsEnabled },
    )

    private val initialPlan = BlindTokenClient.planFromHeldToken(held.info)
    private val mutableUiState = MutableStateFlow(
        settingsRepository.buildInitialUiState(
            hasSession = api.session != null,
            initialPlan = initialPlan,
            initialExpiresAtMs = held.expiresAtMs,
            warnSoon = isWarnSoon(initialPlan, held.expiresAtMs),
        ).copy(
            revenueCatConfigured = Purchases.isConfigured,
        ),
    )
    val uiState: StateFlow<AppUiState> = mutableUiState.asStateFlow()

    private val authHandler: AuthActionHandler = AuthActionHandler(
        scope = viewModelScope,
        uiState = mutableUiState,
        authRepository = authRepository,
        held = held,
        localizedString = ::localizedStringArray,
        isWarnSoon = ::isWarnSoon,
        onServersRefreshNeeded = { refreshServers(showSkeleton = true) },
        onQuotaSnapshot = { quota, plan ->
            billingHandler.applyQuotaSnapshot(
                quota = quota,
                plan = plan,
                runtimeSync = ::syncRuntimeQuota,
            )
        },
        onResetQuota = ::resetRuntimeQuota,
        onAuthenticated = {
            onboardingHandler.markCompletedAfterLogin()
            billingHandler.drainOfflinePendingQuota(StripeBilling(api), ::syncRuntimeQuota)
        },
    )

    private val onboardingHandler: OnboardingActionHandler = OnboardingActionHandler(
        scope = viewModelScope,
        uiState = mutableUiState,
        prefs = prefs,
        authRepository = authRepository,
        billingCoordinator = billingCoordinator,
        analytics = onboardingAnalytics,
        hasSession = { !api.session.isNullOrBlank() },
        localizedString = ::localizedStringArray,
        resolveLocale = {
            runCatching { mutableUiState.value.appLanguage.resolveLocale() }.getOrDefault(Locale.getDefault())
        },
        onServersRefreshNeeded = { refreshServers(showSkeleton = true) },
        onQuotaSnapshot = { quota, plan ->
            billingHandler.applyQuotaSnapshot(
                quota = quota,
                plan = plan,
                runtimeSync = ::syncRuntimeQuota,
            )
        },
    )

    private val serversHandler: ServersActionHandler = ServersActionHandler(
        scope = viewModelScope,
        uiState = mutableUiState,
        serversRepository = serversRepository,
        settingsRepository = settingsRepository,
        localizedString = ::localizedStringArray,
        on401Retry = { authHandler.renewGuestOrExpireSessionOn401() },
        onServerLabelChanged = ::updateRuntimeServerLabel,
        isTunnelActive = {
            (getApplication<Application>() as? VpnApplication)
                ?.sessionRuntime?.connection?.state?.value?.phase == ConnectionPhase.ACTIVE
        },
    )

    private val settingsHandler: SettingsActionHandler = SettingsActionHandler(
        uiState = mutableUiState,
        settingsRepository = settingsRepository,
        serversRepository = serversRepository,
        tunnelSessionUseCase = tunnelSessionUseCase,
        onServerLabelChanged = ::updateRuntimeServerLabel,
        onDiagnosticsApplied = { enabled ->
            DiagnosticsController.applyUserPreference(application, enabled)
        },
    )

    private val billingHandler: BillingActionHandler = BillingActionHandler(
        scope = viewModelScope,
        uiState = mutableUiState,
        coordinator = billingCoordinator,
        hasSession = { !api.session.isNullOrBlank() },
        localizedString = ::localizedStringArray,
        isWarnSoon = ::isWarnSoon,
        onOpenUpgradeDialog = { openUpgradeDialog(forPro = true) },
        onNavigateToPro = { navigateTo(AppScreen.PRO) },
        onRefreshServers = { refreshServers(showSkeleton = false) },
        prefs = prefs,
    )

    init {
        if (api.session != null) {
            refreshServers(showSkeleton = true)
        }
        loadInstalledApps()
        runColdStartPreload()
    }

    private fun runColdStartPreload() {
        val appContext = getApplication<Application>()
        viewModelScope.launch {
            val minDisplay = async { delay(550L) }
            val geoJsonWarm = async(Dispatchers.IO) { WorldGeoJsonCache.getOrLoad(appContext) }
            val serverWarm = async {
                if (api.session != null) {
                    withTimeoutOrNull(1400L) {
                        mutableUiState.first { it.serversState !is ServersListState.Loading }
                    }
                }
            }
            minDisplay.await()
            geoJsonWarm.await()
            serverWarm.await()
            mutableUiState.update { it.copy(isAppLaunching = false) }
        }
    }

    private fun loadInstalledApps() {
        val appContext = getApplication<Application>()
        viewModelScope.launch {
            val discovered = InstalledAppsProvider.loadInstalledApps(appContext)
            mutableUiState.update { it.copy(installedApps = discovered) }
        }
    }

    fun navigateTo(screen: AppScreen) {
        mutableUiState.update { it.copy(screen = screen, statusBanner = null, authError = null) }
        if (screen == AppScreen.HOME || screen == AppScreen.SERVERS) {
            val currentServers = (mutableUiState.value.serversState as? ServersListState.Success)?.servers
            refreshServers(showSkeleton = currentServers.isNullOrEmpty())
        } else if (screen == AppScreen.SETTINGS && mutableUiState.value.installedApps.isEmpty()) {
            loadInstalledApps()
        }
    }

    // Auth & account actions
    fun onAuthModeChange(mode: AuthMode) = mutableUiState.update { it.copy(authMode = mode, authError = null) }
    fun onEmailChange(email: String) = mutableUiState.update { it.copy(email = email, authError = null) }
    fun onPasswordChange(password: String) = mutableUiState.update { it.copy(password = password, authError = null) }
    fun submitAuth() = authHandler.submitAuth()
    fun signInWithGoogle(activity: Activity) = authHandler.signInWithGoogle(activity)
    fun continueAsGuest() = authHandler.continueAsGuest()
    fun logout(connection: VpnConnectionController, revenueCatBilling: RevenueCatBilling? = null) =
        authHandler.logout(
            connection = connection,
            revenueCatBilling = revenueCatBilling,
            pendingQuotaDeltaBytes = consumePendingQuotaDeltaBytes(),
        )

    fun openUpgradeDialog(forPro: Boolean = false) = mutableUiState.update {
        it.copy(
            upgradeDialogVisible = true,
            upgradeModalForPro = forPro,
            upgradeEmail = it.email,
            upgradePassword = "",
            upgradeError = null,
            upgradeLoading = false,
            upgradeGoogleLoading = false,
        )
    }
    fun dismissUpgradeDialog() = mutableUiState.update {
        it.copy(
            upgradeDialogVisible = false,
            upgradeModalForPro = false,
            upgradePassword = "",
            upgradeError = null,
            upgradeLoading = false,
            upgradeGoogleLoading = false,
        )
    }
    fun onUpgradeEmailChange(email: String) = mutableUiState.update { it.copy(upgradeEmail = email, upgradeError = null) }
    fun onUpgradePasswordChange(password: String) = mutableUiState.update { it.copy(upgradePassword = password, upgradeError = null) }
    fun confirmUpgradeAccount(
        revenueCatBilling: RevenueCatBilling? = null,
        stripeBilling: StripeBilling = StripeBilling(api),
    ) = authHandler.confirmUpgradeAccount(
        onUpgradeLinkedForPro = {
            if (revenueCatBilling != null) {
                openProUpgrade(revenueCatBilling, stripeBilling)
            } else {
                navigateTo(AppScreen.PRO)
            }
        },
        onAccountLinked = {
            if (revenueCatBilling != null) {
                syncBillingAndQuota(stripeBilling, revenueCatBilling, ::syncRuntimeQuota)
            }
        },
    )
    fun confirmUpgradeAccountWithGoogle(
        activity: Activity,
        revenueCatBilling: RevenueCatBilling? = null,
        stripeBilling: StripeBilling = StripeBilling(api),
    ) = authHandler.confirmUpgradeAccountWithGoogle(
        activity = activity,
        onUpgradeLinkedForPro = {
            if (revenueCatBilling != null) {
                openProUpgrade(revenueCatBilling, stripeBilling)
            } else {
                navigateTo(AppScreen.PRO)
            }
        },
        onAccountLinked = {
            if (revenueCatBilling != null) {
                syncBillingAndQuota(stripeBilling, revenueCatBilling, ::syncRuntimeQuota)
            }
        },
    )

    // First-launch onboarding actions
    fun onOnboardingStepDisplayed(step: OnboardingStep) = onboardingHandler.onStepDisplayed(step)
    fun advanceOnboardingFromValueProp() = onboardingHandler.advanceFromValueProp()
    fun openLoginFromOnboarding() = onboardingHandler.openLoginFromOnboarding()
    fun returnToOnboardingFromAuth() = onboardingHandler.returnToOnboardingFromAuth()
    fun toggleOnboardingUseCase(useCase: VpnUseCase) = onboardingHandler.toggleUseCase(useCase)
    fun continueOnboardingFromPersonalization(revenueCatBilling: RevenueCatBilling) =
        onboardingHandler.continueFromPersonalization(revenueCatBilling)
    fun skipOnboardingPersonalization() = onboardingHandler.skipPersonalization()
    fun continueOnboardingFromTrust() = onboardingHandler.continueFromTrust()
    fun syncOnboardingInitialPermissions(vpnGranted: Boolean, notificationsGranted: Boolean) =
        onboardingHandler.syncInitialPermissionStates(vpnGranted, notificationsGranted)
    fun onOnboardingVpnPermissionResult(granted: Boolean) = onboardingHandler.onVpnPermissionResult(granted)
    fun onOnboardingNotificationPermissionResult(granted: Boolean) =
        onboardingHandler.onNotificationPermissionResult(granted)
    fun continueOnboardingFromPermissions(skipped: Boolean, revenueCatBilling: RevenueCatBilling) =
        onboardingHandler.continueFromPermissions(skipped, revenueCatBilling)
    fun navigateOnboardingBack(): Boolean = onboardingHandler.navigateBackStep()
    fun retryOnboardingPaywall(revenueCatBilling: RevenueCatBilling) =
        onboardingHandler.loadPaywallOffering(revenueCatBilling, forceRefresh = true)
    fun onOnboardingPaywallPurchaseStarted(rcPackage: Package) =
        onboardingHandler.onPaywallPurchaseStarted(rcPackage)
    fun onOnboardingPaywallPurchaseCompleted(
        customerInfo: CustomerInfo,
        storeTransaction: StoreTransaction,
        revenueCatBilling: RevenueCatBilling,
        stripeBilling: StripeBilling = StripeBilling(api),
        runtimeSync: (String, Long, Long?) -> Unit = { _, _, _ -> },
    ) = onboardingHandler.onPaywallPurchaseCompleted(
        customerInfo = customerInfo,
        storeTransaction = storeTransaction,
        revenueCatBilling = revenueCatBilling,
        stripeBilling = stripeBilling,
        runtimeSync = runtimeSync,
    )
    fun onOnboardingPaywallPurchaseCancelled() = onboardingHandler.onPaywallPurchaseCancelled()
    fun onOnboardingPaywallPurchaseError(
        error: PurchasesError,
        revenueCatBilling: RevenueCatBilling,
    ) = onboardingHandler.onPaywallPurchaseError(error, revenueCatBilling)
    fun onOnboardingPaywallRestoreStarted() = onboardingHandler.onPaywallRestoreStarted()
    fun onOnboardingPaywallRestoreCompleted(
        customerInfo: CustomerInfo,
        revenueCatBilling: RevenueCatBilling,
        stripeBilling: StripeBilling = StripeBilling(api),
        runtimeSync: (String, Long, Long?) -> Unit = { _, _, _ -> },
    ) = onboardingHandler.onPaywallRestoreCompleted(
        customerInfo = customerInfo,
        revenueCatBilling = revenueCatBilling,
        stripeBilling = stripeBilling,
        runtimeSync = runtimeSync,
    )
    fun onOnboardingPaywallRestoreError(
        error: PurchasesError,
        revenueCatBilling: RevenueCatBilling,
    ) = onboardingHandler.onPaywallRestoreError(error, revenueCatBilling)
    fun restoreOnboardingPurchases(
        revenueCatBilling: RevenueCatBilling,
        stripeBilling: StripeBilling = StripeBilling(api),
        runtimeSync: (String, Long, Long?) -> Unit = { _, _, _ -> },
    ) = onboardingHandler.restorePurchasesFromOnboarding(revenueCatBilling, stripeBilling, runtimeSync)
    fun dismissOnboardingPaywall(
        revenueCatBilling: RevenueCatBilling,
        stripeBilling: StripeBilling = StripeBilling(api),
        runtimeSync: (String, Long, Long?) -> Unit = { _, _, _ -> },
    ) = onboardingHandler.dismissPaywallToFree(revenueCatBilling, stripeBilling, runtimeSync)
    fun checkReinstallProSubscriber(
        revenueCatBilling: RevenueCatBilling,
        stripeBilling: StripeBilling = StripeBilling(api),
        runtimeSync: (String, Long, Long?) -> Unit = { _, _, _ -> },
    ) = onboardingHandler.checkReinstallProSubscriber(revenueCatBilling, stripeBilling, runtimeSync)
    fun ensureGuestSessionIfMissing(
        revenueCatBilling: RevenueCatBilling,
        stripeBilling: StripeBilling = StripeBilling(api),
        runtimeSync: (String, Long, Long?) -> Unit = { _, _, _ -> },
    ) = onboardingHandler.ensureGuestSessionIfMissing(revenueCatBilling, stripeBilling, runtimeSync)

    fun openDeleteDialog() = mutableUiState.update {
        it.copy(deleteDialogVisible = true, deletePassword = "", deleteError = null, deleteLoading = false)
    }
    fun dismissDeleteDialog() = mutableUiState.update {
        it.copy(deleteDialogVisible = false, deletePassword = "", deleteError = null, deleteLoading = false)
    }
    fun onDeletePasswordChange(password: String) = mutableUiState.update { it.copy(deletePassword = password, deleteError = null) }
    fun confirmDeleteAccount(connection: VpnConnectionController, revenueCatBilling: RevenueCatBilling? = null) =
        authHandler.confirmDeleteAccount(
            connection = connection,
            revenueCatBilling = revenueCatBilling,
            pendingQuotaDeltaBytes = consumePendingQuotaDeltaBytes(),
        )
    fun confirmDeleteAccountWithGoogle(
        activity: Activity,
        connection: VpnConnectionController,
        revenueCatBilling: RevenueCatBilling? = null,
    ) = authHandler.confirmDeleteAccountWithGoogle(
        activity = activity,
        connection = connection,
        revenueCatBilling = revenueCatBilling,
        pendingQuotaDeltaBytes = consumePendingQuotaDeltaBytes(),
    )

    // Server actions
    fun refreshServers(showSkeleton: Boolean = false) = serversHandler.refreshServers(showSkeleton)
    fun onSearchQueryChange(query: String) = mutableUiState.update { it.copy(searchQuery = query) }
    fun onServerFilterChange(filter: ServerFilter) = mutableUiState.update { it.copy(serverFilter = filter) }
    fun selectAutoServer(navigateHome: Boolean = true) = serversHandler.selectAutoServer(navigateHome)
    fun selectServer(server: ServerNode) = serversHandler.selectServer(server, navigateHome = true)
    fun quickSelectServer(serverId: String) = serversHandler.quickSelectServer(serverId)

    // VPN connection actions
    fun connect(
        connection: VpnConnectionController,
        replaceActive: Boolean = false,
        forceFreshToken: Boolean = false,
    ) {
        val currentState = mutableUiState.value
        val initialServer = currentState.optimalServer?.takeIf { currentState.autoSelectServer }
            ?: currentState.selectedServer
        if (initialServer == null) {
            mutableUiState.update {
                it.copy(screen = AppScreen.SERVERS, statusBanner = localizedString(R.string.home_msg_select_server_first))
            }
            return
        }
        val effectiveStep = tunnelSessionUseCase.evaluateConnectStep(currentState.plan, currentState.quotaExceeded, held)
        if (effectiveStep == ConnectStep.QUOTA_EXCEEDED) {
            mutableUiState.update { it.copy(quotaExceededModalVisible = true) }
            return
        }
        mutableUiState.update { it.copy(statusBanner = null) }
        updateRuntimeServerLabel(initialServer)

        tunnelSessionUseCase.prepareConnection(
            connection = connection,
            effectiveStep = effectiveStep,
            initialServer = initialServer,
            held = held,
            currentStateProvider = { mutableUiState.value },
            onPersistHeldToken = ::persistHeldToken,
            onSessionExpired = authHandler::renewGuestOrExpireSessionOn401,
            onQuotaExceeded = { quota ->
                spareTokenPool.clear()
                prefs.saveSpareTokenPool(spareTokenPool)
                if (quota != null) billingHandler.applyQuotaSnapshot(quota, currentState.plan, ::syncRuntimeQuota)
                mutableUiState.update { it.copy(quotaExceeded = true, quotaExceededModalVisible = true) }
            },
            onServerSelected = { chosen ->
                prefs.cachedHostIpsJson = api.addressCache.serialize()
                mutableUiState.update { it.copy(selectedServer = chosen) }
                updateRuntimeServerLabel(chosen)
            },
            onMeasureMissingPings = serversHandler::measureAllServerPings,
            replaceActive = replaceActive,
            forceFreshToken = forceFreshToken,
            spareTokenPool = spareTokenPool,
            onPersistSpareTokenPool = { pool -> prefs.saveSpareTokenPool(pool) },
        )
    }

    fun syncTokenWindow() {
        val expires = held.expiresAtMs
        val currentPlan = mutableUiState.value.plan
        mutableUiState.update { it.copy(tokenExpiresAtMs = expires, warnSoon = isWarnSoon(currentPlan, expires)) }
    }

    // Settings actions
    fun onKillSwitchChange(enabled: Boolean, applyToTunnel: (Boolean) -> Unit) = settingsHandler.onKillSwitchChange(enabled, applyToTunnel)
    fun onThemeModeChange(mode: ThemeMode) = settingsHandler.onThemeModeChange(mode)
    fun onHomeViewModeChange(mode: HomeViewMode) = settingsHandler.onHomeViewModeChange(mode)
    fun onAppLanguageChange(language: AppLanguage) = settingsHandler.onAppLanguageChange(language)
    fun onHapticFeedbackChange(enabled: Boolean) = settingsHandler.onHapticFeedbackChange(enabled)
    fun onDiagnosticsEnabledChange(enabled: Boolean) = settingsHandler.onDiagnosticsEnabledChange(enabled)
    fun triggerDevTestCrash() = DiagnosticsController.triggerTestCrash(getApplication())
    fun acceptVpnDisclosure() = settingsHandler.acceptVpnDisclosure()
    fun onVpnProtocolChange(protocol: VpnProtocolOption) = settingsHandler.onVpnProtocolChange(protocol)
    fun onLocalNetworkChange(option: LocalNetworkOption, connection: VpnConnectionController? = null) =
        settingsHandler.onLocalNetworkChange(option, connection)
    fun onDnsServerChange(option: DnsServerOption, connection: VpnConnectionController? = null) =
        settingsHandler.onDnsServerChange(option, connection)
    fun onSplitTunnelingModeChange(mode: SplitTunnelingMode, connection: VpnConnectionController? = null) =
        settingsHandler.onSplitTunnelingModeChange(mode, connection)
    fun onToggleSplitTunnelApp(packageName: String, connection: VpnConnectionController? = null) =
        settingsHandler.onToggleSplitTunnelApp(packageName, connection)
    fun onToggleShowSystemApps() = settingsHandler.onToggleShowSystemApps()
    fun onClearSplitTunnelApps(connection: VpnConnectionController? = null) = settingsHandler.onClearSplitTunnelApps(connection)
    fun onResetSettingsToDefault(connection: VpnConnectionController? = null, applyToTunnel: (Boolean) -> Unit) =
        settingsHandler.onResetSettingsToDefault(connection, applyToTunnel)

    // Pro billing & quota actions
    fun selectBillingInterval(interval: BillingInterval) = mutableUiState.update { it.copy(selectedBillingInterval = interval) }
    fun dismissQuotaExceededModal() = mutableUiState.update { it.copy(quotaExceededModalVisible = false) }
    fun onQuotaCutoffTriggered() = mutableUiState.update { it.copy(quotaExceeded = true, quotaExceededModalVisible = true) }
    fun dismissPaywallDialog() = mutableUiState.update { it.copy(paywallDialogVisible = false) }
    fun syncBillingAndQuota(stripeBilling: StripeBilling = StripeBilling(api), revenueCatBilling: RevenueCatBilling? = null, runtimeSync: (String, Long, Long?) -> Unit = { _, _, _ -> }) =
        billingHandler.syncBillingAndQuota(stripeBilling, revenueCatBilling, runtimeSync)
    fun reportQuotaDelta(
        deltaBytes: Long,
        stripeBilling: StripeBilling = StripeBilling(api),
        runtimeSync: (String, Long, Long?) -> Unit = { _, _, _ -> },
        onReportFailed: (Long) -> Unit = {},
        onReportConfirmed: ((Long, String, Long, Long?) -> Unit)? = null,
    ) = billingHandler.reportQuotaDelta(deltaBytes, stripeBilling, runtimeSync, onReportFailed, onReportConfirmed)
    fun loadProPlans(revenueCatBilling: RevenueCatBilling, stripeBilling: StripeBilling = StripeBilling(api)) =
        billingHandler.loadProPlans(revenueCatBilling, stripeBilling)
    fun openProUpgrade(revenueCatBilling: RevenueCatBilling, stripeBilling: StripeBilling = StripeBilling(api)) =
        billingHandler.openProUpgrade(revenueCatBilling, stripeBilling)
    fun subscribePro(activity: Activity, stripeBilling: StripeBilling = StripeBilling(api), revenueCatBilling: RevenueCatBilling? = null) =
        billingHandler.subscribePro(activity, stripeBilling, revenueCatBilling)
    fun openCustomerCenter(revenueCatBilling: RevenueCatBilling, stripeBilling: StripeBilling = StripeBilling(api)) =
        billingHandler.openCustomerCenter(revenueCatBilling, stripeBilling)
    fun dismissCustomerCenter(revenueCatBilling: RevenueCatBilling, stripeBilling: StripeBilling = StripeBilling(api), runtimeSync: (String, Long, Long?) -> Unit = { _, _, _ -> }) {
        mutableUiState.update { it.copy(customerCenterVisible = false) }
        billingHandler.syncBillingAndQuota(stripeBilling, revenueCatBilling, runtimeSync)
    }
    fun onRevenueCatPurchaseCompleted(customerInfo: CustomerInfo, revenueCatBilling: RevenueCatBilling, stripeBilling: StripeBilling = StripeBilling(api), runtimeSync: (String, Long, Long?) -> Unit = { _, _, _ -> }) =
        billingHandler.revenueCatEvents.onPurchaseCompleted(customerInfo, revenueCatBilling, stripeBilling, runtimeSync)
    fun onRevenueCatRestoreCompleted(customerInfo: CustomerInfo, revenueCatBilling: RevenueCatBilling, stripeBilling: StripeBilling = StripeBilling(api), runtimeSync: (String, Long, Long?) -> Unit = { _, _, _ -> }) =
        billingHandler.revenueCatEvents.onRestoreCompleted(customerInfo, revenueCatBilling, stripeBilling, runtimeSync)
    fun onRevenueCatPaywallError(error: PurchasesError, revenueCatBilling: RevenueCatBilling) =
        billingHandler.revenueCatEvents.onPaywallError(error, revenueCatBilling)
    fun restoreRevenueCatPurchases(revenueCatBilling: RevenueCatBilling, stripeBilling: StripeBilling = StripeBilling(api), runtimeSync: (String, Long, Long?) -> Unit = { _, _, _ -> }) =
        billingHandler.revenueCatEvents.restorePurchases(revenueCatBilling, stripeBilling, runtimeSync)
    fun onRevenueCatBackgroundEntitlementUpdate(hasActivePro: Boolean, revenueCatBilling: RevenueCatBilling, stripeBilling: StripeBilling = StripeBilling(api), runtimeSync: (String, Long, Long?) -> Unit = { _, _, _ -> }) =
        billingHandler.revenueCatEvents.onBackgroundEntitlementUpdate(hasActivePro, revenueCatBilling, stripeBilling, runtimeSync)
    fun verifyStripeSubscriptionStatus(stripeBilling: StripeBilling = StripeBilling(api), silent: Boolean = false) =
        billingHandler.verifyStripeSubscriptionStatus(stripeBilling, silent)

    private fun persistHeldToken(next: HeldToken) {
        held.replace(next)
        prefs.saveHeldToken(next)
        val updatedPlan = BlindTokenClient.planFromHeldToken(next.info)
        mutableUiState.update {
            it.copy(plan = updatedPlan, tokenExpiresAtMs = next.expiresAtMs, warnSoon = isWarnSoon(updatedPlan, next.expiresAtMs))
        }
    }

    private fun updateRuntimeServerLabel(server: ServerNode) {
        val activeLocale = runCatching { mutableUiState.value.appLanguage.resolveLocale() }.getOrDefault(Locale.getDefault())
        val label = serversRepository.formatServerLabel(server, activeLocale, localizedString(R.string.home_local_relay))
        (getApplication<Application>() as? VpnApplication)?.sessionRuntime?.setConnectedServerLabel(label)
    }

    private fun syncRuntimeQuota(month: String, usedBytes: Long, limitBytes: Long?) {
        (getApplication<Application>() as? VpnApplication)?.sessionRuntime?.syncServerQuota(month, usedBytes, limitBytes)
    }

    private fun resetRuntimeQuota() {
        (getApplication<Application>() as? VpnApplication)?.sessionRuntime?.resetQuotaState()
    }

    private fun consumePendingQuotaDeltaBytes(): Long =
        (getApplication<Application>() as? VpnApplication)?.sessionRuntime?.consumePendingDeltaBytes() ?: 0L

    private fun localizedString(@StringRes resId: Int, vararg formatArgs: Any): String =
        localizedStringArray(resId, formatArgs)

    private fun localizedStringArray(@StringRes resId: Int, formatArgs: Array<out Any>): String {
        val lang = runCatching { mutableUiState.value.appLanguage }.getOrDefault(AppLanguage.SYSTEM)
        val ctx = AppLanguage.createLocalizedContext(getApplication(), lang)
        return if (formatArgs.isEmpty()) ctx.getString(resId) else ctx.getString(resId, *formatArgs)
    }

    private fun isWarnSoon(plan: String, expiresAtMs: Long?): Boolean =
        connectStep(ConnectInput(plan, expiresAtMs, System.currentTimeMillis())) == ConnectStep.WARN_SOON
}
