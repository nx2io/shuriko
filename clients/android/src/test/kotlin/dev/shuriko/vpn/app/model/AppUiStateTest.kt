package dev.shuriko.vpn.app.model

import dev.shuriko.vpn.core.ui.theme.AppLanguage
import dev.shuriko.vpn.core.ui.theme.ThemeMode
import dev.shuriko.vpn.feature.onboarding.model.OnboardingStep
import dev.shuriko.vpn.feature.servers.model.ServerFilter
import dev.shuriko.vpn.feature.servers.model.ServersListState
import dev.shuriko.vpn.feature.settings.model.InstalledAppInfo
import dev.shuriko.vpn.testutil.AndroidTestFixtures.sampleAndroidServerNode
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class AppUiStateTest {

    @Test
    fun freshStateHasSafePrivacyAuthOnboardingAndThemeDefaults() {
        val state = AppUiState()
        assertEquals(AppScreen.ONBOARDING, state.screen)
        assertTrue(state.onboarding.paywallDismissible)
        assertEquals(OnboardingStep.VALUE_PROP, state.onboarding.currentStep)
        assertEquals(ThemeMode.SYSTEM, state.themeMode)
        assertFalse(state.diagnosticsEnabled)
        assertFalse(state.googleAuthLoading)
        assertFalse(state.upgradeGoogleLoading)
        assertTrue(state.hasPassword)
        assertFalse(state.googleLinked)
        assertFalse(state.isPaid)
        assertFalse(state.proButtonReady)
    }

    @Test
    fun proButtonReadyRequiresFreePlanAndWarmupSettled() {
        assertFalse(AppUiState(plan = "free", paywallWarmupSettled = false).proButtonReady)
        assertTrue(AppUiState(plan = "free", paywallWarmupSettled = true).proButtonReady)
        assertFalse(AppUiState(plan = "paid", paywallWarmupSettled = true).proButtonReady)
        assertTrue(AppUiState(plan = "paid").isPaid)
    }

    @Test
    fun visibleInstalledAppsFiltersSystemAppsUnlessToggledOn() {
        val userApp = InstalledAppInfo("org.mozilla.firefox", "Firefox", isSystemApp = false)
        val systemApp = InstalledAppInfo("com.android.settings", "Settings", isSystemApp = true)

        val hidden = AppUiState(
            installedApps = listOf(userApp, systemApp),
            showSystemApps = false,
        )
        assertEquals(listOf(userApp), hidden.visibleInstalledApps)

        val shown = hidden.copy(showSystemApps = true)
        assertEquals(listOf(userApp, systemApp), shown.visibleInstalledApps)
    }

    @Test
    fun filteredServersMatchesQueryAndLowLoadFilterAndSortsByLocalizedCountryThenLocation() {
        val highLoad = sampleAndroidServerNode(
            id = "de-fra-01",
            label = "Frankfurt",
            region = "eu-central",
            country = "DE",
            load = 80,
            pingMs = 15,
        )
        val lowLoadSlowPing = sampleAndroidServerNode(
            id = "nl-ams-01",
            label = "Amsterdam",
            region = "eu-west",
            country = "NL",
            load = 20,
            pingMs = 60,
        )
        val lowLoadFastPing = sampleAndroidServerNode(
            id = "us-nyc-01",
            label = "New York",
            region = "us-east",
            country = "US",
            load = 20,
            pingMs = 10,
        )

        val state = AppUiState(
            appLanguage = AppLanguage.EN,
            serversState = ServersListState.Success(listOf(highLoad, lowLoadSlowPing, lowLoadFastPing)),
        )
        assertEquals(3, state.allServers.size)
        assertEquals(listOf("de-fra-01", "nl-ams-01", "us-nyc-01"), state.filteredServers.map { it.id })

        val lowLoadOnly = state.copy(serverFilter = ServerFilter.LOW_LOAD)
        assertEquals(listOf("nl-ams-01", "us-nyc-01"), lowLoadOnly.filteredServers.map { it.id })

        val searched = state.copy(searchQuery = "  frankfurt ")
        assertEquals(listOf("de-fra-01"), searched.filteredServers.map { it.id })

        val searchedByCode = state.copy(searchQuery = "NL")
        assertEquals(listOf("nl-ams-01"), searchedByCode.filteredServers.map { it.id })
    }

    @Test
    fun optimalServerPrefersFreeTierForFreeAccountsAndAnyForPaid() {
        val paidOnlyBest = sampleAndroidServerNode(
            id = "ch-zur-01",
            load = 5,
            pingMs = 5,
            freeTier = false,
        )
        val freeFallback = sampleAndroidServerNode(
            id = "us-dal-01",
            load = 30,
            pingMs = 40,
            freeTier = true,
        )
        val freeState = AppUiState(
            plan = "free",
            serversState = ServersListState.Success(listOf(paidOnlyBest, freeFallback)),
        )
        assertEquals("us-dal-01", freeState.optimalServer?.id)

        val paidState = freeState.copy(plan = "paid")
        assertEquals("ch-zur-01", paidState.optimalServer?.id)

        assertNull(AppUiState(serversState = ServersListState.Loading).optimalServer)
    }
}
