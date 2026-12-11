package dev.shuriko.vpn.desktop.app

import dev.shuriko.vpn.connect.BillingInterval
import dev.shuriko.vpn.desktop.app.model.DesktopAppUiState
import dev.shuriko.vpn.desktop.app.model.DesktopAuthMode
import dev.shuriko.vpn.desktop.app.model.DesktopDnsServerOption
import dev.shuriko.vpn.desktop.app.model.DesktopHomeViewMode
import dev.shuriko.vpn.desktop.app.model.DesktopLocalNetworkOption
import dev.shuriko.vpn.desktop.app.model.DesktopOnboardingStep
import dev.shuriko.vpn.desktop.app.model.DesktopProPlansState
import dev.shuriko.vpn.desktop.app.model.DesktopScreen
import dev.shuriko.vpn.desktop.app.model.DesktopServerFilter
import dev.shuriko.vpn.desktop.app.model.DesktopServerNode
import dev.shuriko.vpn.desktop.app.model.DesktopThemeMode
import dev.shuriko.vpn.desktop.app.model.DesktopVpnProtocolOption
import dev.shuriko.vpn.desktop.app.model.DesktopVpnUseCase
import dev.shuriko.vpn.desktop.core.DesktopVpnClient
import dev.shuriko.vpn.desktop.core.i18n.DesktopAppLanguage
import dev.shuriko.vpn.desktop.feature.auth.logic.DesktopAuthCoordinator
import dev.shuriko.vpn.desktop.feature.home.logic.DesktopConnectionCoordinator
import dev.shuriko.vpn.desktop.feature.onboarding.logic.DesktopOnboardingCoordinator
import dev.shuriko.vpn.desktop.feature.pro.logic.DesktopBillingCoordinator
import dev.shuriko.vpn.desktop.feature.servers.logic.DesktopServersCoordinator
import dev.shuriko.vpn.desktop.feature.settings.logic.DesktopSettingsCoordinator
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * Slim coroutine-backed state facade for Shuriko VPN Desktop.
 * Owns the unified [uiState] and delegates feature workflows to dedicated coordinators
 * for onboarding, authentication, server discovery, connection/telemetry, billing, and settings.
 */
class DesktopAppController(
    val client: DesktopVpnClient = DesktopVpnClient(),
    private val ioDispatcher: CoroutineDispatcher = Dispatchers.IO,
    private val scope: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.Default),
) {
    private val initialScreen: DesktopScreen = when {
        !client.onboardingCompleted && client.sessionToken == null -> DesktopScreen.ONBOARDING
        client.sessionToken == null -> DesktopScreen.AUTH
        else -> DesktopScreen.HOME
    }

    private val _uiState = MutableStateFlow(
        DesktopAppUiState(
            screen = initialScreen,
            selectedUseCases = client.selectedUseCases,
            wireGuardInstalled = false,
            homeViewMode = client.homeViewMode,
            showHomeLayoutChooser = initialScreen == DesktopScreen.HOME && !client.homeLayoutChosen,
            appLanguage = client.appLanguage,
            themeMode = client.themeMode,
            email = client.email,
            isGuest = client.isGuest,
            hasPassword = client.hasPassword,
            googleLinked = client.googleLinked,
            plan = client.plan,
            tokenExpiresAtMs = client.tokenExpiresAtMs,
            warnSoon = client.isWarnSoon(),
            selectedServerId = client.selectedServerId,
            autoSelectServer = client.autoSelectServer,
            killSwitch = client.killSwitch,
            vpnProtocol = client.vpnProtocol,
            localNetworkOption = client.localNetworkOption,
            dnsServerOption = client.dnsServerOption,
            diagnosticsEnabled = client.diagnosticsEnabled,
        ),
    )
    val uiState: StateFlow<DesktopAppUiState> = _uiState.asStateFlow()

    private val showUpgradeGuestModalFlag = MutableStateFlow(false)
    val showUpgradeGuestModal: StateFlow<Boolean> = showUpgradeGuestModalFlag.asStateFlow()

    private val showDisconnectConfirmFlag = MutableStateFlow(false)
    val showDisconnectConfirm: StateFlow<Boolean> = showDisconnectConfirmFlag.asStateFlow()

    private val billingCoordinator = DesktopBillingCoordinator(
        client = client,
        uiState = _uiState,
        scope = scope,
        ioDispatcher = ioDispatcher,
        onEnterHome = ::enterHome,
    )

    private val serversCoordinator: DesktopServersCoordinator = DesktopServersCoordinator(
        client = client,
        uiState = _uiState,
        scope = scope,
        ioDispatcher = ioDispatcher,
        onConnectToServer = { server -> connectionCoordinator.connectToServer(server) },
    )

    private val connectionCoordinator: DesktopConnectionCoordinator = DesktopConnectionCoordinator(
        client = client,
        uiState = _uiState,
        showDisconnectConfirmFlag = showDisconnectConfirmFlag,
        scope = scope,
        ioDispatcher = ioDispatcher,
        resolveEffectiveSelectedServer = { serversCoordinator.effectiveSelectedServer() },
    )

    private val onboardingCoordinator = DesktopOnboardingCoordinator(
        client = client,
        uiState = _uiState,
        scope = scope,
        ioDispatcher = ioDispatcher,
        onEnterHome = ::enterHome,
        onLoadBillingPlans = { billingCoordinator.loadBillingPlans() },
    )

    private val authCoordinator = DesktopAuthCoordinator(
        client = client,
        uiState = _uiState,
        showUpgradeGuestModalFlag = showUpgradeGuestModalFlag,
        scope = scope,
        ioDispatcher = ioDispatcher,
        onEnterHome = ::enterHome,
        onDisconnectForAuthReset = { reportPending -> connectionCoordinator.disconnectForAuthReset(reportPending) },
        onStopCheckoutPolling = { billingCoordinator.stopCheckoutPolling() },
    )

    private val settingsCoordinator = DesktopSettingsCoordinator(
        client = client,
        uiState = _uiState,
        onReconfigureActiveTunnel = { connectionCoordinator.reconfigureActiveTunnel() },
    )

    init {
        connectionCoordinator.reconcileStartupOrphan()
        recheckWireGuard()
        loadBillingPlans()
        if (initialScreen == DesktopScreen.HOME) {
            refreshServers()
            syncBillingAndQuota()
        }
    }

    private fun enterHome() {
        _uiState.update {
            it.copy(
                screen = DesktopScreen.HOME,
                showHomeLayoutChooser = !client.homeLayoutChosen,
            )
        }
        refreshServers()
        syncBillingAndQuota()
    }

    fun navigateTo(screen: DesktopScreen) {
        authCoordinator.cancelGoogleBrowserFlow()
        if (screen != DesktopScreen.PRO && screen != DesktopScreen.ONBOARDING) {
            billingCoordinator.stopCheckoutPolling()
        }
        _uiState.update {
            it.copy(
                screen = screen,
                showServerSheet = false,
                proMessage = if (screen == DesktopScreen.PRO) null else it.proMessage,
                settingsBannerMessage = if (screen == DesktopScreen.SETTINGS) null else it.settingsBannerMessage,
            )
        }
        if (screen == DesktopScreen.PRO) {
            if (_uiState.value.proPlansState !is DesktopProPlansState.Ready) {
                loadBillingPlans()
            }
            if (client.sessionToken != null) {
                syncBillingAndQuota()
            }
        }
    }

    // Servers
    fun optimalServer(state: DesktopAppUiState = _uiState.value): DesktopServerNode? = serversCoordinator.optimalServer(state)
    fun effectiveSelectedServer(state: DesktopAppUiState = _uiState.value): DesktopServerNode? = serversCoordinator.effectiveSelectedServer(state)
    fun setServerSheetVisible(visible: Boolean) = serversCoordinator.setServerSheetVisible(visible)
    fun setServerSearchQuery(query: String) = serversCoordinator.setServerSearchQuery(query)
    fun setServerFilter(filter: DesktopServerFilter) = serversCoordinator.setServerFilter(filter)
    fun focusMapServer(server: DesktopServerNode?) = serversCoordinator.focusMapServer(server)
    fun selectAutoServer() = serversCoordinator.selectAutoServer()
    fun selectServer(server: DesktopServerNode, connectImmediatelyIfActive: Boolean = true) =
        serversCoordinator.selectServer(server, connectImmediatelyIfActive)
    fun refreshServers() = serversCoordinator.refreshServers()

    // Onboarding & WireGuard engine
    fun recheckWireGuard() = onboardingCoordinator.recheckWireGuard()
    fun installWireGuard() = onboardingCoordinator.installWireGuard()
    fun installWireGuardAndReconnect() = onboardingCoordinator.installWireGuard(
        onInstalled = { connectionCoordinator.quickConnect() },
    )
    fun dismissWireGuardInstallModal() = onboardingCoordinator.dismissWireGuardInstallModal()
    fun setOnboardingStep(step: DesktopOnboardingStep) = onboardingCoordinator.setOnboardingStep(step)
    fun toggleUseCase(useCase: DesktopVpnUseCase) = onboardingCoordinator.toggleUseCase(useCase)
    fun completeOnboardingFree() = onboardingCoordinator.completeOnboardingFree()
    fun openLoginFromOnboarding() = onboardingCoordinator.openLoginFromOnboarding()
    fun backToOnboarding() = onboardingCoordinator.backToOnboarding()
    fun confirmHomeLayoutChoice(mode: DesktopHomeViewMode) = onboardingCoordinator.confirmHomeLayoutChoice(mode)

    // Authentication & Account lifecycle
    fun setAuthMode(mode: DesktopAuthMode) = authCoordinator.setAuthMode(mode)
    fun submitEmailAuth(email: String, password: String, mode: DesktopAuthMode) = authCoordinator.submitEmailAuth(email, password, mode)
    fun continueWithGoogle() = authCoordinator.continueWithGoogle()
    fun continueAsGuest() = authCoordinator.continueAsGuest()
    fun promptUpgradeGuest() = authCoordinator.promptUpgradeGuest()
    fun dismissUpgradeGuestModal() = authCoordinator.dismissUpgradeGuestModal()
    fun submitUpgradeGuest(email: String, password: String) = authCoordinator.submitUpgradeGuest(email, password)
    fun upgradeGuestWithGoogle() = authCoordinator.upgradeGuestWithGoogle()
    fun copyGoogleAuthLink(): Boolean = authCoordinator.copyGoogleAuthLink()
    fun cancelGoogleBrowserFlow() = authCoordinator.cancelGoogleBrowserFlow()
    fun logout() = authCoordinator.logout()
    fun clearDeleteAccountError() = authCoordinator.clearDeleteAccountError()
    fun deleteAccount(password: String) = authCoordinator.deleteAccount(password)
    fun deleteAccountWithGoogle() = authCoordinator.deleteAccountWithGoogle()

    // Billing & Quota
    fun loadBillingPlans() = billingCoordinator.loadBillingPlans()
    fun selectBillingInterval(interval: BillingInterval) = billingCoordinator.selectBillingInterval(interval)
    fun startWebCheckout() = billingCoordinator.startWebCheckout()
    fun openCheckoutLink() = billingCoordinator.openCheckoutLink()
    fun copyCheckoutLink(): Boolean = billingCoordinator.copyCheckoutLink()
    fun verifyWebSubscription() = billingCoordinator.verifyWebSubscription()
    fun openManageSubscription() = billingCoordinator.openManageSubscription()
    fun syncBillingAndQuota() = billingCoordinator.syncBillingAndQuota()

    // VPN Connection & Telemetry
    fun handlePrimaryConnectClick() = connectionCoordinator.handlePrimaryConnectClick()
    fun quickConnect() = connectionCoordinator.quickConnect()
    fun connectToServer(server: DesktopServerNode) = connectionCoordinator.connectToServer(server)
    fun acceptVpnDisclosure() = connectionCoordinator.acceptVpnDisclosure()
    fun declineVpnDisclosure() = connectionCoordinator.declineVpnDisclosure()
    fun dismissQuotaModal() = connectionCoordinator.dismissQuotaModal()
    fun dismissDisconnectConfirm() = connectionCoordinator.dismissDisconnectConfirm()
    fun confirmDisconnect() = connectionCoordinator.confirmDisconnect()
    fun cancelConnect() = connectionCoordinator.cancelConnect()
    fun disconnect() = connectionCoordinator.disconnect()

    // Settings
    fun setThemeMode(mode: DesktopThemeMode) = settingsCoordinator.setThemeMode(mode)
    fun setHomeViewMode(mode: DesktopHomeViewMode) = settingsCoordinator.setHomeViewMode(mode)
    fun setAppLanguage(language: DesktopAppLanguage) = settingsCoordinator.setAppLanguage(language)
    fun setKillSwitch(enabled: Boolean) = settingsCoordinator.setKillSwitch(enabled)
    fun setVpnProtocol(option: DesktopVpnProtocolOption) = settingsCoordinator.setVpnProtocol(option)
    fun setLocalNetworkOption(option: DesktopLocalNetworkOption) = settingsCoordinator.setLocalNetworkOption(option)
    fun setDnsServerOption(option: DesktopDnsServerOption) = settingsCoordinator.setDnsServerOption(option)
    fun setDiagnosticsEnabled(enabled: Boolean) = settingsCoordinator.setDiagnosticsEnabled(enabled)
    fun resetSettingsToDefaults() = settingsCoordinator.resetSettingsToDefaults()

    fun openUrl(url: String) {
        scope.launch(ioDispatcher) { client.openUrlInBrowser(url) }
    }

    /**
     * Performs graceful off-UI-thread teardown (flushing pending quota and stopping the tunnel)
     * with a bounded timeout before invoking [onComplete] (e.g. `exitApplication()`).
     */
    fun shutdownAndExit(onComplete: () -> Unit) {
        authCoordinator.cancelGoogleBrowserFlow()
        billingCoordinator.stopCheckoutPolling()
        scope.launch {
            runCatching { connectionCoordinator.shutdownGracefully() }
            try {
                onComplete()
            } finally {
                scope.cancel()
            }
        }
    }

    fun shutdown() {
        authCoordinator.cancelGoogleBrowserFlow()
        billingCoordinator.stopCheckoutPolling()
        runCatching { client.disconnect() }
        scope.cancel()
    }
}
