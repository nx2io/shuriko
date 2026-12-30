package dev.shuriko.vpn.desktop.feature.settings.logic

import dev.shuriko.vpn.desktop.app.model.DesktopAppUiState
import dev.shuriko.vpn.desktop.app.model.DesktopConnectionPhase
import dev.shuriko.vpn.desktop.app.model.DesktopDnsServerOption
import dev.shuriko.vpn.desktop.app.model.DesktopFailureReason
import dev.shuriko.vpn.desktop.app.model.DesktopLocalNetworkOption
import dev.shuriko.vpn.desktop.app.model.DesktopThemeMode
import dev.shuriko.vpn.desktop.app.model.DesktopVpnProtocolOption
import dev.shuriko.vpn.desktop.core.DesktopVpnClient
import dev.shuriko.vpn.desktop.core.i18n.DesktopAppLanguage
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update

/**
 * Coordinates Desktop appearance, tunnel, DNS, LAN bypass, diagnostics, and reset-to-defaults preferences.
 */
class DesktopSettingsCoordinator(
    private val client: DesktopVpnClient,
    private val uiState: MutableStateFlow<DesktopAppUiState>,
    private val onReconfigureActiveTunnel: () -> Unit,
) {
    fun setThemeMode(mode: DesktopThemeMode) {
        client.themeMode = mode
        uiState.update { it.copy(themeMode = mode) }
    }

    fun setAppLanguage(language: DesktopAppLanguage) {
        client.appLanguage = language
        uiState.update { it.copy(appLanguage = language) }
    }

    fun setKillSwitch(enabled: Boolean) {
        if (enabled) {
            client.killSwitch = true
            client.syncKillSwitchSetting(true)
            uiState.update { it.copy(killSwitch = true) }
            return
        }

        val disarmed = client.syncKillSwitchSetting(false)
        if (!disarmed) {
            uiState.update {
                it.copy(
                    killSwitchBlocked = true,
                    settingsBannerMessage = "desktop_settings_msg_kill_switch_disable_failed",
                )
            }
            return
        }

        client.killSwitch = false
        uiState.update {
            val wasBlockedError = it.killSwitchBlocked && it.connectionPhase == DesktopConnectionPhase.ERROR
            it.copy(
                connectionPhase = if (wasBlockedError) DesktopConnectionPhase.IDLE else it.connectionPhase,
                failureReason = if (wasBlockedError) DesktopFailureReason.NONE else it.failureReason,
                statusMessage = if (wasBlockedError) "" else it.statusMessage,
                killSwitch = false,
                killSwitchBlocked = false,
                settingsBannerMessage = null,
            )
        }
    }

    fun setVpnProtocol(option: DesktopVpnProtocolOption) {
        client.vpnProtocol = option
        uiState.update { it.copy(vpnProtocol = option) }
    }

    fun setLocalNetworkOption(option: DesktopLocalNetworkOption) {
        client.localNetworkOption = option
        uiState.update { it.copy(localNetworkOption = option) }
        if (uiState.value.connectionPhase == DesktopConnectionPhase.ACTIVE) {
            onReconfigureActiveTunnel()
        }
    }

    fun setDnsServerOption(option: DesktopDnsServerOption) {
        client.dnsServerOption = option
        uiState.update { it.copy(dnsServerOption = option) }
        if (uiState.value.connectionPhase == DesktopConnectionPhase.ACTIVE) {
            onReconfigureActiveTunnel()
        }
    }

    fun setDiagnosticsEnabled(enabled: Boolean) {
        client.diagnosticsEnabled = enabled
        uiState.update { it.copy(diagnosticsEnabled = enabled) }
    }

    fun resetSettingsToDefaults() {
        client.resetSettingsToDefaults()
        uiState.update {
            it.copy(
                themeMode = client.themeMode,
                appLanguage = client.appLanguage,
                killSwitch = client.killSwitch,
                vpnProtocol = client.vpnProtocol,
                localNetworkOption = client.localNetworkOption,
                dnsServerOption = client.dnsServerOption,
                autoSelectServer = client.autoSelectServer,
                diagnosticsEnabled = client.diagnosticsEnabled,
            )
        }
        if (uiState.value.connectionPhase == DesktopConnectionPhase.ACTIVE) {
            onReconfigureActiveTunnel()
        }
    }
}
