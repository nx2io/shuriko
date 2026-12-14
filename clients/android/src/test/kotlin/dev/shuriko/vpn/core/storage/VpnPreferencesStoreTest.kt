package dev.shuriko.vpn.core.storage

import dev.shuriko.vpn.core.network.HeldToken
import dev.shuriko.vpn.core.ui.theme.AppLanguage
import dev.shuriko.vpn.core.ui.theme.ThemeMode
import dev.shuriko.vpn.feature.home.model.HomeViewMode
import dev.shuriko.vpn.feature.settings.model.DnsServerOption
import dev.shuriko.vpn.feature.settings.model.LocalNetworkOption
import dev.shuriko.vpn.feature.settings.model.SplitTunnelingMode
import dev.shuriko.vpn.feature.settings.model.VpnProtocolOption
import dev.shuriko.vpn.testutil.AndroidTestFixtures.createFakeContext
import dev.shuriko.vpn.token.SpareTokenPool
import dev.shuriko.vpn.token.UnusedBlindToken
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class VpnPreferencesStoreTest {

    @Test
    fun persistsAndClearsSessionAndSecretsUsingInMemorySharedPreferences() {
        val ctx = createFakeContext()
        val store = VpnPreferencesStore(ctx)

        assertNull(store.sessionToken)
        assertFalse(store.isGuest)
        assertTrue(store.hasPassword)
        assertFalse(store.googleLinked)

        store.saveSession(
            token = "sess-abc",
            isGuest = true,
            hasPassword = false,
            googleLinked = false,
        )
        assertEquals("sess-abc", store.sessionToken)
        assertTrue(store.isGuest)
        assertFalse(store.hasPassword)
        assertFalse(store.googleLinked)
        assertEquals(VpnPreferencesStore.GUEST_ACCOUNT_KEY, store.sessionAccountKey)

        store.saveSession(
            token = "sess-user",
            isGuest = false,
            hasPassword = false,
            googleLinked = true,
            accountKey = " User@Example.com ",
        )
        assertEquals("sess-user", store.sessionToken)
        assertFalse(store.isGuest)
        assertFalse(store.hasPassword)
        assertTrue(store.googleLinked)
        assertEquals("user@example.com", store.sessionAccountKey)

        store.saveSession(null)
        assertNull(store.sessionToken)
        assertNull(store.sessionAccountKey)
        assertFalse(store.isGuest)
        assertTrue(store.hasPassword)
        assertFalse(store.googleLinked)
    }

    @Test
    fun savesAndLoadsHeldTokenAndSpareTokenPool() {
        val ctx = createFakeContext()
        val store = VpnPreferencesStore(ctx)

        val futureMs = System.currentTimeMillis() + 3_600_000L
        val held = HeldToken("prep-1", "sig-1", "info-1", "wg-priv-1", futureMs)
        store.saveHeldToken(held)
        assertEquals(held, store.loadHeldToken())

        val pool = SpareTokenPool(
            listOf(
                UnusedBlindToken("p1", "s1", "i1", futureMs),
                UnusedBlindToken("p2", "s2", "i2", futureMs + 1_000L),
            ),
        )
        store.saveSpareTokenPool(pool)
        val loadedPool = store.loadSpareTokenPool()
        assertEquals(2, loadedPool.snapshot().size)
        assertEquals("p1", loadedPool.popValid()?.prepared)
    }

    @Test
    fun offlinePendingQuotaQueueScopesByAccountAndPrunesStaleUtcMonths() {
        val ctx = createFakeContext()
        val store = VpnPreferencesStore(ctx)

        val month = "2026-04"
        store.addOfflinePendingQuotaBytes(" User@Example.COM ", 1_000L, month)
        store.addOfflinePendingQuotaBytes("user@example.com", 500L, month)
        assertEquals(1_500L, store.peekOfflinePendingQuotaBytes("user@example.com", month))

        // Negative or zero deltas and blank keys are ignored
        store.addOfflinePendingQuotaBytes("user@example.com", 0L, month)
        store.addOfflinePendingQuotaBytes("   ", 500L, month)
        assertEquals(1_500L, store.peekOfflinePendingQuotaBytes("user@example.com", month))

        store.subtractOfflinePendingQuotaBytes("user@example.com", 600L, month)
        assertEquals(900L, store.peekOfflinePendingQuotaBytes("user@example.com", month))

        // Advancing to a new UTC month prunes stale entries from previous months
        assertEquals(0L, store.peekOfflinePendingQuotaBytes("user@example.com", "2026-05"))
        assertEquals(0L, store.peekOfflinePendingQuotaBytes("user@example.com", month))

        store.addOfflinePendingQuotaBytes("guest", 250L, month)
        store.clearOfflinePendingQuotaBytes("guest", month)
        assertEquals(0L, store.peekOfflinePendingQuotaBytes("guest", month))
    }

    @Test
    fun persistsSettingsAndResetsToDefaultsWhileKeepingOnboardingCompleted() {
        val ctx = createFakeContext()
        val store = VpnPreferencesStore(ctx)

        store.onboardingCompleted = true
        store.onboardingUseCases = setOf("streaming", "privacy")
        store.themeMode = ThemeMode.DARK
        store.homeViewMode = HomeViewMode.SIMPLE
        assertTrue(store.homeLayoutChosen)
        store.appLanguage = AppLanguage.JA
        store.vpnProtocol = VpnProtocolOption.VLESS
        store.localNetwork = LocalNetworkOption.BLOCK
        store.dnsServer = DnsServerOption.QUAD9
        store.splitTunnelingMode = SplitTunnelingMode.INCLUDE
        store.includedApps = setOf("org.mozilla.firefox")
        store.excludedApps = setOf("com.spotify.music")
        store.showSystemApps = true
        store.saveManualServerSelection("de-fra-01")
        assertFalse(store.autoSelectServer)
        assertEquals("de-fra-01", store.selectedServerId)
        store.killSwitch = false
        store.hapticFeedback = false
        store.vpnDisclosureAccepted = true
        store.diagnosticsEnabled = true

        store.resetSettingsToDefault()

        assertEquals(ThemeMode.SYSTEM, store.themeMode)
        assertEquals(HomeViewMode.MAP, store.homeViewMode)
        assertEquals(AppLanguage.SYSTEM, store.appLanguage)
        assertEquals(VpnProtocolOption.AUTOMATIC, store.vpnProtocol)
        assertEquals(LocalNetworkOption.REACHABLE, store.localNetwork)
        assertEquals(DnsServerOption.NODE_UNBOUND, store.dnsServer)
        assertEquals(SplitTunnelingMode.DISABLED, store.splitTunnelingMode)
        assertTrue(store.includedApps.isEmpty())
        assertTrue(store.excludedApps.isEmpty())
        assertFalse(store.showSystemApps)
        assertTrue(store.autoSelectServer)
        assertNull(store.selectedServerId)
        assertTrue(store.killSwitch)
        assertTrue(store.hapticFeedback)
        assertFalse(store.diagnosticsEnabled)
        // Onboarding state survives settings reset
        assertTrue(store.onboardingCompleted)
        assertTrue(store.vpnDisclosureAccepted)
    }

    @Test
    fun formatsUtcMonthKeyDeterministically() {
        assertEquals("2026-01", VpnPreferencesStore.currentUtcMonthKey(1767225600000L))
        assertEquals("guest", VpnPreferencesStore.normalizeAccountKey("  GUEST "))
        assertNull(VpnPreferencesStore.normalizeAccountKey("   "))
    }
}
