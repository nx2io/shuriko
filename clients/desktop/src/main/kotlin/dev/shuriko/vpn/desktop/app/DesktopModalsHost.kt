package dev.shuriko.vpn.desktop.app

import androidx.compose.runtime.Composable
import dev.shuriko.vpn.desktop.app.model.DesktopAppUiState
import dev.shuriko.vpn.desktop.app.model.DesktopScreen
import dev.shuriko.vpn.desktop.app.model.DesktopServerNode
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.ui.components.DesktopConfirmModal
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
}
