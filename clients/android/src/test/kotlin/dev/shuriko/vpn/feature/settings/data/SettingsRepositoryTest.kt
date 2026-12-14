package dev.shuriko.vpn.feature.settings.data

import dev.shuriko.vpn.app.model.AppScreen
import dev.shuriko.vpn.core.ui.theme.AppLanguage
import dev.shuriko.vpn.core.ui.theme.ThemeMode
import dev.shuriko.vpn.feature.home.model.HomeViewMode
import dev.shuriko.vpn.feature.onboarding.model.VpnUseCase
import dev.shuriko.vpn.feature.settings.model.DnsServerOption
import dev.shuriko.vpn.feature.settings.model.LocalNetworkOption
import dev.shuriko.vpn.feature.settings.model.SplitTunnelingMode
import dev.shuriko.vpn.feature.settings.model.VpnProtocolOption
import dev.shuriko.vpn.testutil.AndroidTestFixtures.createFakeContext
import dev.shuriko.vpn.testutil.AndroidTestFixtures.createPreferencesStore
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class SettingsRepositoryTest {

    @Test
    fun buildInitialUiStateReflectsSessionAndPersistedPreferences() {
        val ctx = createFakeContext()
        val prefs = createPreferencesStore(ctx)
        prefs.onboardingUseCases = setOf("streaming", "gaming")
        prefs.themeMode = ThemeMode.DARK
        prefs.homeViewMode = HomeViewMode.SIMPLE
        prefs.appLanguage = AppLanguage.FR
        prefs.vpnProtocol = VpnProtocolOption.HYSTERIA2
        prefs.localNetwork = LocalNetworkOption.BLOCK
        prefs.dnsServer = DnsServerOption.QUAD9
        prefs.splitTunnelingMode = SplitTunnelingMode.EXCLUDE
        prefs.excludedApps = setOf("com.example.app")
        prefs.killSwitch = false
        prefs.diagnosticsEnabled = true

        val repo = SettingsRepository(ctx, prefs)
        val onboardingState = repo.buildInitialUiState(
            hasSession = false,
            initialPlan = "free",
            initialExpiresAtMs = null,
            warnSoon = false,
        )
        assertEquals(AppScreen.ONBOARDING, onboardingState.screen)
        assertEquals(setOf(VpnUseCase.STREAMING, VpnUseCase.GAMING), onboardingState.onboarding.selectedUseCases)
        assertEquals(ThemeMode.DARK, onboardingState.themeMode)
        assertEquals(HomeViewMode.SIMPLE, onboardingState.homeViewMode)
        assertEquals(AppLanguage.FR, onboardingState.appLanguage)
        assertEquals(VpnProtocolOption.HYSTERIA2, onboardingState.vpnProtocol)
        assertEquals(LocalNetworkOption.BLOCK, onboardingState.localNetwork)
        assertEquals(DnsServerOption.QUAD9, onboardingState.dnsServer)
        assertEquals(SplitTunnelingMode.EXCLUDE, onboardingState.splitTunnelingMode)
        assertEquals(setOf("com.example.app"), onboardingState.excludedApps)
        assertFalse(onboardingState.killSwitch)
        assertTrue(onboardingState.diagnosticsEnabled)

        // Active session routes directly to HOME even if onboardingCompleted wasn't persisted yet
        val homeState = repo.buildInitialUiState(
            hasSession = true,
            initialPlan = "paid",
            initialExpiresAtMs = 9_999L,
            warnSoon = true,
        )
        assertEquals(AppScreen.HOME, homeState.screen)
        assertTrue(homeState.onboardingCompleted)
        assertTrue(homeState.warnSoon)
        assertEquals("paid", homeState.plan)
    }

    @Test
    fun delegatesMutationsAndResetsAllSettingsToDefaults() {
        val ctx = createFakeContext()
        val prefs = createPreferencesStore(ctx)
        val repo = SettingsRepository(ctx, prefs)

        repo.saveManualServerSelection("us-dal-01")
        assertEquals("us-dal-01", repo.savedSelectedServerId)
        repo.setKillSwitch(false)
        repo.setThemeMode(ThemeMode.LIGHT)
        repo.setHomeViewMode(HomeViewMode.SIMPLE)
        repo.setAppLanguage(AppLanguage.AR)
        repo.setHapticFeedback(false)
        repo.setDiagnosticsEnabled(true)
        repo.acceptVpnDisclosure()
        repo.setVpnProtocol(VpnProtocolOption.VLESS)
        repo.setLocalNetwork(LocalNetworkOption.BLOCK)
        repo.setDnsServer(DnsServerOption.CLOUDFLARE)
        repo.setSplitTunnelingMode(SplitTunnelingMode.INCLUDE)
        repo.setIncludedApps(setOf("org.mozilla.firefox"))
        repo.setShowSystemApps(true)

        repo.resetToDefaults()

        assertNull(repo.savedSelectedServerId)
        assertTrue(prefs.killSwitch)
        assertEquals(ThemeMode.SYSTEM, prefs.themeMode)
        assertEquals(HomeViewMode.MAP, prefs.homeViewMode)
        assertEquals(AppLanguage.SYSTEM, prefs.appLanguage)
        assertTrue(prefs.hapticFeedback)
        assertFalse(prefs.diagnosticsEnabled)
        assertEquals(VpnProtocolOption.AUTOMATIC, prefs.vpnProtocol)
        assertEquals(LocalNetworkOption.REACHABLE, prefs.localNetwork)
        assertEquals(DnsServerOption.NODE_UNBOUND, prefs.dnsServer)
        assertEquals(SplitTunnelingMode.DISABLED, prefs.splitTunnelingMode)
        assertTrue(prefs.includedApps.isEmpty())
        assertFalse(prefs.showSystemApps)
    }
}
