package dev.shuriko.vpn.feature.settings.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CleaningServices
import androidx.compose.material.icons.outlined.ManageAccounts
import androidx.compose.material.icons.outlined.Palette
import androidx.compose.material.icons.outlined.PrivacyTip
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.platform.BatteryOptimizationHelper
import dev.shuriko.vpn.core.ui.components.ScreenTopBar
import dev.shuriko.vpn.core.ui.components.ShurikoAnimatedModal
import dev.shuriko.vpn.core.ui.components.ShurikoModalActionButton
import dev.shuriko.vpn.core.ui.components.ShurikoModalButtonStyle
import dev.shuriko.vpn.core.ui.theme.AppLanguage
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import dev.shuriko.vpn.core.ui.theme.ThemeMode
import dev.shuriko.vpn.feature.home.model.HomeViewMode
import dev.shuriko.vpn.feature.settings.model.DnsServerOption
import dev.shuriko.vpn.feature.settings.model.InstalledAppInfo
import dev.shuriko.vpn.feature.settings.model.LocalNetworkOption
import dev.shuriko.vpn.feature.settings.model.SplitTunnelingMode
import dev.shuriko.vpn.feature.settings.model.VpnProtocolOption
import kotlin.math.roundToInt

private enum class SettingsPage {
    HUB,
    CONNECTION,
    APPEARANCE,
    ACCOUNT,
    PRIVACY_ABOUT,
}

private const val SETTINGS_SUBPAGE_TRANSITION_MS = 280
private const val SETTINGS_UNDERLYING_PARALLAX = 0.09f
private const val SETTINGS_UNDERLYING_DIM = 0.88f

@Composable
fun SettingsScreen(
    plan: String,
    killSwitch: Boolean,
    themeMode: ThemeMode,
    vpnProtocol: VpnProtocolOption,
    localNetwork: LocalNetworkOption,
    dnsServer: DnsServerOption,
    splitTunnelingMode: SplitTunnelingMode,
    includedApps: Set<String>,
    excludedApps: Set<String>,
    showSystemApps: Boolean,
    installedApps: List<InstalledAppInfo>,
    deleteDialogVisible: Boolean,
    deletePassword: String,
    deleteLoading: Boolean,
    deleteError: String?,
    onKillSwitchChange: (Boolean) -> Unit,
    onThemeModeChange: (ThemeMode) -> Unit,
    onVpnProtocolChange: (VpnProtocolOption) -> Unit,
    onLocalNetworkChange: (LocalNetworkOption) -> Unit,
    onDnsServerChange: (DnsServerOption) -> Unit,
    onSplitTunnelingModeChange: (SplitTunnelingMode) -> Unit,
    onToggleSplitTunnelApp: (String) -> Unit,
    onToggleShowSystemApps: () -> Unit,
    onClearSplitTunnelApps: () -> Unit,
    onResetSettings: () -> Unit,
    onOpenPro: () -> Unit,
    onLogout: () -> Unit,
    onOpenDeleteDialog: () -> Unit,
    onDismissDeleteDialog: () -> Unit,
    onDeletePasswordChange: (String) -> Unit,
    onConfirmDeleteAccount: () -> Unit,
    onBack: () -> Unit,
    appLanguage: AppLanguage = AppLanguage.SYSTEM,
    onAppLanguageChange: (AppLanguage) -> Unit = {},
    hapticFeedback: Boolean = true,
    onHapticFeedbackChange: (Boolean) -> Unit = {},
    isGuest: Boolean = false,
    hasPassword: Boolean = true,
    googleLinked: Boolean = false,
    onConfirmDeleteAccountWithGoogle: () -> Unit = {},
    onOpenUpgradeDialog: () -> Unit = {},
    homeViewMode: HomeViewMode = HomeViewMode.MAP,
    onHomeViewModeChange: (HomeViewMode) -> Unit = {},
    showManageSubscription: Boolean = false,
    onManageSubscription: () -> Unit = {},
    diagnosticsEnabled: Boolean = false,
    onDiagnosticsEnabledChange: (Boolean) -> Unit = {},
    onTriggerDevTestCrash: () -> Unit = {},
) {
    var currentPage by rememberSaveable { mutableStateOf(SettingsPage.HUB) }

    BackHandler {
        if (currentPage != SettingsPage.HUB) {
            currentPage = SettingsPage.HUB
        } else {
            onBack()
        }
    }

    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val isPaid = plan == "paid"

    var isBatteryExcluded by remember {
        mutableStateOf(BatteryOptimizationHelper.isIgnoringBatteryOptimizations(context))
    }
    DisposableEffect(lifecycleOwner, context) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                isBatteryExcluded = BatteryOptimizationHelper.isIgnoringBatteryOptimizations(context)
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
        }
    }

    var activePicker by remember { mutableStateOf(ActiveSettingsPicker.NONE) }
    var lastRenderedPicker by remember { mutableStateOf(ActiveSettingsPicker.PROTOCOL) }
    if (activePicker != ActiveSettingsPicker.NONE) {
        lastRenderedPicker = activePicker
    }

    var showResetConfirm by remember { mutableStateOf(false) }
    var showLogoutConfirm by remember { mutableStateOf(false) }
    var showDeleteStep1Confirm by remember { mutableStateOf(false) }
    var showDevTestCrashConfirm by remember { mutableStateOf(false) }

    val activeSplitSet = when (splitTunnelingMode) {
        SplitTunnelingMode.INCLUDE -> includedApps
        SplitTunnelingMode.EXCLUDE -> excludedApps
        SplitTunnelingMode.DISABLED -> emptySet()
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.canvas)
            .windowInsetsPadding(WindowInsets.safeDrawing),
        contentAlignment = Alignment.TopCenter,
    ) {
        AnimatedContent(
            targetState = currentPage,
            transitionSpec = {
                val isPop = targetState == SettingsPage.HUB
                val spec = tween<androidx.compose.ui.unit.IntOffset>(
                    durationMillis = SETTINGS_SUBPAGE_TRANSITION_MS,
                    easing = FastOutSlowInEasing,
                )
                val fadeSpec = tween<Float>(
                    durationMillis = SETTINGS_SUBPAGE_TRANSITION_MS,
                    easing = FastOutSlowInEasing,
                )
                val enter = if (isPop) {
                    slideInHorizontally(animationSpec = spec) { fullWidth ->
                        -(fullWidth * SETTINGS_UNDERLYING_PARALLAX).roundToInt()
                    } + fadeIn(animationSpec = fadeSpec, initialAlpha = SETTINGS_UNDERLYING_DIM)
                } else {
                    slideInHorizontally(animationSpec = spec) { fullWidth -> fullWidth }
                }
                val exit = if (isPop) {
                    slideOutHorizontally(animationSpec = spec) { fullWidth -> fullWidth }
                } else {
                    slideOutHorizontally(animationSpec = spec) { fullWidth ->
                        -(fullWidth * SETTINGS_UNDERLYING_PARALLAX).roundToInt()
                    } + fadeOut(animationSpec = fadeSpec, targetAlpha = SETTINGS_UNDERLYING_DIM)
                }
                (enter togetherWith exit).apply {
                    targetContentZIndex = if (targetState == SettingsPage.HUB) 0f else 1f
                }
            },
            label = "settings-page-navigation",
            modifier = Modifier
                .fillMaxSize()
                .widthIn(max = dimens.maxContentWidth),
        ) { page ->
            when (page) {
                SettingsPage.HUB -> {
                    SettingsHubContent(
                        isPaid = isPaid,
                        showBatteryWarning = !isBatteryExcluded,
                        onFixBatteryOptimization = {
                            BatteryOptimizationHelper.openBatteryOptimizationSettings(context, isBatteryExcluded)
                        },
                        onOpenPro = onOpenPro,
                        onOpenPage = { currentPage = it },
                        onRequestReset = { showResetConfirm = true },
                        onBack = onBack,
                    )
                }

                SettingsPage.CONNECTION -> {
                    SettingsSubPageScaffold(
                        title = stringResource(R.string.settings_category_connection),
                        onBack = { currentPage = SettingsPage.HUB },
                    ) {
                        SettingsConnectionSection(
                            killSwitch = killSwitch,
                            vpnProtocol = vpnProtocol,
                            localNetwork = localNetwork,
                            dnsServer = dnsServer,
                            splitTunnelingMode = splitTunnelingMode,
                            onKillSwitchChange = onKillSwitchChange,
                            onOpenPicker = { activePicker = it },
                        )

                        AnimatedVisibility(visible = splitTunnelingMode != SplitTunnelingMode.DISABLED) {
                            SplitTunnelAppsCard(
                                mode = splitTunnelingMode,
                                selectedPackages = activeSplitSet,
                                showSystemApps = showSystemApps,
                                installedApps = installedApps,
                                onToggleApp = onToggleSplitTunnelApp,
                                onToggleSystemApps = onToggleShowSystemApps,
                                onClearSelection = onClearSplitTunnelApps,
                            )
                        }
                    }
                }

                SettingsPage.APPEARANCE -> {
                    SettingsSubPageScaffold(
                        title = stringResource(R.string.settings_category_appearance),
                        onBack = { currentPage = SettingsPage.HUB },
                    ) {
                        SettingsAppearanceSection(
                            themeMode = themeMode,
                            homeViewMode = homeViewMode,
                            appLanguage = appLanguage,
                            hapticFeedback = hapticFeedback,
                            onThemeModeChange = onThemeModeChange,
                            onHomeViewModeChange = onHomeViewModeChange,
                            onOpenLanguagePicker = { activePicker = ActiveSettingsPicker.LANGUAGE },
                            onHapticFeedbackChange = onHapticFeedbackChange,
                        )
                    }
                }

                SettingsPage.ACCOUNT -> {
                    SettingsSubPageScaffold(
                        title = stringResource(R.string.settings_category_account),
                        onBack = { currentPage = SettingsPage.HUB },
                    ) {
                        SettingsAccountSection(
                            isGuest = isGuest,
                            showManageSubscription = showManageSubscription,
                            onManageSubscription = onManageSubscription,
                            onOpenUpgradeDialog = onOpenUpgradeDialog,
                            onRequestLogout = { showLogoutConfirm = true },
                            onRequestDeleteAccount = { showDeleteStep1Confirm = true },
                        )
                    }
                }

                SettingsPage.PRIVACY_ABOUT -> {
                    SettingsSubPageScaffold(
                        title = stringResource(R.string.settings_category_privacy_about),
                        onBack = { currentPage = SettingsPage.HUB },
                    ) {
                        SettingsLegalSection(
                            diagnosticsEnabled = diagnosticsEnabled,
                            onDiagnosticsEnabledChange = onDiagnosticsEnabledChange,
                            onRequestDevTestCrash = { showDevTestCrashConfirm = true },
                        )
                    }
                }
            }
        }
    }

    SettingsOptionPickerModal(
        activePicker = activePicker,
        lastRenderedPicker = lastRenderedPicker,
        appLanguage = appLanguage,
        vpnProtocol = vpnProtocol,
        localNetwork = localNetwork,
        dnsServer = dnsServer,
        splitTunnelingMode = splitTunnelingMode,
        onAppLanguageChange = onAppLanguageChange,
        onVpnProtocolChange = onVpnProtocolChange,
        onLocalNetworkChange = onLocalNetworkChange,
        onDnsServerChange = onDnsServerChange,
        onSplitTunnelingModeChange = onSplitTunnelingModeChange,
        onDismiss = { activePicker = ActiveSettingsPicker.NONE },
    )

    SettingsAccountModals(
        isGuest = isGuest,
        hasPassword = hasPassword,
        googleLinked = googleLinked,
        showResetConfirm = showResetConfirm,
        showLogoutConfirm = showLogoutConfirm,
        showDeleteStep1Confirm = showDeleteStep1Confirm,
        deleteDialogVisible = deleteDialogVisible,
        deletePassword = deletePassword,
        deleteLoading = deleteLoading,
        deleteError = deleteError,
        onConfirmReset = {
            showResetConfirm = false
            onResetSettings()
        },
        onDismissReset = { showResetConfirm = false },
        onConfirmLogout = {
            showLogoutConfirm = false
            onLogout()
        },
        onDismissLogout = { showLogoutConfirm = false },
        onConfirmDeleteStep1 = {
            showDeleteStep1Confirm = false
            if (isGuest) {
                onConfirmDeleteAccount()
            } else {
                onOpenDeleteDialog()
            }
        },
        onDismissDeleteStep1 = { showDeleteStep1Confirm = false },
        onDismissDeleteDialog = onDismissDeleteDialog,
        onDeletePasswordChange = onDeletePasswordChange,
        onConfirmDeleteAccount = onConfirmDeleteAccount,
        onConfirmDeleteAccountWithGoogle = onConfirmDeleteAccountWithGoogle,
    )

    ShurikoAnimatedModal(
        visible = showDevTestCrashConfirm,
        onDismissRequest = { showDevTestCrashConfirm = false },
        title = stringResource(R.string.settings_dev_test_crash_modal_title),
        actionsArrangement = Arrangement.spacedBy(dimens.sm, Alignment.End),
        content = {
            Text(
                text = stringResource(R.string.settings_dev_test_crash_modal_body),
                style = MaterialTheme.typography.bodyMedium,
                color = colors.textSecondary,
            )
        },
        actions = {
            ShurikoModalActionButton(
                text = stringResource(R.string.settings_dev_test_crash_cancel),
                onClick = { showDevTestCrashConfirm = false },
                style = ShurikoModalButtonStyle.OUTLINED,
                modifier = Modifier.testTag("dev_test_crash_cancel_button"),
            )
            ShurikoModalActionButton(
                text = stringResource(R.string.settings_dev_test_crash_confirm),
                onClick = {
                    showDevTestCrashConfirm = false
                    onTriggerDevTestCrash()
                },
                style = ShurikoModalButtonStyle.PRIMARY,
                modifier = Modifier.testTag("dev_test_crash_confirm_button"),
            )
        },
    )
}

@Composable
private fun SettingsHubContent(
    isPaid: Boolean,
    showBatteryWarning: Boolean,
    onFixBatteryOptimization: () -> Unit,
    onOpenPro: () -> Unit,
    onOpenPage: (SettingsPage) -> Unit,
    onRequestReset: () -> Unit,
    onBack: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val resetLabel = stringResource(R.string.settings_cd_reset)

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.canvas)
            .verticalScroll(rememberScrollState()),
    ) {
        ScreenTopBar(
            title = stringResource(R.string.settings_title),
            onBack = onBack,
            actions = {
                Box(
                    modifier = Modifier
                        .minimumInteractiveComponentSize()
                        .size(dimens.headerIconSize)
                        .clip(MaterialTheme.shapes.small)
                        .background(colors.glassSurface)
                        .border(
                            width = dimens.hairlineBorder,
                            color = colors.cardHighlight,
                            shape = MaterialTheme.shapes.small,
                        )
                        .clickable(
                            role = Role.Button,
                            onClickLabel = resetLabel,
                            onClick = onRequestReset,
                        )
                        .testTag("settings_reset_button"),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Outlined.CleaningServices,
                        contentDescription = resetLabel,
                        tint = colors.textSecondary,
                        modifier = Modifier.size(dimens.headerIconGlyph),
                    )
                }
            },
        )

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(
                    horizontal = dimens.screenHorizontal,
                    vertical = dimens.md,
                ),
            verticalArrangement = Arrangement.spacedBy(dimens.xl),
        ) {
            AnimatedVisibility(
                visible = showBatteryWarning,
                enter = fadeIn() + expandVertically(),
                exit = fadeOut() + shrinkVertically(),
            ) {
                SettingsBatteryWarningBanner(onFixClick = onFixBatteryOptimization)
            }

            SettingsPlanCard(
                isPaid = isPaid,
                onClick = onOpenPro,
            )

            SettingsSection {
                SettingsCategoryRow(
                    icon = Icons.Outlined.Shield,
                    iconTint = colors.emerald,
                    iconContainerColor = colors.emeraldContainer,
                    title = stringResource(R.string.settings_category_connection),
                    description = stringResource(R.string.settings_category_connection_desc),
                    testTag = "settings_category_connection",
                    onClick = { onOpenPage(SettingsPage.CONNECTION) },
                )

                SettingsDivider()

                SettingsCategoryRow(
                    icon = Icons.Outlined.Palette,
                    iconTint = colors.crimson,
                    iconContainerColor = colors.crimsonContainer,
                    title = stringResource(R.string.settings_category_appearance),
                    description = stringResource(R.string.settings_category_appearance_desc),
                    testTag = "settings_category_appearance",
                    onClick = { onOpenPage(SettingsPage.APPEARANCE) },
                )

                SettingsDivider()

                SettingsCategoryRow(
                    icon = Icons.Outlined.ManageAccounts,
                    iconTint = colors.textSecondary,
                    iconContainerColor = colors.surfaceHigh,
                    title = stringResource(R.string.settings_category_account),
                    description = stringResource(R.string.settings_category_account_desc),
                    testTag = "settings_category_account",
                    onClick = { onOpenPage(SettingsPage.ACCOUNT) },
                )

                SettingsDivider()

                SettingsCategoryRow(
                    icon = Icons.Outlined.PrivacyTip,
                    iconTint = colors.textSecondary,
                    iconContainerColor = colors.surfaceHigh,
                    title = stringResource(R.string.settings_category_privacy_about),
                    description = stringResource(R.string.settings_category_privacy_about_desc),
                    testTag = "settings_category_privacy_about",
                    onClick = { onOpenPage(SettingsPage.PRIVACY_ABOUT) },
                )
            }
        }
    }
}

@Composable
private fun SettingsSubPageScaffold(
    title: String,
    onBack: () -> Unit,
    content: @Composable () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.canvas)
            .verticalScroll(rememberScrollState()),
    ) {
        ScreenTopBar(
            title = title,
            onBack = onBack,
        )

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(
                    horizontal = dimens.screenHorizontal,
                    vertical = dimens.md,
                ),
            verticalArrangement = Arrangement.spacedBy(dimens.sectionGap),
        ) {
            content()
            Spacer(Modifier.height(dimens.sectionGap))
        }
    }
}
