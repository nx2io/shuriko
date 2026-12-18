package dev.shuriko.vpn.desktop.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.desktop.app.model.DesktopAppUiState
import dev.shuriko.vpn.desktop.app.model.DesktopHomeViewMode
import dev.shuriko.vpn.desktop.app.model.DesktopScreen
import dev.shuriko.vpn.desktop.app.model.DesktopServerNode
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopTheme
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens
import dev.shuriko.vpn.desktop.feature.auth.ui.DesktopAuthScreen
import dev.shuriko.vpn.desktop.feature.home.ui.DesktopMapHomeContent
import dev.shuriko.vpn.desktop.feature.home.ui.DesktopSimpleHomeContent
import dev.shuriko.vpn.desktop.feature.onboarding.ui.DesktopOnboardingScreen
import dev.shuriko.vpn.desktop.feature.pro.ui.DesktopProScreen
import dev.shuriko.vpn.desktop.feature.servers.ui.DesktopLocationsPanel
import dev.shuriko.vpn.desktop.feature.settings.ui.DesktopSettingsScreen

/**
 * Root Compose UI shell for Shuriko VPN Desktop.
 * - Compact window (< 840dp wide): Android-like single-pane flow with slide-up Server Overlay Sheet.
 * - Expanded window (>= 840dp wide): Responsive split-pane layout on Home showing Map/Simple on the left
 *   and the live Exit Locations directory on the right.
 */
@Composable
fun ShurikoDesktopApp(
    controller: DesktopAppController,
) {
    val uiState by controller.uiState.collectAsState()
    val showUpgradeGuestModal by controller.showUpgradeGuestModal.collectAsState()
    val showDisconnectConfirm by controller.showDisconnectConfirm.collectAsState()

    val optimalServer = controller.optimalServer(uiState)
    val selectedServer = controller.effectiveSelectedServer(uiState)
    val focusedServer = uiState.focusedMapServerId?.let { id -> uiState.servers.firstOrNull { it.id == id } }

    ShurikoDesktopTheme(
        themeMode = uiState.themeMode,
        appLanguage = uiState.appLanguage,
    ) {
        val colors = ShurikoDesktopThemeTokens.colors

        BoxWithConstraints(
            modifier = Modifier
                .fillMaxSize()
                .background(colors.canvas),
        ) {
            val isExpanded = maxWidth >= 840.dp

            when (uiState.screen) {
                DesktopScreen.ONBOARDING -> {
                    DesktopOnboardingScreen(
                        uiState = uiState,
                        hostOs = controller.client.hostOs,
                        onStepChange = controller::setOnboardingStep,
                        onToggleUseCase = controller::toggleUseCase,
                        onInstallWireGuard = controller::installWireGuard,
                        onRecheckWireGuard = controller::recheckWireGuard,
                        onSelectInterval = controller::selectBillingInterval,
                        onRetryPlans = controller::loadBillingPlans,
                        onSubscribeWeb = controller::startWebCheckout,
                        onOpenCheckoutLink = controller::openCheckoutLink,
                        onCopyCheckoutLink = controller::copyCheckoutLink,
                        onVerifySubscription = controller::verifyWebSubscription,
                        onCompleteOnboardingFree = controller::completeOnboardingFree,
                        onOpenLogin = controller::openLoginFromOnboarding,
                        onOpenTerms = { controller.openUrl(controller.client.termsOfUseUrl) },
                        onOpenPrivacy = { controller.openUrl(controller.client.privacyPolicyUrl) },
                    )
                }

                DesktopScreen.AUTH -> {
                    DesktopAuthScreen(
                        initialEmail = uiState.email,
                        authMode = uiState.authMode,
                        loading = uiState.authLoading,
                        googleBrowserState = uiState.authGoogleState,
                        errorKeyOrMessage = uiState.authError,
                        canGoBackToOnboarding = !controller.client.onboardingCompleted,
                        onAuthModeChange = controller::setAuthMode,
                        onSubmitEmail = controller::submitEmailAuth,
                        onContinueWithGoogle = controller::continueWithGoogle,
                        onCopyGoogleAuthLink = controller::copyGoogleAuthLink,
                        onCancelGoogleAuth = controller::cancelGoogleBrowserFlow,
                        onContinueAsGuest = controller::continueAsGuest,
                        onBackToOnboarding = controller::backToOnboarding,
                        onOpenTerms = { controller.openUrl(controller.client.termsOfUseUrl) },
                        onOpenPrivacy = { controller.openUrl(controller.client.privacyPolicyUrl) },
                    )
                }

                DesktopScreen.HOME -> {
                    if (isExpanded) {
                        Row(modifier = Modifier.fillMaxSize()) {
                            Box(modifier = Modifier.weight(1f).fillMaxHeight()) {
                                HomePane(
                                    uiState = uiState,
                                    selectedServer = selectedServer,
                                    optimalServer = optimalServer,
                                    focusedServer = focusedServer,
                                    showCompactLocationsTrigger = false,
                                    controller = controller,
                                )
                            }
                            Box(
                                modifier = Modifier
                                    .width(1.dp)
                                    .fillMaxHeight()
                                    .background(colors.borderSubtle),
                            )
                            Box(
                                modifier = Modifier
                                    .width(360.dp)
                                    .fillMaxHeight(),
                            ) {
                                DesktopLocationsPanel(
                                    serversState = uiState.serversState,
                                    servers = uiState.servers,
                                    optimalServer = optimalServer,
                                    selectedServerId = selectedServer?.id,
                                    autoSelectServer = uiState.autoSelectServer,
                                    searchQuery = uiState.serverSearchQuery,
                                    filter = uiState.serverFilter,
                                    userPlan = uiState.plan,
                                    onSearchChange = controller::setServerSearchQuery,
                                    onFilterChange = controller::setServerFilter,
                                    onRefresh = controller::refreshServers,
                                    onSelectAuto = controller::selectAutoServer,
                                    onSelectServer = { node -> controller.selectServer(node) },
                                    onClose = null,
                                )
                            }
                        }
                    } else {
                        HomePane(
                            uiState = uiState,
                            selectedServer = selectedServer,
                            optimalServer = optimalServer,
                            focusedServer = focusedServer,
                            showCompactLocationsTrigger = true,
                            controller = controller,
                        )
                    }
                }

                DesktopScreen.SETTINGS -> {
                    DesktopSettingsScreen(
                        uiState = uiState,
                        onBack = { controller.navigateTo(DesktopScreen.HOME) },
                        onSelectThemeMode = controller::setThemeMode,
                        onSelectHomeViewMode = controller::setHomeViewMode,
                        onSelectAppLanguage = controller::setAppLanguage,
                        onToggleKillSwitch = controller::setKillSwitch,
                        onSelectProtocol = controller::setVpnProtocol,
                        onSelectLocalNetwork = controller::setLocalNetworkOption,
                        onSelectDnsServer = controller::setDnsServerOption,
                        onToggleDiagnostics = controller::setDiagnosticsEnabled,
                        onOpenPro = { controller.navigateTo(DesktopScreen.PRO) },
                        onPromptUpgradeGuest = controller::promptUpgradeGuest,
                        onResetDefaults = controller::resetSettingsToDefaults,
                        onLogout = controller::logout,
                        onDeleteAccount = controller::deleteAccount,
                        onDeleteAccountWithGoogle = controller::deleteAccountWithGoogle,
                        onCopyGoogleAuthLink = controller::copyGoogleAuthLink,
                        onCancelGoogleAuth = controller::cancelGoogleBrowserFlow,
                        onClearDeleteError = controller::clearDeleteAccountError,
                        onOpenPrivacyPolicy = { controller.openUrl(controller.client.privacyPolicyUrl) },
                        onOpenTermsOfUse = { controller.openUrl(controller.client.termsOfUseUrl) },
                        onOpenDataSafety = { controller.openUrl(controller.client.dataSafetyUrl) },
                        onOpenDeletionPortal = { controller.openUrl(controller.client.deletionPortalUrl) },
                    )
                }

                DesktopScreen.PRO -> {
                    DesktopProScreen(
                        uiState = uiState,
                        onBack = { controller.navigateTo(DesktopScreen.HOME) },
                        onSelectInterval = controller::selectBillingInterval,
                        onRetryPlans = controller::loadBillingPlans,
                        onSubscribeWeb = controller::startWebCheckout,
                        onOpenCheckoutLink = controller::openCheckoutLink,
                        onCopyCheckoutLink = controller::copyCheckoutLink,
                        onVerifyStatus = controller::verifyWebSubscription,
                        onManageSubscription = controller::openManageSubscription,
                        onPromptUpgradeGuest = controller::promptUpgradeGuest,
                        onOpenTerms = { controller.openUrl(controller.client.termsOfUseUrl) },
                        onOpenPrivacy = { controller.openUrl(controller.client.privacyPolicyUrl) },
                    )
                }
            }

            DesktopModalsHost(
                isExpanded = isExpanded,
                uiState = uiState,
                optimalServer = optimalServer,
                showUpgradeGuestModal = showUpgradeGuestModal,
                showDisconnectConfirm = showDisconnectConfirm,
                controller = controller,
            )
        }
    }
}

@Composable
private fun HomePane(
    uiState: DesktopAppUiState,
    selectedServer: DesktopServerNode?,
    optimalServer: DesktopServerNode?,
    focusedServer: DesktopServerNode?,
    showCompactLocationsTrigger: Boolean,
    controller: DesktopAppController,
) {
    when (uiState.homeViewMode) {
        DesktopHomeViewMode.MAP -> {
            DesktopMapHomeContent(
                uiState = uiState,
                selectedServer = selectedServer,
                optimalServer = optimalServer,
                focusedServer = focusedServer,
                onServerDotClick = { node -> controller.focusMapServer(node) },
                onDismissPopup = { controller.focusMapServer(null) },
                onQuickConnect = controller::quickConnect,
                onConnectToNode = { node -> controller.connectToServer(node) },
                onDisconnect = { controller.handlePrimaryConnectClick() },
                onCancelConnect = controller::cancelConnect,
                onOpenLocations = { controller.setServerSheetVisible(true) },
                onOpenPro = { controller.navigateTo(DesktopScreen.PRO) },
                onOpenSettings = { controller.navigateTo(DesktopScreen.SETTINGS) },
                showLocationsTrigger = showCompactLocationsTrigger,
            )
        }

        DesktopHomeViewMode.SIMPLE -> {
            DesktopSimpleHomeContent(
                uiState = uiState,
                selectedServer = selectedServer,
                onConnectOrDisconnect = controller::handlePrimaryConnectClick,
                onOpenLocations = { controller.setServerSheetVisible(true) },
                onOpenPro = { controller.navigateTo(DesktopScreen.PRO) },
                onOpenSettings = { controller.navigateTo(DesktopScreen.SETTINGS) },
                showServerCard = showCompactLocationsTrigger,
            )
        }
    }
}
