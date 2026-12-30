package dev.shuriko.vpn.desktop.feature.settings.logic

import dev.shuriko.vpn.desktop.app.model.DesktopAppUiState
import dev.shuriko.vpn.desktop.app.model.DesktopConnectionPhase
import dev.shuriko.vpn.desktop.app.model.DesktopDnsServerOption
import dev.shuriko.vpn.desktop.app.model.DesktopLocalNetworkOption
import dev.shuriko.vpn.desktop.app.model.DesktopThemeMode
import dev.shuriko.vpn.desktop.app.model.DesktopVpnProtocolOption
import dev.shuriko.vpn.desktop.core.i18n.DesktopAppLanguage
import dev.shuriko.vpn.desktop.testutil.DesktopTestFixtures
import dev.shuriko.vpn.desktop.testutil.RecordingKillSwitchDriver
import kotlinx.coroutines.flow.MutableStateFlow
import java.util.concurrent.atomic.AtomicInteger
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class DesktopSettingsCoordinatorTest {

    @Test
    fun updatesSettingsAndTriggersTunnelReconfigureOnlyWhenActive() {
        val settings = DesktopTestFixtures.createSettingsStore()
        val client = DesktopTestFixtures.createTestVpnClient(settingsStore = settings)
        val uiState = MutableStateFlow(DesktopAppUiState(connectionPhase = DesktopConnectionPhase.IDLE))
        val reconfigures = AtomicInteger(0)
        val coordinator = DesktopSettingsCoordinator(
            client = client,
            uiState = uiState,
            onReconfigureActiveTunnel = { reconfigures.incrementAndGet() },
        )

        coordinator.setThemeMode(DesktopThemeMode.DARK)
        coordinator.setAppLanguage(DesktopAppLanguage.JAPANESE)
        coordinator.setKillSwitch(false)
        coordinator.setVpnProtocol(DesktopVpnProtocolOption.HYSTERIA2)
        coordinator.setDiagnosticsEnabled(true)

        assertEquals(DesktopThemeMode.DARK, uiState.value.themeMode)
        assertEquals(DesktopAppLanguage.JAPANESE, uiState.value.appLanguage)
        assertFalse(uiState.value.killSwitch)
        assertEquals(DesktopVpnProtocolOption.HYSTERIA2, uiState.value.vpnProtocol)
        assertTrue(uiState.value.diagnosticsEnabled)

        // While IDLE, DNS / LAN changes do NOT trigger reconfigure
        coordinator.setLocalNetworkOption(DesktopLocalNetworkOption.BLOCK)
        coordinator.setDnsServerOption(DesktopDnsServerOption.CLOUDFLARE)
        assertEquals(0, reconfigures.get())

        // While ACTIVE, DNS / LAN / reset trigger reconfigure
        uiState.value = uiState.value.copy(connectionPhase = DesktopConnectionPhase.ACTIVE)
        coordinator.setLocalNetworkOption(DesktopLocalNetworkOption.REACHABLE)
        coordinator.setDnsServerOption(DesktopDnsServerOption.QUAD9)
        assertEquals(2, reconfigures.get())

        coordinator.resetSettingsToDefaults()
        assertEquals(3, reconfigures.get())
        assertEquals(DesktopThemeMode.SYSTEM, uiState.value.themeMode)
        assertEquals(DesktopAppLanguage.SYSTEM, uiState.value.appLanguage)
        assertTrue(uiState.value.killSwitch)
        assertEquals(DesktopVpnProtocolOption.AUTOMATIC, uiState.value.vpnProtocol)
        assertEquals(DesktopDnsServerOption.NODE_UNBOUND, uiState.value.dnsServerOption)
        assertFalse(uiState.value.diagnosticsEnabled)
    }

    @Test
    fun disablingBlockedKillSwitchOnlyClearsStateAfterFirewallRemovalSucceeds() {
        val settings = DesktopTestFixtures.createSettingsStore().apply { killSwitch = true }
        val killSwitch = RecordingKillSwitchDriver(initialSystemBlockActive = true)
        val client = DesktopTestFixtures.createTestVpnClient(
            settingsStore = settings,
            killSwitchDriver = killSwitch,
        )
        assertTrue(client.enterKillSwitchLockdown())
        val uiState = MutableStateFlow(
            DesktopAppUiState(
                connectionPhase = DesktopConnectionPhase.ERROR,
                statusMessage = "desktop_home_msg_kill_switch_blocking",
                killSwitch = true,
                killSwitchBlocked = true,
            ),
        )
        val coordinator = DesktopSettingsCoordinator(client, uiState) {}

        killSwitch.disarmSucceeds = false
        coordinator.setKillSwitch(false)
        assertTrue(client.killSwitch)
        assertTrue(uiState.value.killSwitch)
        assertTrue(uiState.value.killSwitchBlocked)
        assertEquals("desktop_settings_msg_kill_switch_disable_failed", uiState.value.settingsBannerMessage)

        killSwitch.disarmSucceeds = true
        coordinator.setKillSwitch(false)
        assertFalse(client.killSwitch)
        assertFalse(uiState.value.killSwitch)
        assertFalse(uiState.value.killSwitchBlocked)
        assertEquals(DesktopConnectionPhase.IDLE, uiState.value.connectionPhase)
        assertEquals("", uiState.value.statusMessage)
    }
}
