package dev.shuriko.vpn.desktop.core

import dev.shuriko.vpn.connect.OsDesktopKillSwitchDriver
import dev.shuriko.vpn.connect.TargetOs
import dev.shuriko.vpn.desktop.core.platform.GoEngineTunnelDriver
import dev.shuriko.vpn.desktop.core.platform.WgCliDesktopTunnelDriver
import dev.shuriko.vpn.desktop.core.tunnel.NoOpDesktopKillSwitchDriver
import dev.shuriko.vpn.desktop.testutil.DesktopTestFixtures
import dev.shuriko.vpn.desktop.testutil.FakeDesktopSystemBridge
import dev.shuriko.vpn.desktop.testutil.FakeGoEngineFfi
import dev.shuriko.vpn.desktop.testutil.RecordingDesktopTunnelDriver
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class DesktopVpnClientTest {

    @Test
    fun buildsLegalUrlsWithoutDoubleSlashesAndDelegatesSettingsAndBridge() {
        val bridge = FakeDesktopSystemBridge(hostOs = TargetOs.MACOS)
        val driver = RecordingDesktopTunnelDriver(hostOs = TargetOs.MACOS)
        val settings = DesktopTestFixtures.createSettingsStore(
            seedValidCachedToken = true,
            tokenExpiresAtMs = System.currentTimeMillis() + 5 * 60_000L,
        )
        val client = DesktopTestFixtures.createTestVpnClient(
            webBaseUrl = "https://shuriko.cc///",
            settingsStore = settings,
            tunnelDriver = driver,
            systemBridge = bridge,
        )

        assertEquals("https://shuriko.cc/privacy", client.privacyPolicyUrl)
        assertEquals("https://shuriko.cc/terms", client.termsOfUseUrl)
        assertEquals("https://shuriko.cc/data-safety", client.dataSafetyUrl)
        assertEquals("https://shuriko.cc/delete-account", client.deletionPortalUrl)
        assertEquals(TargetOs.MACOS, client.hostOs)
        assertEquals(64, client.deviceId.length)
        assertTrue(client.isWarnSoon())

        assertTrue(client.openUrlInBrowser("https://shuriko.cc/privacy"))
        assertTrue(client.copyToClipboard("copied"))
        assertEquals(listOf("https://shuriko.cc/privacy"), bridge.openedUrls)
        assertEquals(listOf("copied"), bridge.copiedTexts)

        client.killSwitch = false
        client.resetSettingsToDefaults()
        assertTrue(client.killSwitch)
    }

    @Test
    fun selectsKillSwitchDriverMatchingTunnelDriverImplementation() {
        val fakeClient = DesktopVpnClient(
            apiBase = "http://127.0.0.1:1",
            settingsStore = DesktopTestFixtures.createSettingsStore(),
            tunnelDriver = RecordingDesktopTunnelDriver(),
        )
        assertTrue(fakeClient.killSwitchDriver is NoOpDesktopKillSwitchDriver)

        val fakeWgDriver = RecordingDesktopTunnelDriver()
        val goDriver = GoEngineTunnelDriver(ffi = FakeGoEngineFfi(), wgFallback = fakeWgDriver)
        val goClient = DesktopVpnClient(
            apiBase = "http://127.0.0.1:1",
            settingsStore = DesktopTestFixtures.createSettingsStore(),
            tunnelDriver = goDriver,
        )
        assertTrue(goClient.killSwitchDriver is OsDesktopKillSwitchDriver)
        assertFalse(fakeClient.isTunnelActive() == true)
    }
}
