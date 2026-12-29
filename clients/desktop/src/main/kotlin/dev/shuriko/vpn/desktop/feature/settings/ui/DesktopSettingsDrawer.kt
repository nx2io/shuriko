package dev.shuriko.vpn.desktop.feature.settings.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.RestartAlt
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.desktop.app.model.DesktopAppUiState
import dev.shuriko.vpn.desktop.app.model.DesktopDnsServerOption
import dev.shuriko.vpn.desktop.app.model.DesktopLocalNetworkOption
import dev.shuriko.vpn.desktop.app.model.DesktopThemeMode
import dev.shuriko.vpn.desktop.app.model.DesktopVpnProtocolOption
import dev.shuriko.vpn.desktop.core.i18n.DesktopAppLanguage
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.i18n.desktopStringOrLiteral
import dev.shuriko.vpn.desktop.core.ui.components.DesktopScreenTopBar
import dev.shuriko.vpn.desktop.core.ui.components.DesktopStatusWarningBanner
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens

/**
 * Settings drawer that slides over the map from the leading edge: left, or right in RTL languages.
 */
@Composable
fun DesktopSettingsDrawer(
    visible: Boolean,
    uiState: DesktopAppUiState,
    onBack: () -> Unit,
    onSelectThemeMode: (DesktopThemeMode) -> Unit,
    onSelectAppLanguage: (DesktopAppLanguage) -> Unit,
    onToggleKillSwitch: (Boolean) -> Unit,
    onSelectProtocol: (DesktopVpnProtocolOption) -> Unit,
    onSelectLocalNetwork: (DesktopLocalNetworkOption) -> Unit,
    onSelectDnsServer: (DesktopDnsServerOption) -> Unit,
    onToggleDiagnostics: (Boolean) -> Unit,
    onOpenPro: () -> Unit,
    onPromptUpgradeGuest: () -> Unit,
    onResetDefaults: () -> Unit,
    onLogout: () -> Unit,
    onDeleteAccount: (String) -> Unit,
    onDeleteAccountWithGoogle: () -> Unit,
    onCopyGoogleAuthLink: () -> Boolean,
    onCancelGoogleAuth: () -> Unit,
    onClearDeleteError: () -> Unit,
    onOpenPrivacyPolicy: () -> Unit,
    onOpenTermsOfUse: () -> Unit,
    onOpenDataSafety: () -> Unit,
    onOpenDeletionPortal: () -> Unit,
    onOpenGitHub: () -> Unit,
    onOpenX: () -> Unit,
    onOpenSupportEmail: () -> Unit,
    onOpenPrivacyEmail: () -> Unit,
    onOpenBugsEmail: () -> Unit,
    onOpenFeedbackEmail: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val offscreen = if (LocalLayoutDirection.current == LayoutDirection.Rtl) 1 else -1
    AnimatedVisibility(visible = visible, modifier = modifier, enter = fadeIn(), exit = fadeOut()) {
        val colors = ShurikoDesktopThemeTokens.colors
        val isPaid = uiState.plan == "paid"
        var expanded by remember { mutableStateOf(ExpandedSettingSection.NONE) }
        var showResetModal by remember { mutableStateOf(false) }
        var showLogoutModal by remember { mutableStateOf(false) }
        var showDeleteStep1Modal by remember { mutableStateOf(false) }
        var showDeleteStep2Modal by remember { mutableStateOf(false) }
        var deletePassword by remember { mutableStateOf("") }

        fun toggle(section: ExpandedSettingSection) {
            expanded = if (expanded == section) ExpandedSettingSection.NONE else section
        }

        Box(modifier = Modifier.fillMaxSize()) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(colors.modalScrim)
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                        onClick = onBack,
                    )
                    .testTag("settings_scrim"),
            )
            Column(
                modifier = Modifier
                    .align(Alignment.CenterStart)
                    .animateEnterExit(
                        enter = slideInHorizontally { it * offscreen },
                        exit = slideOutHorizontally { it * offscreen },
                    )
                    .widthIn(max = 440.dp)
                    .fillMaxHeight()
                    .background(colors.canvas)
                    .border(1.dp, colors.borderSubtle)
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                        onClick = {},
                    )
                    .testTag("settings_drawer"),
            ) {
                DesktopScreenTopBar(
                    title = desktopString("settings_title"),
                    subtitle = desktopString("settings_subtitle"),
                    onBack = onBack,
                    trailingIcon = Icons.Filled.RestartAlt,
                    trailingContentDescription = desktopString("settings_cd_reset"),
                    trailingTestTag = "settings_reset_button",
                    onTrailingClick = { showResetModal = true },
                )

                Column(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .verticalScroll(rememberScrollState())
                        .padding(horizontal = 20.dp, vertical = 6.dp),
                    verticalArrangement = Arrangement.spacedBy(16.dp),
                ) {
                    if (!uiState.settingsBannerMessage.isNullOrBlank()) {
                        DesktopStatusWarningBanner(message = desktopStringOrLiteral(uiState.settingsBannerMessage))
                    }

                    DesktopSettingsAppearanceSection(
                        uiState = uiState,
                        expanded = expanded,
                        onToggleSection = ::toggle,
                        onCollapse = { expanded = ExpandedSettingSection.NONE },
                        onSelectThemeMode = onSelectThemeMode,
                        onSelectAppLanguage = onSelectAppLanguage,
                    )

                    DesktopSettingsConnectionSection(
                        uiState = uiState,
                        expanded = expanded,
                        onToggleSection = ::toggle,
                        onCollapse = { expanded = ExpandedSettingSection.NONE },
                        onToggleKillSwitch = onToggleKillSwitch,
                        onSelectProtocol = onSelectProtocol,
                        onSelectLocalNetwork = onSelectLocalNetwork,
                        onSelectDnsServer = onSelectDnsServer,
                    )

                    DesktopSettingsAccountSection(
                        uiState = uiState,
                        isPaid = isPaid,
                        onOpenPro = onOpenPro,
                        onPromptUpgradeGuest = onPromptUpgradeGuest,
                        onRequestLogout = { showLogoutModal = true },
                        onRequestDeleteAccount = {
                            onClearDeleteError()
                            showDeleteStep1Modal = true
                        },
                    )

                    DesktopSettingsPrivacyLegalSection(
                        diagnosticsEnabled = uiState.diagnosticsEnabled,
                        onToggleDiagnostics = onToggleDiagnostics,
                        onOpenPrivacyPolicy = onOpenPrivacyPolicy,
                        onOpenTermsOfUse = onOpenTermsOfUse,
                        onOpenDataSafety = onOpenDataSafety,
                        onOpenDeletionPortal = onOpenDeletionPortal,
                        onOpenGitHub = onOpenGitHub,
                        onOpenX = onOpenX,
                        onOpenSupportEmail = onOpenSupportEmail,
                        onOpenPrivacyEmail = onOpenPrivacyEmail,
                        onOpenBugsEmail = onOpenBugsEmail,
                        onOpenFeedbackEmail = onOpenFeedbackEmail,
                    )

                    Spacer(Modifier.height(24.dp))
                }
            }

            DesktopSettingsDialogs(
                uiState = uiState,
                showResetModal = showResetModal,
                showLogoutModal = showLogoutModal,
                showDeleteStep1Modal = showDeleteStep1Modal,
                showDeleteStep2Modal = showDeleteStep2Modal,
                deletePassword = deletePassword,
                onDeletePasswordChange = { deletePassword = it },
                onDismissReset = { showResetModal = false },
                onConfirmReset = {
                    showResetModal = false
                    onResetDefaults()
                },
                onDismissLogout = { showLogoutModal = false },
                onConfirmLogout = {
                    showLogoutModal = false
                    onLogout()
                },
                onDismissDeleteStep1 = { showDeleteStep1Modal = false },
                onConfirmDeleteStep1 = {
                    showDeleteStep1Modal = false
                    if (uiState.isGuest) {
                        onDeleteAccount("")
                    } else {
                        deletePassword = ""
                        showDeleteStep2Modal = true
                    }
                },
                onDismissDeleteStep2 = {
                    onCancelGoogleAuth()
                    showDeleteStep2Modal = false
                },
                onConfirmDeleteAccount = onDeleteAccount,
                onConfirmDeleteAccountWithGoogle = onDeleteAccountWithGoogle,
                onCopyGoogleAuthLink = onCopyGoogleAuthLink,
                onCancelGoogleAuth = onCancelGoogleAuth,
            )
        }
    }
}
