package dev.shuriko.vpn.desktop.app

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Download
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.connect.TargetOs
import dev.shuriko.vpn.desktop.app.model.DesktopAppUiState
import dev.shuriko.vpn.desktop.app.model.DesktopScreen
import dev.shuriko.vpn.desktop.app.model.DesktopServerNode
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.ui.components.DesktopAnimatedModal
import dev.shuriko.vpn.desktop.core.ui.components.DesktopConfirmModal
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopActionButton
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopButtonTier
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens
import dev.shuriko.vpn.desktop.feature.auth.ui.DesktopUpgradeGuestModal
import dev.shuriko.vpn.desktop.feature.home.ui.DesktopHomeLayoutChooserModal
import dev.shuriko.vpn.desktop.feature.home.ui.DesktopQuotaExceededModal
import dev.shuriko.vpn.desktop.feature.home.ui.DesktopVpnDisclosureModal
import dev.shuriko.vpn.desktop.feature.servers.ui.DesktopServerOverlaySheet

/**
 * Hosts all root-level Desktop modal overlays and the compact slide-up Server Overlay Sheet.
 */
@Composable
internal fun DesktopModalsHost(
    isExpanded: Boolean,
    uiState: DesktopAppUiState,
    optimalServer: DesktopServerNode?,
    showUpgradeGuestModal: Boolean,
    showDisconnectConfirm: Boolean,
    controller: DesktopAppController,
) {
    // Slide-up Server Overlay Sheet on compact windows
    if (!isExpanded && uiState.screen == DesktopScreen.HOME) {
        DesktopServerOverlaySheet(
            visible = uiState.showServerSheet,
            uiState = uiState,
            optimalServer = optimalServer,
            onSearchChange = controller::setServerSearchQuery,
            onFilterChange = controller::setServerFilter,
            onRefresh = controller::refreshServers,
            onSelectAuto = controller::selectAutoServer,
            onSelectServer = { node -> controller.selectServer(node) },
            onDismiss = { controller.setServerSheetVisible(false) },
        )
    }

    // First-launch Home Layout Chooser Modal
    DesktopHomeLayoutChooserModal(
        visible = uiState.screen == DesktopScreen.HOME && uiState.showHomeLayoutChooser,
        initialMode = uiState.homeViewMode,
        onConfirmMode = controller::confirmHomeLayoutChoice,
    )

    // Prominent VPN Disclosure Modal prior to first connect
    DesktopVpnDisclosureModal(
        visible = uiState.showVpnDisclosure,
        onAccept = controller::acceptVpnDisclosure,
        onDecline = controller::declineVpnDisclosure,
        onOpenTerms = { controller.openUrl(controller.client.termsOfUseUrl) },
        onOpenPrivacy = { controller.openUrl(controller.client.privacyPolicyUrl) },
    )

    // Monthly Quota Exceeded Modal
    DesktopQuotaExceededModal(
        visible = uiState.showQuotaExceededModal,
        quota = uiState.quota,
        onUpgradeToPro = {
            controller.dismissQuotaModal()
            controller.navigateTo(DesktopScreen.PRO)
        },
        onDismiss = controller::dismissQuotaModal,
    )

    // Upgrade Guest Account Modal
    DesktopUpgradeGuestModal(
        visible = showUpgradeGuestModal,
        loading = uiState.upgradeAccountLoading,
        googleBrowserState = uiState.upgradeGoogleState,
        errorKeyOrMessage = uiState.upgradeAccountError,
        onSubmit = controller::submitUpgradeGuest,
        onContinueWithGoogle = controller::upgradeGuestWithGoogle,
        onCopyGoogleAuthLink = controller::copyGoogleAuthLink,
        onCancelGoogleAuth = controller::cancelGoogleBrowserFlow,
        onDismiss = controller::dismissUpgradeGuestModal,
    )

    // Disconnect Confirmation Modal
    DesktopConfirmModal(
        visible = showDisconnectConfirm,
        title = desktopString("home_disconnect_modal_title"),
        message = desktopString("home_disconnect_modal_message"),
        confirmText = desktopString("common_yes"),
        cancelText = desktopString("common_no"),
        destructive = true,
        onConfirm = controller::confirmDisconnect,
        onDismiss = controller::dismissDisconnectConfirm,
    )

    // WireGuard CLI Auto-Install Modal (shown when Connect is tapped without WireGuard installed)
    DesktopWireGuardInstallModal(
        visible = uiState.showWireGuardInstallModal,
        hostOs = controller.client.hostOs,
        installing = uiState.wireGuardInstalling,
        message = uiState.wireGuardInstallMessage,
        isError = uiState.wireGuardInstallError,
        onInstall = controller::installWireGuardAndReconnect,
        onDismiss = controller::dismissWireGuardInstallModal,
    )
}

@Composable
private fun DesktopWireGuardInstallModal(
    visible: Boolean,
    hostOs: TargetOs,
    installing: Boolean,
    message: String?,
    isError: Boolean,
    onInstall: () -> Unit,
    onDismiss: () -> Unit,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    val methodHint = when (hostOs) {
        TargetOs.WINDOWS -> "Windows (via winget, Chocolatey, or the official WireGuard installer)"
        TargetOs.MACOS -> "macOS (via Homebrew wireguard-tools)"
        else -> "Linux (via your system package manager with administrator authorization)"
    }
    DesktopAnimatedModal(
        visible = visible,
        onDismissRequest = { if (!installing) onDismiss() },
    ) {
        Text(
            text = "Install WireGuard® Engine",
            style = MaterialTheme.typography.headlineMedium,
            color = colors.textPrimary,
        )
        Spacer(Modifier.height(10.dp))
        Text(
            text = "Shuriko VPN needs the native WireGuard CLI to create an encrypted system tunnel. " +
                "Shuriko can install it automatically for $methodHint.",
            style = MaterialTheme.typography.bodyMedium,
            color = colors.textSecondary,
        )
        if (!message.isNullOrBlank()) {
            Spacer(Modifier.height(10.dp))
            Text(
                text = message,
                style = MaterialTheme.typography.bodySmall,
                color = when {
                    installing -> colors.textSecondary
                    isError -> colors.crimson
                    else -> colors.emerald
                },
            )
        }
        Spacer(Modifier.height(20.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            DesktopActionButton(
                text = desktopString("common_cancel"),
                tier = DesktopButtonTier.SECONDARY_OUTLINED,
                enabled = !installing,
                onClick = onDismiss,
                modifier = Modifier.weight(1f),
            )
            DesktopActionButton(
                text = if (installing) "Installing…" else "Install & Connect",
                tier = DesktopButtonTier.PRIMARY,
                leadingIcon = Icons.Filled.Download,
                loading = installing,
                enabled = !installing,
                onClick = onInstall,
                modifier = Modifier.weight(1.25f),
            )
        }
    }
}
