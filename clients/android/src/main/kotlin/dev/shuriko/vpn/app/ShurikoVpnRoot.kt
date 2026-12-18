package dev.shuriko.vpn.app

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.shuriko.vpn.app.model.AppScreen
import dev.shuriko.vpn.core.billing.RevenueCatBilling
import dev.shuriko.vpn.core.billing.StripeBilling
import dev.shuriko.vpn.core.tunnel.ConnectionPhase
import dev.shuriko.vpn.core.tunnel.VpnConnectionViewModel
import dev.shuriko.vpn.feature.auth.ui.AuthScreen
import dev.shuriko.vpn.feature.home.ui.HomeScreen
import dev.shuriko.vpn.feature.onboarding.ui.OnboardingFlowScreen
import dev.shuriko.vpn.feature.pro.ui.ProScreen
import dev.shuriko.vpn.feature.servers.ui.ServerPickerScreen
import dev.shuriko.vpn.feature.settings.ui.SettingsScreen

private fun hasNotificationPermission(context: Context): Boolean {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.POST_NOTIFICATIONS,
        ) == PackageManager.PERMISSION_GRANTED
    } else {
        true
    }
}

@Composable
internal fun ShurikoVpnRoot(
    activity: Activity,
    appViewModel: VpnAppViewModel,
    tunnelViewModel: VpnConnectionViewModel,
    stripeBilling: StripeBilling,
    revenueCatBilling: RevenueCatBilling,
) {
    val uiState by appViewModel.uiState.collectAsStateWithLifecycle()
    val connectionState by tunnelViewModel.connection.state.collectAsStateWithLifecycle()
    val telemetryState by tunnelViewModel.telemetry.collectAsStateWithLifecycle()

    var essentialPermissionsPromptDismissed by rememberSaveable { mutableStateOf(false) }
    var showEssentialPermissionsModal by rememberSaveable { mutableStateOf(false) }
    var showVpnDisclosureModal by rememberSaveable { mutableStateOf(false) }
    var pendingConnectAfterPermissions by rememberSaveable { mutableStateOf(false) }

    fun proceedWithConnectAfterDisclosure(replaceActive: Boolean = false) {
        val missingPermissions = !hasNotificationPermission(activity)
        if (missingPermissions && !essentialPermissionsPromptDismissed && !replaceActive) {
            pendingConnectAfterPermissions = true
            showEssentialPermissionsModal = true
        } else {
            appViewModel.connect(tunnelViewModel.connection, replaceActive = replaceActive)
        }
    }

    val notificationPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) { _ ->
        if (pendingConnectAfterPermissions) {
            pendingConnectAfterPermissions = false
            appViewModel.connect(tunnelViewModel.connection)
        }
    }

    val triggerOpenPro: () -> Unit = {
        appViewModel.openProUpgrade(revenueCatBilling, stripeBilling)
    }

    LaunchedEffect(uiState.isAppLaunching, uiState.onboardingCompleted) {
        if (!uiState.isAppLaunching && !uiState.onboardingCompleted && uiState.screen == AppScreen.ONBOARDING) {
            appViewModel.checkReinstallProSubscriber(
                revenueCatBilling = revenueCatBilling,
                stripeBilling = stripeBilling,
                runtimeSync = tunnelViewModel::syncServerQuota,
            )
        }
    }

    LaunchedEffect(uiState.screen, uiState.plan, uiState.isGuest) {
        if (uiState.screen == AppScreen.HOME) {
            if (appViewModel.api.session.isNullOrBlank() && uiState.onboardingCompleted) {
                appViewModel.ensureGuestSessionIfMissing(
                    revenueCatBilling = revenueCatBilling,
                    stripeBilling = stripeBilling,
                    runtimeSync = tunnelViewModel::syncServerQuota,
                )
            }
            appViewModel.syncBillingAndQuota(
                stripeBilling = stripeBilling,
                revenueCatBilling = revenueCatBilling,
                runtimeSync = tunnelViewModel::syncServerQuota,
            )
        } else if (uiState.screen == AppScreen.PRO && !uiState.isPaid) {
            appViewModel.loadProPlans(revenueCatBilling, stripeBilling)
        }
    }

    LaunchedEffect(uiState.screen, uiState.isAppLaunching, uiState.homeLayoutChosen, uiState.onboardingCompleted) {
        if (uiState.screen == AppScreen.HOME &&
            !uiState.isAppLaunching &&
            uiState.homeLayoutChosen &&
            !uiState.onboardingCompleted &&
            !essentialPermissionsPromptDismissed
        ) {
            if (!hasNotificationPermission(activity)) {
                showEssentialPermissionsModal = true
            }
        }
    }

    AppModalsHost(
        uiState = uiState,
        monthlyUsedBytes = telemetryState.monthlyUsedBytes,
        showVpnDisclosureModal = showVpnDisclosureModal,
        showEssentialPermissionsModal = showEssentialPermissionsModal,
        appViewModel = appViewModel,
        onOpenPro = triggerOpenPro,
        onConfirmUpgradeAccount = {
            appViewModel.confirmUpgradeAccount(revenueCatBilling, stripeBilling)
        },
        onConfirmUpgradeWithGoogle = {
            appViewModel.confirmUpgradeAccountWithGoogle(activity, revenueCatBilling, stripeBilling)
        },
        onConfirmVpnDisclosure = {
            showVpnDisclosureModal = false
            appViewModel.acceptVpnDisclosure()
            proceedWithConnectAfterDisclosure()
        },
        onDismissVpnDisclosure = {
            showVpnDisclosureModal = false
        },
        onConfirmEssentialPermissions = {
            showEssentialPermissionsModal = false
            essentialPermissionsPromptDismissed = true
            if (!hasNotificationPermission(activity) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            } else if (pendingConnectAfterPermissions) {
                pendingConnectAfterPermissions = false
                appViewModel.connect(tunnelViewModel.connection)
            }
        },
        onDismissEssentialPermissions = {
            showEssentialPermissionsModal = false
            essentialPermissionsPromptDismissed = true
            if (pendingConnectAfterPermissions) {
                pendingConnectAfterPermissions = false
                appViewModel.connect(tunnelViewModel.connection)
            }
        },
    )

    val hasPushedOverlay = (uiState.paywallDialogVisible && uiState.plan != "paid" && revenueCatBilling.isConfigured) ||
        (uiState.customerCenterVisible && revenueCatBilling.isConfigured)
    val overlayProgress by animateFloatAsState(
        targetValue = if (hasPushedOverlay) 1f else 0f,
        animationSpec = tween(
            durationMillis = NAV_TRANSITION_DURATION_MS,
            easing = FastOutSlowInEasing,
        ),
        label = "pushed-overlay-parallax",
    )

    Box(modifier = Modifier.fillMaxSize()) {
        AnimatedContent(
            targetState = uiState.screen,
            transitionSpec = { buildScreenTransition() },
            label = "screen-navigation",
            modifier = Modifier
                .fillMaxSize()
                .graphicsLayer {
                    translationX = -size.width * UNDERLYING_PARALLAX_RATIO * overlayProgress
                    alpha = 1f - (1f - UNDERLYING_DIM_ALPHA) * overlayProgress
                },
        ) { screen ->
            when (screen) {
                AppScreen.ONBOARDING -> {
                    OnboardingFlowScreen(
                        activity = activity,
                        state = uiState.onboarding,
                        hapticFeedback = uiState.hapticFeedback,
                        onStepDisplayed = appViewModel::onOnboardingStepDisplayed,
                        onBackStep = { appViewModel.navigateOnboardingBack() },
                        onAdvanceValueProp = appViewModel::advanceOnboardingFromValueProp,
                        onOpenLogin = appViewModel::openLoginFromOnboarding,
                        onToggleUseCase = appViewModel::toggleOnboardingUseCase,
                        onContinuePersonalization = {
                            appViewModel.continueOnboardingFromPersonalization(revenueCatBilling)
                        },
                        onSkipPersonalization = appViewModel::skipOnboardingPersonalization,
                        onContinueTrust = appViewModel::continueOnboardingFromTrust,
                        onSyncInitialPermissions = appViewModel::syncOnboardingInitialPermissions,
                        onVpnPermissionResult = appViewModel::onOnboardingVpnPermissionResult,
                        onNotificationPermissionResult = appViewModel::onOnboardingNotificationPermissionResult,
                        onContinuePermissions = { skipped ->
                            appViewModel.continueOnboardingFromPermissions(skipped, revenueCatBilling)
                        },
                        onRetryPaywallOfferings = {
                            appViewModel.retryOnboardingPaywall(revenueCatBilling)
                        },
                        onPaywallPurchaseStarted = appViewModel::onOnboardingPaywallPurchaseStarted,
                        onPaywallPurchaseCompleted = { customerInfo, storeTransaction ->
                            appViewModel.onOnboardingPaywallPurchaseCompleted(
                                customerInfo = customerInfo,
                                storeTransaction = storeTransaction,
                                revenueCatBilling = revenueCatBilling,
                                stripeBilling = stripeBilling,
                                runtimeSync = tunnelViewModel::syncServerQuota,
                            )
                        },
                        onPaywallPurchaseCancelled = appViewModel::onOnboardingPaywallPurchaseCancelled,
                        onPaywallPurchaseError = { error ->
                            appViewModel.onOnboardingPaywallPurchaseError(error, revenueCatBilling)
                        },
                        onPaywallRestoreStarted = appViewModel::onOnboardingPaywallRestoreStarted,
                        onPaywallRestoreCompleted = { customerInfo ->
                            appViewModel.onOnboardingPaywallRestoreCompleted(
                                customerInfo = customerInfo,
                                revenueCatBilling = revenueCatBilling,
                                stripeBilling = stripeBilling,
                                runtimeSync = tunnelViewModel::syncServerQuota,
                            )
                        },
                        onPaywallRestoreError = { error ->
                            appViewModel.onOnboardingPaywallRestoreError(error, revenueCatBilling)
                        },
                        onRestorePurchasesFallback = {
                            appViewModel.restoreOnboardingPurchases(
                                revenueCatBilling = revenueCatBilling,
                                stripeBilling = stripeBilling,
                                runtimeSync = tunnelViewModel::syncServerQuota,
                            )
                        },
                        onDismissPaywall = {
                            appViewModel.dismissOnboardingPaywall(
                                revenueCatBilling = revenueCatBilling,
                                stripeBilling = stripeBilling,
                                runtimeSync = tunnelViewModel::syncServerQuota,
                            )
                        },
                    )
                }

                AppScreen.AUTH -> {
                    AuthScreen(
                        authMode = uiState.authMode,
                        email = uiState.email,
                        password = uiState.password,
                        isLoading = uiState.authLoading,
                        errorMessage = uiState.authError,
                        onAuthModeChange = appViewModel::onAuthModeChange,
                        onEmailChange = appViewModel::onEmailChange,
                        onPasswordChange = appViewModel::onPasswordChange,
                        onSubmit = appViewModel::submitAuth,
                        isGoogleLoading = uiState.googleAuthLoading,
                        onContinueWithGoogle = { appViewModel.signInWithGoogle(activity) },
                        isGuestLoading = uiState.guestLoading,
                        onContinueAsGuest = appViewModel::continueAsGuest,
                        onBack = if (uiState.authReturnToOnboarding) {
                            appViewModel::returnToOnboardingFromAuth
                        } else {
                            null
                        },
                    )
                }

                AppScreen.HOME -> {
                    val homeAllServers = remember(uiState.allServers) {
                        uiState.allServers.map { it.toHomeServer() }
                    }
                    val triggerConnect: () -> Unit = {
                        if (!uiState.vpnDisclosureAccepted) {
                            showVpnDisclosureModal = true
                        } else {
                            proceedWithConnectAfterDisclosure()
                        }
                    }
                    HomeScreen(
                        plan = uiState.plan,
                        connection = connectionState,
                        server = uiState.selectedServer?.toHomeServer(),
                        warnSoon = uiState.warnSoon,
                        killSwitch = uiState.killSwitch,
                        telemetry = telemetryState,
                        trafficTotals = tunnelViewModel::trafficTotals,
                        onKillSwitch = { enabled ->
                            appViewModel.onKillSwitchChange(enabled) { tunnelViewModel.killSwitch = it }
                        },
                        onConnect = triggerConnect,
                        onDisconnect = {
                            tunnelViewModel.connection.disconnect()
                        },
                        onPickServer = {
                            appViewModel.navigateTo(AppScreen.SERVERS)
                        },
                        onOpenSettings = {
                            appViewModel.navigateTo(AppScreen.SETTINGS)
                        },
                        onOpenPro = triggerOpenPro,
                        statusBanner = uiState.statusBanner,
                        hapticFeedback = uiState.hapticFeedback,
                        isAutoSelectedServer = uiState.autoSelectServer,
                        tokenExpiresAtMs = uiState.tokenExpiresAtMs,
                        allServers = homeAllServers,
                        onQuickSelectServer = appViewModel::quickSelectServer,
                        homeViewMode = uiState.homeViewMode,
                        onHomeViewModeChange = appViewModel::onHomeViewModeChange,
                        onConnectToServer = { serverId ->
                            val wasDifferent = uiState.selectedServer?.id != serverId
                            appViewModel.quickSelectServer(serverId)
                            if (connectionState.phase == ConnectionPhase.ACTIVE) {
                                if (wasDifferent) {
                                    proceedWithConnectAfterDisclosure(replaceActive = true)
                                }
                            } else {
                                triggerConnect()
                            }
                        },
                        onQuickConnectOptimal = {
                            if (uiState.autoSelectServer || uiState.selectedServer == null) {
                                appViewModel.selectAutoServer(navigateHome = false)
                            }
                            if (connectionState.phase == ConnectionPhase.ACTIVE) {
                                proceedWithConnectAfterDisclosure(replaceActive = true)
                            } else {
                                triggerConnect()
                            }
                        },
                        serversState = uiState.serversState,
                        filteredServers = uiState.filteredServers,
                        optimalServer = uiState.optimalServer,
                        searchQuery = uiState.searchQuery,
                        activeFilter = uiState.serverFilter,
                        isRefreshingServers = uiState.isRefreshingServers,
                        onSearchQueryChange = appViewModel::onSearchQueryChange,
                        onFilterChange = appViewModel::onServerFilterChange,
                        onSelectAutoServerStayHome = { appViewModel.selectAutoServer(navigateHome = false) },
                        onRefreshServers = { appViewModel.refreshServers(showSkeleton = false) },
                        quotaUsedBytes = maxOf(uiState.quotaUsedBytes, telemetryState.monthlyUsedBytes),
                        quotaLimitBytes = uiState.quotaLimitBytes,
                        quotaExceeded = uiState.quotaExceeded || telemetryState.isQuotaExceeded,
                        showProButton = uiState.proButtonReady,
                    )
                }

                AppScreen.SERVERS -> {
                    ServerPickerScreen(
                        serversState = uiState.serversState,
                        filteredServers = uiState.filteredServers,
                        selectedServerId = uiState.selectedServer?.id,
                        searchQuery = uiState.searchQuery,
                        activeFilter = uiState.serverFilter,
                        isRefreshing = uiState.isRefreshingServers,
                        onSearchQueryChange = appViewModel::onSearchQueryChange,
                        onFilterChange = appViewModel::onServerFilterChange,
                        onSelectServer = { server ->
                            val wasDifferent = uiState.selectedServer?.id != server.id
                            appViewModel.selectServer(server)
                            if (connectionState.phase == ConnectionPhase.ACTIVE && wasDifferent) {
                                proceedWithConnectAfterDisclosure(replaceActive = true)
                            }
                        },
                        onRefresh = { appViewModel.refreshServers(showSkeleton = false) },
                        onBack = { appViewModel.navigateTo(AppScreen.HOME) },
                        autoSelectServer = uiState.autoSelectServer,
                        optimalServer = uiState.optimalServer,
                        onSelectAutoServer = {
                            appViewModel.selectAutoServer(navigateHome = true)
                            if (connectionState.phase == ConnectionPhase.ACTIVE) {
                                proceedWithConnectAfterDisclosure(replaceActive = true)
                            }
                        },
                        plan = uiState.plan,
                        onOpenPro = triggerOpenPro,
                    )
                }

                AppScreen.SETTINGS -> {
                    SettingsScreen(
                        plan = uiState.plan,
                        killSwitch = uiState.killSwitch,
                        themeMode = uiState.themeMode,
                        appLanguage = uiState.appLanguage,
                        vpnProtocol = uiState.vpnProtocol,
                        localNetwork = uiState.localNetwork,
                        dnsServer = uiState.dnsServer,
                        splitTunnelingMode = uiState.splitTunnelingMode,
                        includedApps = uiState.includedApps,
                        excludedApps = uiState.excludedApps,
                        showSystemApps = uiState.showSystemApps,
                        installedApps = uiState.installedApps,
                        deleteDialogVisible = uiState.deleteDialogVisible,
                        deletePassword = uiState.deletePassword,
                        deleteLoading = uiState.deleteLoading,
                        deleteError = uiState.deleteError,
                        onKillSwitchChange = { enabled ->
                            appViewModel.onKillSwitchChange(enabled) { tunnelViewModel.killSwitch = it }
                        },
                        onThemeModeChange = appViewModel::onThemeModeChange,
                        onAppLanguageChange = appViewModel::onAppLanguageChange,
                        onVpnProtocolChange = appViewModel::onVpnProtocolChange,
                        onLocalNetworkChange = { option ->
                            appViewModel.onLocalNetworkChange(option, tunnelViewModel.connection)
                        },
                        onDnsServerChange = { option ->
                            appViewModel.onDnsServerChange(option, tunnelViewModel.connection)
                        },
                        onSplitTunnelingModeChange = { mode ->
                            appViewModel.onSplitTunnelingModeChange(mode, tunnelViewModel.connection)
                        },
                        onToggleSplitTunnelApp = { pkg ->
                            appViewModel.onToggleSplitTunnelApp(pkg, tunnelViewModel.connection)
                        },
                        onToggleShowSystemApps = appViewModel::onToggleShowSystemApps,
                        onClearSplitTunnelApps = {
                            appViewModel.onClearSplitTunnelApps(tunnelViewModel.connection)
                        },
                        onResetSettings = {
                            appViewModel.onResetSettingsToDefault(tunnelViewModel.connection) {
                                tunnelViewModel.killSwitch = it
                            }
                        },
                        onOpenPro = triggerOpenPro,
                        onLogout = { appViewModel.logout(tunnelViewModel.connection, revenueCatBilling) },
                        onOpenDeleteDialog = appViewModel::openDeleteDialog,
                        onDismissDeleteDialog = appViewModel::dismissDeleteDialog,
                        onDeletePasswordChange = appViewModel::onDeletePasswordChange,
                        onConfirmDeleteAccount = {
                            appViewModel.confirmDeleteAccount(tunnelViewModel.connection, revenueCatBilling)
                        },
                        onBack = { appViewModel.navigateTo(AppScreen.HOME) },
                        hapticFeedback = uiState.hapticFeedback,
                        onHapticFeedbackChange = appViewModel::onHapticFeedbackChange,
                        isGuest = uiState.isGuest,
                        hasPassword = uiState.hasPassword,
                        googleLinked = uiState.googleLinked,
                        onConfirmDeleteAccountWithGoogle = {
                            appViewModel.confirmDeleteAccountWithGoogle(
                                activity = activity,
                                connection = tunnelViewModel.connection,
                                revenueCatBilling = revenueCatBilling,
                            )
                        },
                        onOpenUpgradeDialog = { appViewModel.openUpgradeDialog(forPro = false) },
                        homeViewMode = uiState.homeViewMode,
                        onHomeViewModeChange = appViewModel::onHomeViewModeChange,
                        showManageSubscription = revenueCatBilling.isConfigured && (uiState.isPaid || !uiState.isGuest),
                        onManageSubscription = {
                            appViewModel.openCustomerCenter(revenueCatBilling, stripeBilling)
                        },
                        diagnosticsEnabled = uiState.diagnosticsEnabled,
                        onDiagnosticsEnabledChange = appViewModel::onDiagnosticsEnabledChange,
                        onTriggerDevTestCrash = appViewModel::triggerDevTestCrash,
                    )
                }

                AppScreen.PRO -> {
                    ProScreen(
                        plan = uiState.plan,
                        isActivating = uiState.proActivating,
                        statusMessage = uiState.statusBanner,
                        selectedInterval = uiState.selectedBillingInterval,
                        plansState = uiState.proPlansState,
                        freeMonthlyQuotaBytes = uiState.quotaLimitBytes,
                        onSelectInterval = appViewModel::selectBillingInterval,
                        onRetryPricing = { appViewModel.loadProPlans(revenueCatBilling, stripeBilling) },
                        onSubscribe = { appViewModel.subscribePro(activity, stripeBilling, revenueCatBilling) },
                        onVerifySubscription = { appViewModel.verifyStripeSubscriptionStatus(stripeBilling, silent = false) },
                        revenueCatConfigured = revenueCatBilling.isConfigured,
                        stripeCheckoutPending = uiState.stripeCheckoutPending,
                        onManageSubscription = {
                            appViewModel.openCustomerCenter(revenueCatBilling, stripeBilling)
                        },
                        onRestorePurchases = {
                            appViewModel.restoreRevenueCatPurchases(
                                revenueCatBilling = revenueCatBilling,
                                stripeBilling = stripeBilling,
                                runtimeSync = tunnelViewModel::syncServerQuota,
                            )
                        },
                        onBack = { appViewModel.navigateTo(AppScreen.HOME) },
                        isGuest = uiState.isGuest,
                    )
                }
            }
        }

        PaywallAndLaunchOverlays(
            uiState = uiState,
            appViewModel = appViewModel,
            tunnelViewModel = tunnelViewModel,
            stripeBilling = stripeBilling,
            revenueCatBilling = revenueCatBilling,
        )
    }
}
