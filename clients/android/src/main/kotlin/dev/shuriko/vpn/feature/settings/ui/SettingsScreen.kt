package dev.shuriko.vpn.feature.settings.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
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
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import dev.shuriko.vpn.R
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
    BackHandler(onBack = onBack)

    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val isPaid = plan == "paid"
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
        Column(
            modifier = Modifier
                .fillMaxSize()
                .widthIn(max = dimens.maxContentWidth)
                .verticalScroll(rememberScrollState()),
        ) {
            val resetLabel = stringResource(R.string.settings_cd_reset)
            ScreenTopBar(
                title = stringResource(R.string.settings_title),
                subtitle = stringResource(R.string.settings_subtitle),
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
                                onClick = { showResetConfirm = true },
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
                verticalArrangement = Arrangement.spacedBy(dimens.sectionGap),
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

                SettingsAccountSection(
                    isPaid = isPaid,
                    isGuest = isGuest,
                    showManageSubscription = showManageSubscription,
                    onOpenPro = onOpenPro,
                    onManageSubscription = onManageSubscription,
                    onOpenUpgradeDialog = onOpenUpgradeDialog,
                    onRequestLogout = { showLogoutConfirm = true },
                    onRequestDeleteAccount = { showDeleteStep1Confirm = true },
                )

                SettingsLegalSection(
                    diagnosticsEnabled = diagnosticsEnabled,
                    onDiagnosticsEnabledChange = onDiagnosticsEnabledChange,
                    onRequestDevTestCrash = { showDevTestCrashConfirm = true },
                )

                Spacer(Modifier.height(dimens.sectionGap))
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
