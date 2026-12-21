package dev.shuriko.vpn.desktop.core.storage

import dev.shuriko.vpn.desktop.app.model.DesktopDnsServerOption
import dev.shuriko.vpn.desktop.app.model.DesktopLocalNetworkOption
import dev.shuriko.vpn.desktop.app.model.DesktopThemeMode
import dev.shuriko.vpn.desktop.app.model.DesktopVpnProtocolOption
import dev.shuriko.vpn.desktop.app.model.DesktopVpnUseCase
import dev.shuriko.vpn.desktop.core.i18n.DesktopAppLanguage
import dev.shuriko.vpn.desktop.testutil.InMemoryDesktopPreferencesStore
import dev.shuriko.vpn.token.SpareTokenPool
import dev.shuriko.vpn.token.UnusedBlindToken
import java.time.Instant
import java.time.ZoneOffset
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DesktopSettingsStoreTest {

    @Test
    fun offlinePendingQuotaQueueIsolatesAccountsAndPrunesStaleMonths() {
        val prefs = InMemoryDesktopPreferencesStore()
        val settings = DesktopSettingsStore(prefs)
        val currentMonth = Instant.now().atOffset(ZoneOffset.UTC)
            .let { "%04d-%02d".format(it.year, it.monthValue) }

        // Seed a stale month entry alongside valid current-month entries
        prefs.putString("pendingQuotaQueue", "alice@example.com|2020-01=999999")

        settings.addOfflinePendingQuotaBytes("Alice@Example.com", 400_000L)
        settings.addOfflinePendingQuotaBytes("alice@example.com", 100_000L)
        settings.addOfflinePendingQuotaBytes("guest", 250_000L)

        assertEquals(500_000L, settings.peekOfflinePendingQuotaBytes("alice@example.com"))
        assertEquals(250_000L, settings.peekOfflinePendingQuotaBytes("guest"))
        assertEquals(0L, settings.peekOfflinePendingQuotaBytes("bob@example.com"))
        // Stale month should have been pruned
        val rawStored = prefs.getString("pendingQuotaQueue", "") ?: ""
        assertTrue(!rawStored.contains("2020-01"), "Stale month should be pruned: $rawStored")
        assertTrue(rawStored.contains("alice@example.com|$currentMonth=500000"))

        settings.subtractOfflinePendingQuotaBytes("alice@example.com", 200_000L)
        assertEquals(300_000L, settings.peekOfflinePendingQuotaBytes("alice@example.com"))

        settings.clearOfflinePendingQuotaBytes("alice@example.com")
        assertEquals(0L, settings.peekOfflinePendingQuotaBytes("alice@example.com"))
        assertEquals(250_000L, settings.peekOfflinePendingQuotaBytes("guest"))
    }

    @Test
    fun migratesLegacyPreferenceKeysAndPersistsTokensAndDefaults() {
        val prefs = InMemoryDesktopPreferencesStore()
        prefs.putBoolean(DesktopSettingsStore.KEY_LEGACY_LAN_BYPASS, false)
        prefs.putString(DesktopSettingsStore.KEY_LEGACY_DNS_VALUE, "8.8.8.8, 8.8.4.4")
        prefs.putBoolean(DesktopSettingsStore.KEY_LEGACY_DARK_THEME, false)

        val secrets = InMemoryDesktopSecretStore()
        val store = DesktopSettingsStore(prefs, secrets)

        assertEquals(DesktopLocalNetworkOption.BLOCK, store.localNetworkOption)
        assertFalse(store.lanBypass)
        assertEquals(DesktopDnsServerOption.GOOGLE, store.dnsServerOption)
        assertEquals(DesktopThemeMode.LIGHT, store.themeMode)

        // Device ID is 64-hex and stable across reads
        val id = store.deviceId
        assertEquals(64, id.length)
        assertEquals(id, store.deviceId)

        // Use cases, tokens, and spare pool persist cleanly without leaking into prefs
        store.selectedUseCases = setOf(DesktopVpnUseCase.STREAMING, DesktopVpnUseCase.PRIVACY)
        assertEquals(setOf(DesktopVpnUseCase.STREAMING, DesktopVpnUseCase.PRIVACY), store.selectedUseCases)

        val exp = System.currentTimeMillis() + 3_600_000L
        store.saveCachedBlindToken("prep", "sig", "info", "wgPriv", exp)
        assertNotNull(store.readCachedBlindToken())
        assertNull(prefs.rawMap[DesktopSettingsStore.KEY_PREPARED])
        assertEquals("prep", secrets.get(DesktopSettingsStore.KEY_PREPARED))
        store.clearCachedToken()
        assertNull(store.readCachedBlindToken())

        store.saveSpareTokenPool(SpareTokenPool(listOf(UnusedBlindToken("sp1", "ss1", "si1", exp))))
        assertEquals(1, store.loadSpareTokenPool().size())

        store.themeMode = DesktopThemeMode.DARK
        store.appLanguage = DesktopAppLanguage.JAPANESE
        store.vpnProtocol = DesktopVpnProtocolOption.VLESS
        store.killSwitch = false
        store.autoSelectServer = false
        store.diagnosticsEnabled = true
        store.resetSettingsToDefaults()

        assertEquals(DesktopThemeMode.SYSTEM, store.themeMode)
        assertEquals(DesktopAppLanguage.SYSTEM, store.appLanguage)
        assertEquals(DesktopVpnProtocolOption.AUTOMATIC, store.vpnProtocol)
        assertEquals(DesktopLocalNetworkOption.REACHABLE, store.localNetworkOption)
        assertEquals(DesktopDnsServerOption.NODE_UNBOUND, store.dnsServerOption)
        assertTrue(store.killSwitch)
        assertTrue(store.autoSelectServer)
        assertFalse(store.diagnosticsEnabled)
    }

    @Test
    fun dropsRetiredHomeLayoutPreferences() {
        val prefs = InMemoryDesktopPreferencesStore()
        prefs.putString(DesktopSettingsStore.KEY_HOME_VIEW_MODE, "simple")
        prefs.putBoolean(DesktopSettingsStore.KEY_HOME_LAYOUT_CHOSEN, true)

        DesktopSettingsStore(prefs)

        assertNull(prefs.getString(DesktopSettingsStore.KEY_HOME_VIEW_MODE, null))
        assertFalse(prefs.getBoolean(DesktopSettingsStore.KEY_HOME_LAYOUT_CHOSEN, false))
    }
}
