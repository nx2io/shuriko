package dev.shuriko.vpn.feature.settings.data

import android.content.Context
import dev.shuriko.vpn.app.model.AppScreen
import dev.shuriko.vpn.app.model.AppUiState
import dev.shuriko.vpn.core.storage.VpnPreferencesStore
import dev.shuriko.vpn.core.ui.theme.AppLanguage
import dev.shuriko.vpn.core.ui.theme.ThemeMode
import dev.shuriko.vpn.feature.home.model.HomeViewMode
import dev.shuriko.vpn.feature.onboarding.model.OnboardingUiState
import dev.shuriko.vpn.feature.onboarding.model.VpnUseCase
import dev.shuriko.vpn.feature.settings.model.DnsServerOption
import dev.shuriko.vpn.feature.settings.model.LocalNetworkOption
import dev.shuriko.vpn.feature.settings.model.SplitTunnelingMode
import dev.shuriko.vpn.feature.settings.model.VpnProtocolOption

/**
 * Mediates typed settings persistence and default resets via [VpnPreferencesStore].
 */
class SettingsRepository(
    private val appContext: Context,
    private val prefs: VpnPreferencesStore,
) {
    fun buildInitialUiState(
        hasSession: Boolean,
        initialPlan: String,
        initialExpiresAtMs: Long?,
        warnSoon: Boolean,
    ): AppUiState {
        val completedOnboarding = hasSession || prefs.onboardingCompleted
        return AppUiState(
            screen = if (completedOnboarding) AppScreen.HOME else AppScreen.ONBOARDING,
            onboardingCompleted = completedOnboarding,
            onboarding = OnboardingUiState(
                selectedUseCases = VpnUseCase.fromKeys(prefs.onboardingUseCases),
            ),
            isGuest = prefs.isGuest,
            hasPassword = prefs.hasPassword,
            googleLinked = prefs.googleLinked,
            themeMode = prefs.themeMode,
            homeViewMode = prefs.homeViewMode,
            homeLayoutChosen = prefs.homeLayoutChosen || completedOnboarding,
            isAppLaunching = true,
            appLanguage = prefs.appLanguage,
            vpnProtocol = prefs.vpnProtocol,
            localNetwork = prefs.localNetwork,
            dnsServer = prefs.dnsServer,
            splitTunnelingMode = prefs.splitTunnelingMode,
            includedApps = prefs.includedApps,
            excludedApps = prefs.excludedApps,
            showSystemApps = prefs.showSystemApps,
            plan = initialPlan,
            tokenExpiresAtMs = initialExpiresAtMs,
            warnSoon = warnSoon,
            autoSelectServer = prefs.autoSelectServer,
            killSwitch = prefs.killSwitch,
            hapticFeedback = prefs.hapticFeedback,
            diagnosticsEnabled = prefs.diagnosticsEnabled,
            vpnDisclosureAccepted = prefs.vpnDisclosureAccepted,
        )
    }

    val savedSelectedServerId: String?
        get() = prefs.selectedServerId

    fun saveAutoSelectServer() = prefs.saveAutoSelectServer()

    fun saveManualServerSelection(serverId: String) = prefs.saveManualServerSelection(serverId)

    fun setKillSwitch(enabled: Boolean) {
        prefs.killSwitch = enabled
    }

    fun setThemeMode(mode: ThemeMode) {
        prefs.themeMode = mode
    }

    fun setHomeViewMode(mode: HomeViewMode) {
        prefs.homeViewMode = mode
    }

    fun setAppLanguage(language: AppLanguage) {
        prefs.appLanguage = language
        AppLanguage.syncSystemAppLocale(appContext, language)
    }

    fun setHapticFeedback(enabled: Boolean) {
        prefs.hapticFeedback = enabled
    }

    fun setDiagnosticsEnabled(enabled: Boolean) {
        prefs.diagnosticsEnabled = enabled
    }

    fun acceptVpnDisclosure() {
        prefs.vpnDisclosureAccepted = true
    }

    fun setVpnProtocol(protocol: VpnProtocolOption) {
        prefs.vpnProtocol = protocol
    }

    fun setLocalNetwork(option: LocalNetworkOption) {
        prefs.localNetwork = option
    }

    fun setDnsServer(option: DnsServerOption) {
        prefs.dnsServer = option
    }

    fun setSplitTunnelingMode(mode: SplitTunnelingMode) {
        prefs.splitTunnelingMode = mode
    }

    fun setIncludedApps(apps: Set<String>) {
        prefs.includedApps = apps
    }

    fun setExcludedApps(apps: Set<String>) {
        prefs.excludedApps = apps
    }

    fun setShowSystemApps(show: Boolean) {
        prefs.showSystemApps = show
    }

    fun resetToDefaults() {
        prefs.resetSettingsToDefault()
        AppLanguage.syncSystemAppLocale(appContext, AppLanguage.SYSTEM)
    }
}
