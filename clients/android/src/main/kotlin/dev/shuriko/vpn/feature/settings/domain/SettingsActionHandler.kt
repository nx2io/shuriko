package dev.shuriko.vpn.feature.settings.domain

import dev.shuriko.vpn.app.model.AppUiState
import dev.shuriko.vpn.core.tunnel.VpnConnectionController
import dev.shuriko.vpn.core.ui.theme.AppLanguage
import dev.shuriko.vpn.core.ui.theme.ThemeMode
import dev.shuriko.vpn.feature.home.domain.TunnelSessionUseCase
import dev.shuriko.vpn.feature.home.model.HomeViewMode
import dev.shuriko.vpn.feature.servers.data.ServersRepository
import dev.shuriko.vpn.feature.servers.model.ServerNode
import dev.shuriko.vpn.feature.servers.model.ServersListState
import dev.shuriko.vpn.feature.settings.data.SettingsRepository
import dev.shuriko.vpn.feature.settings.model.DnsServerOption
import dev.shuriko.vpn.feature.settings.model.LocalNetworkOption
import dev.shuriko.vpn.feature.settings.model.SplitTunnelingMode
import dev.shuriko.vpn.feature.settings.model.VpnProtocolOption
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update

/**
 * Coordinates user preference mutations, live tunnel hot-reconfiguration, and settings reset.
 */
class SettingsActionHandler(
    private val uiState: MutableStateFlow<AppUiState>,
    private val settingsRepository: SettingsRepository,
    private val serversRepository: ServersRepository,
    private val tunnelSessionUseCase: TunnelSessionUseCase,
    private val onServerLabelChanged: (ServerNode) -> Unit,
    private val onDiagnosticsApplied: (Boolean) -> Unit = {},
) {
    fun onKillSwitchChange(enabled: Boolean, applyToTunnel: (Boolean) -> Unit) {
        applyToTunnel(enabled)
        settingsRepository.setKillSwitch(enabled)
        uiState.update { it.copy(killSwitch = enabled) }
    }

    fun onThemeModeChange(mode: ThemeMode) {
        settingsRepository.setThemeMode(mode)
        uiState.update { it.copy(themeMode = mode) }
    }

    fun onHomeViewModeChange(mode: HomeViewMode) {
        settingsRepository.setHomeViewMode(mode)
        uiState.update { it.copy(homeViewMode = mode, homeLayoutChosen = true) }
    }

    fun onAppLanguageChange(language: AppLanguage) {
        settingsRepository.setAppLanguage(language)
        uiState.update { it.copy(appLanguage = language) }
        uiState.value.selectedServer?.let(onServerLabelChanged)
    }

    fun onHapticFeedbackChange(enabled: Boolean) {
        settingsRepository.setHapticFeedback(enabled)
        uiState.update { it.copy(hapticFeedback = enabled) }
    }

    fun onDiagnosticsEnabledChange(enabled: Boolean) {
        settingsRepository.setDiagnosticsEnabled(enabled)
        onDiagnosticsApplied(enabled)
        uiState.update { it.copy(diagnosticsEnabled = enabled) }
    }

    fun acceptVpnDisclosure() {
        settingsRepository.acceptVpnDisclosure()
        uiState.update { it.copy(vpnDisclosureAccepted = true) }
    }

    fun onVpnProtocolChange(protocol: VpnProtocolOption) {
        if (!protocol.enabled) return
        settingsRepository.setVpnProtocol(protocol)
        uiState.update { it.copy(vpnProtocol = protocol) }
    }

    fun onLocalNetworkChange(option: LocalNetworkOption, connection: VpnConnectionController?) {
        settingsRepository.setLocalNetwork(option)
        uiState.update { it.copy(localNetwork = option) }
        tunnelSessionUseCase.reconfigureTunnelIfActive(connection, uiState.value)
    }

    fun onDnsServerChange(option: DnsServerOption, connection: VpnConnectionController?) {
        settingsRepository.setDnsServer(option)
        uiState.update { it.copy(dnsServer = option) }
        tunnelSessionUseCase.reconfigureTunnelIfActive(connection, uiState.value)
    }

    fun onSplitTunnelingModeChange(mode: SplitTunnelingMode, connection: VpnConnectionController?) {
        settingsRepository.setSplitTunnelingMode(mode)
        uiState.update { it.copy(splitTunnelingMode = mode) }
        tunnelSessionUseCase.reconfigureTunnelIfActive(connection, uiState.value)
    }

    fun onToggleSplitTunnelApp(packageName: String, connection: VpnConnectionController?) {
        val current = uiState.value
        when (current.splitTunnelingMode) {
            SplitTunnelingMode.INCLUDE -> {
                val next = if (packageName in current.includedApps) {
                    current.includedApps - packageName
                } else {
                    current.includedApps + packageName
                }
                settingsRepository.setIncludedApps(next)
                uiState.update { it.copy(includedApps = next) }
                tunnelSessionUseCase.reconfigureTunnelIfActive(connection, uiState.value)
            }

            SplitTunnelingMode.EXCLUDE -> {
                val next = if (packageName in current.excludedApps) {
                    current.excludedApps - packageName
                } else {
                    current.excludedApps + packageName
                }
                settingsRepository.setExcludedApps(next)
                uiState.update { it.copy(excludedApps = next) }
                tunnelSessionUseCase.reconfigureTunnelIfActive(connection, uiState.value)
            }

            SplitTunnelingMode.DISABLED -> Unit
        }
    }

    fun onToggleShowSystemApps() {
        val next = !uiState.value.showSystemApps
        settingsRepository.setShowSystemApps(next)
        uiState.update { it.copy(showSystemApps = next) }
    }

    fun onClearSplitTunnelApps(connection: VpnConnectionController?) {
        when (uiState.value.splitTunnelingMode) {
            SplitTunnelingMode.INCLUDE -> {
                settingsRepository.setIncludedApps(emptySet())
                uiState.update { it.copy(includedApps = emptySet()) }
                tunnelSessionUseCase.reconfigureTunnelIfActive(connection, uiState.value)
            }

            SplitTunnelingMode.EXCLUDE -> {
                settingsRepository.setExcludedApps(emptySet())
                uiState.update { it.copy(excludedApps = emptySet()) }
                tunnelSessionUseCase.reconfigureTunnelIfActive(connection, uiState.value)
            }

            SplitTunnelingMode.DISABLED -> Unit
        }
    }

    fun onResetSettingsToDefault(
        connection: VpnConnectionController?,
        applyToTunnel: (Boolean) -> Unit,
    ) {
        applyToTunnel(true)
        settingsRepository.resetToDefaults()
        uiState.update { state ->
            val currentServers = (state.serversState as? ServersListState.Success)?.servers.orEmpty()
            val optimal = serversRepository.resolveOptimalServer(currentServers, state.plan)
                ?: state.selectedServer
            state.copy(
                themeMode = ThemeMode.SYSTEM,
                homeViewMode = HomeViewMode.MAP,
                appLanguage = AppLanguage.SYSTEM,
                vpnProtocol = VpnProtocolOption.AUTOMATIC,
                localNetwork = LocalNetworkOption.REACHABLE,
                dnsServer = DnsServerOption.NODE_UNBOUND,
                splitTunnelingMode = SplitTunnelingMode.DISABLED,
                includedApps = emptySet(),
                excludedApps = emptySet(),
                showSystemApps = false,
                autoSelectServer = true,
                selectedServer = optimal,
                killSwitch = true,
                hapticFeedback = true,
                diagnosticsEnabled = false,
            )
        }
        onDiagnosticsApplied(false)
        uiState.value.selectedServer?.let(onServerLabelChanged)
        tunnelSessionUseCase.reconfigureTunnelIfActive(connection, uiState.value)
    }
}
