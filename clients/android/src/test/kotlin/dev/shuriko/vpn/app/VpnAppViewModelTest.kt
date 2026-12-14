package dev.shuriko.vpn.app

import dev.shuriko.vpn.app.model.AppScreen
import dev.shuriko.vpn.connect.BillingInterval
import dev.shuriko.vpn.core.network.HeldToken
import dev.shuriko.vpn.core.ui.theme.ThemeMode
import dev.shuriko.vpn.feature.auth.model.AuthMode
import dev.shuriko.vpn.feature.home.model.HomeViewMode
import dev.shuriko.vpn.feature.onboarding.model.OnboardingStep
import dev.shuriko.vpn.feature.onboarding.model.VpnUseCase
import dev.shuriko.vpn.feature.servers.model.ServerFilter
import dev.shuriko.vpn.feature.settings.model.DnsServerOption
import dev.shuriko.vpn.feature.settings.model.LocalNetworkOption
import dev.shuriko.vpn.feature.settings.model.SplitTunnelingMode
import dev.shuriko.vpn.feature.settings.model.VpnProtocolOption
import dev.shuriko.vpn.testutil.AndroidTestFixtures.createFakeApplication
import dev.shuriko.vpn.testutil.AndroidTestFixtures.waitUntil
import java.util.Base64
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class VpnAppViewModelTest {

    @Test
    fun managesNavigationFormDialogsFiltersSettingsAndQuotaStates() {
        val app = createFakeApplication()
        val vm = VpnAppViewModel(app)

        assertEquals(AppScreen.ONBOARDING, vm.uiState.value.screen)
        waitUntil(timeoutMs = 3_000L) { !vm.uiState.value.isAppLaunching }
        assertFalse(vm.uiState.value.isAppLaunching)

        vm.navigateTo(AppScreen.AUTH)
        assertEquals(AppScreen.AUTH, vm.uiState.value.screen)
        vm.onAuthModeChange(AuthMode.CREATE_ACCOUNT)
        vm.onEmailChange("user@example.com")
        vm.onPasswordChange("secret")
        assertEquals(AuthMode.CREATE_ACCOUNT, vm.uiState.value.authMode)
        assertEquals("user@example.com", vm.uiState.value.email)
        assertEquals("secret", vm.uiState.value.password)

        // Upgrade & Delete modal lifecycles
        vm.openUpgradeDialog(forPro = true)
        assertTrue(vm.uiState.value.upgradeDialogVisible)
        assertTrue(vm.uiState.value.upgradeModalForPro)
        vm.onUpgradeEmailChange("up@example.com")
        vm.onUpgradePasswordChange("pass123456")
        vm.dismissUpgradeDialog()
        assertFalse(vm.uiState.value.upgradeDialogVisible)

        vm.openDeleteDialog()
        assertTrue(vm.uiState.value.deleteDialogVisible)
        vm.onDeletePasswordChange("del-pass")
        vm.dismissDeleteDialog()
        assertFalse(vm.uiState.value.deleteDialogVisible)

        // Onboarding step & use-case mutations
        vm.advanceOnboardingFromValueProp()
        assertEquals(OnboardingStep.PERSONALIZATION, vm.uiState.value.onboarding.currentStep)
        vm.toggleOnboardingUseCase(VpnUseCase.PRIVACY)
        assertEquals(setOf(VpnUseCase.PRIVACY), vm.uiState.value.onboarding.selectedUseCases)
        vm.skipOnboardingPersonalization()
        assertEquals(OnboardingStep.TRUST, vm.uiState.value.onboarding.currentStep)
        assertTrue(vm.navigateOnboardingBack())
        assertEquals(OnboardingStep.PERSONALIZATION, vm.uiState.value.onboarding.currentStep)

        // Server search & filter state
        vm.onSearchQueryChange("tokyo")
        vm.onServerFilterChange(ServerFilter.LOW_LOAD)
        assertEquals("tokyo", vm.uiState.value.searchQuery)
        assertEquals(ServerFilter.LOW_LOAD, vm.uiState.value.serverFilter)

        // Billing & quota state
        vm.selectBillingInterval(BillingInterval.MONTHLY)
        assertEquals(BillingInterval.MONTHLY, vm.uiState.value.selectedBillingInterval)
        vm.onQuotaCutoffTriggered()
        assertTrue(vm.uiState.value.quotaExceeded)
        assertTrue(vm.uiState.value.quotaExceededModalVisible)
        vm.dismissQuotaExceededModal()
        assertFalse(vm.uiState.value.quotaExceededModalVisible)
        vm.dismissPaywallDialog()
        assertFalse(vm.uiState.value.paywallDialogVisible)

        // Token window sync updates plan & warnSoon from held token
        val futureExpMs = System.currentTimeMillis() + 3_600_000L
        vm.held.replace(
            HeldToken(
                prepared = "p",
                signature = "s",
                info = Base64.getEncoder().encodeToString("""{"tier":"paid"}""".toByteArray()),
                wgPrivate = null,
                expiresAtMs = futureExpMs,
            ),
        )
        vm.syncTokenWindow()
        assertEquals(futureExpMs, vm.uiState.value.tokenExpiresAtMs)

        // Settings updates and reset
        val killSwitchCalls = mutableListOf<Boolean>()
        vm.onKillSwitchChange(false) { killSwitchCalls += it }
        vm.onThemeModeChange(ThemeMode.DARK)
        vm.onHomeViewModeChange(HomeViewMode.SIMPLE)
        vm.onHapticFeedbackChange(false)
        vm.onDiagnosticsEnabledChange(true)
        vm.acceptVpnDisclosure()
        vm.onVpnProtocolChange(VpnProtocolOption.VLESS)
        vm.onLocalNetworkChange(LocalNetworkOption.BLOCK)
        vm.onDnsServerChange(DnsServerOption.CLOUDFLARE)
        vm.onSplitTunnelingModeChange(SplitTunnelingMode.INCLUDE)
        vm.onToggleSplitTunnelApp("org.mozilla.firefox")
        vm.onToggleShowSystemApps()
        assertFalse(vm.uiState.value.killSwitch)
        assertEquals(ThemeMode.DARK, vm.uiState.value.themeMode)
        assertEquals(HomeViewMode.SIMPLE, vm.uiState.value.homeViewMode)
        assertTrue(vm.uiState.value.vpnDisclosureAccepted)
        assertEquals(VpnProtocolOption.VLESS, vm.uiState.value.vpnProtocol)
        assertEquals(setOf("org.mozilla.firefox"), vm.uiState.value.includedApps)

        vm.onResetSettingsToDefault { killSwitchCalls += it }
        assertTrue(vm.uiState.value.killSwitch)
        assertEquals(ThemeMode.SYSTEM, vm.uiState.value.themeMode)
        assertEquals(VpnProtocolOption.AUTOMATIC, vm.uiState.value.vpnProtocol)
        assertEquals(futureExpMs, vm.uiState.value.tokenExpiresAtMs)
        assertEquals(listOf(false, true), killSwitchCalls)
    }
}
