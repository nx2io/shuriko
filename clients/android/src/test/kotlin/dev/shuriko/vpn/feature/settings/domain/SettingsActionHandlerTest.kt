package dev.shuriko.vpn.feature.settings.domain

import dev.shuriko.vpn.app.model.AppUiState
import dev.shuriko.vpn.core.ui.theme.AppLanguage
import dev.shuriko.vpn.core.ui.theme.ThemeMode
import dev.shuriko.vpn.feature.home.domain.TunnelSessionUseCase
import dev.shuriko.vpn.feature.home.model.HomeViewMode
import dev.shuriko.vpn.feature.servers.data.ServersRepository
import dev.shuriko.vpn.feature.servers.model.ServersListState
import dev.shuriko.vpn.feature.settings.data.SettingsRepository
import dev.shuriko.vpn.feature.settings.model.DnsServerOption
import dev.shuriko.vpn.feature.settings.model.LocalNetworkOption
import dev.shuriko.vpn.feature.settings.model.SplitTunnelingMode
import dev.shuriko.vpn.feature.settings.model.VpnProtocolOption
import dev.shuriko.vpn.testutil.AndroidTestFixtures.createFakeContext
import dev.shuriko.vpn.testutil.AndroidTestFixtures.createPreferencesStore
import dev.shuriko.vpn.testutil.AndroidTestFixtures.sampleAndroidServerNode
import dev.shuriko.vpn.testutil.FakeControlApiServer
import kotlinx.coroutines.flow.MutableStateFlow
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class SettingsActionHandlerTest {

    @Test
    fun updatesAllPreferencesSplitTunnelingListsAndResetsToDefaults() {
        FakeControlApiServer { 200 to "{}" }.use { server ->
            val ctx = createFakeContext()
            val prefs = createPreferencesStore(ctx)
            val api = server.createControlApi()
            val nodeLow = sampleAndroidServerNode(id = "low-1", load = 10, pingMs = 10, freeTier = true)
            val nodeHigh = sampleAndroidServerNode(id = "high-2", load = 80, pingMs = 90, freeTier = true)
            val state = MutableStateFlow(
                AppUiState(
                    serversState = ServersListState.Success(listOf(nodeHigh, nodeLow)),
                    selectedServer = nodeHigh,
                ),
            )
            val labelChanges = mutableListOf<String>()
            val diagnosticsChanges = mutableListOf<Boolean>()
            val killSwitchApplied = mutableListOf<Boolean>()

            val handler = SettingsActionHandler(
                uiState = state,
                settingsRepository = SettingsRepository(ctx, prefs),
                serversRepository = ServersRepository(api),
                tunnelSessionUseCase = TunnelSessionUseCase(api, "dev.shuriko.vpn.dev"),
                onServerLabelChanged = { labelChanges += it.id },
                onDiagnosticsApplied = { diagnosticsChanges += it },
            )

            handler.onKillSwitchChange(false) { killSwitchApplied += it }
            handler.onThemeModeChange(ThemeMode.DARK)
            handler.onHomeViewModeChange(HomeViewMode.SIMPLE)
            handler.onAppLanguageChange(AppLanguage.JA)
            handler.onHapticFeedbackChange(false)
            handler.onDiagnosticsEnabledChange(true)
            handler.acceptVpnDisclosure()
            handler.onVpnProtocolChange(VpnProtocolOption.VLESS)
            handler.onLocalNetworkChange(LocalNetworkOption.BLOCK, null)
            handler.onDnsServerChange(DnsServerOption.CLOUDFLARE_SHIELD, null)
            handler.onToggleShowSystemApps()

            assertFalse(state.value.killSwitch)
            assertEquals(ThemeMode.DARK, state.value.themeMode)
            assertEquals(HomeViewMode.SIMPLE, state.value.homeViewMode)
            assertEquals(AppLanguage.JA, state.value.appLanguage)
            assertFalse(state.value.hapticFeedback)
            assertTrue(state.value.diagnosticsEnabled)
            assertTrue(state.value.vpnDisclosureAccepted)
            assertEquals(VpnProtocolOption.VLESS, state.value.vpnProtocol)
            assertEquals(LocalNetworkOption.BLOCK, state.value.localNetwork)
            assertEquals(DnsServerOption.CLOUDFLARE_SHIELD, state.value.dnsServer)
            assertTrue(state.value.showSystemApps)
            assertEquals(listOf("high-2"), labelChanges)
            assertEquals(listOf(true), diagnosticsChanges)
            assertEquals(listOf(false), killSwitchApplied)

            // Split tunneling DISABLED ignores toggles
            handler.onToggleSplitTunnelApp("org.mozilla.firefox", null)
            assertTrue(state.value.includedApps.isEmpty())

            // INCLUDE mode toggles and clears
            handler.onSplitTunnelingModeChange(SplitTunnelingMode.INCLUDE, null)
            handler.onToggleSplitTunnelApp("org.mozilla.firefox", null)
            assertEquals(setOf("org.mozilla.firefox"), state.value.includedApps)
            handler.onToggleSplitTunnelApp("org.mozilla.firefox", null)
            assertTrue(state.value.includedApps.isEmpty())
            handler.onToggleSplitTunnelApp("com.brave.browser", null)
            handler.onClearSplitTunnelApps(null)
            assertTrue(state.value.includedApps.isEmpty())

            // EXCLUDE mode toggles and clears
            handler.onSplitTunnelingModeChange(SplitTunnelingMode.EXCLUDE, null)
            handler.onToggleSplitTunnelApp("com.spotify.music", null)
            assertEquals(setOf("com.spotify.music"), state.value.excludedApps)
            handler.onClearSplitTunnelApps(null)
            assertTrue(state.value.excludedApps.isEmpty())

            // Reset restores defaults and selects optimal server
            handler.onResetSettingsToDefault(null) { killSwitchApplied += it }
            assertTrue(state.value.killSwitch)
            assertEquals(ThemeMode.SYSTEM, state.value.themeMode)
            assertEquals(HomeViewMode.MAP, state.value.homeViewMode)
            assertEquals(AppLanguage.SYSTEM, state.value.appLanguage)
            assertEquals(VpnProtocolOption.AUTOMATIC, state.value.vpnProtocol)
            assertEquals(LocalNetworkOption.REACHABLE, state.value.localNetwork)
            assertEquals(DnsServerOption.NODE_UNBOUND, state.value.dnsServer)
            assertEquals(SplitTunnelingMode.DISABLED, state.value.splitTunnelingMode)
            assertFalse(state.value.diagnosticsEnabled)
            assertEquals("low-1", state.value.selectedServer?.id)
            assertEquals(listOf(true, false), diagnosticsChanges)
            assertEquals(listOf(false, true), killSwitchApplied)
        }
    }
}
