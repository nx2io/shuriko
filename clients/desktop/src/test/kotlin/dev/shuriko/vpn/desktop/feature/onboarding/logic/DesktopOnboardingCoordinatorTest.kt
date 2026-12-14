package dev.shuriko.vpn.desktop.feature.onboarding.logic

import dev.shuriko.vpn.connect.DesktopWgInstallResult
import dev.shuriko.vpn.desktop.app.model.DesktopAppUiState
import dev.shuriko.vpn.desktop.app.model.DesktopAuthMode
import dev.shuriko.vpn.desktop.app.model.DesktopHomeViewMode
import dev.shuriko.vpn.desktop.app.model.DesktopOnboardingStep
import dev.shuriko.vpn.desktop.app.model.DesktopScreen
import dev.shuriko.vpn.desktop.app.model.DesktopVpnUseCase
import dev.shuriko.vpn.desktop.testutil.DesktopTestFixtures
import dev.shuriko.vpn.desktop.testutil.LocalFakeControlServer
import dev.shuriko.vpn.desktop.testutil.RecordingDesktopTunnelDriver
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.runBlocking
import java.util.concurrent.atomic.AtomicInteger
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class DesktopOnboardingCoordinatorTest {

    @Test
    fun onboardingStepsUseCasesLayoutChoiceAndGuestCompletionWork() = runBlocking {
        var guestStatus = 201
        LocalFakeControlServer().use { srv ->
            srv.handle("/v1/accounts/guest") {
                guestStatus to """{"token":"guest-tok","plan":"free"}"""
            }
            srv.start()

            val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
            try {
                val driver = RecordingDesktopTunnelDriver().apply {
                    wireGuardInstalled = false
                    installResult = DesktopWgInstallResult(true, "apt-get", "Installed")
                }
                val settings = DesktopTestFixtures.createSettingsStore()
                val client = DesktopTestFixtures.createTestVpnClient(
                    apiBase = srv.baseUrl,
                    settingsStore = settings,
                    tunnelDriver = driver,
                )
                val uiState = MutableStateFlow(DesktopAppUiState(screen = DesktopScreen.ONBOARDING))
                val enteredHome = AtomicInteger(0)
                val loadedPlans = AtomicInteger(0)

                val coordinator = DesktopOnboardingCoordinator(
                    client = client,
                    uiState = uiState,
                    scope = scope,
                    ioDispatcher = Dispatchers.IO,
                    onEnterHome = { enteredHome.incrementAndGet() },
                    onLoadBillingPlans = { loadedPlans.incrementAndGet() },
                )

                // Toggle use case persists to settingsStore
                coordinator.toggleUseCase(DesktopVpnUseCase.GAMING)
                assertEquals(setOf(DesktopVpnUseCase.GAMING), settings.selectedUseCases)
                coordinator.toggleUseCase(DesktopVpnUseCase.GAMING)
                assertTrue(settings.selectedUseCases.isEmpty())

                // Step transitions trigger WG recheck and billing preload
                coordinator.setOnboardingStep(DesktopOnboardingStep.PERMISSIONS)
                DesktopTestFixtures.awaitCondition { !uiState.value.wireGuardInstalled }
                coordinator.setOnboardingStep(DesktopOnboardingStep.PAYWALL)
                assertEquals(1, loadedPlans.get())

                // Install WireGuard triggers callback
                val callbackRan = AtomicInteger(0)
                driver.wireGuardInstalled = true
                coordinator.installWireGuard(onInstalled = { callbackRan.incrementAndGet() })
                DesktopTestFixtures.awaitCondition { callbackRan.get() == 1 && uiState.value.wireGuardInstalled }
                coordinator.dismissWireGuardInstallModal()
                assertFalse(uiState.value.showWireGuardInstallModal)

                // Open login and back
                coordinator.openLoginFromOnboarding()
                assertEquals(DesktopScreen.AUTH, uiState.value.screen)
                assertEquals(DesktopAuthMode.SIGN_IN, uiState.value.authMode)
                coordinator.backToOnboarding()
                assertEquals(DesktopScreen.ONBOARDING, uiState.value.screen)
                assertEquals(DesktopOnboardingStep.VALUE_PROP, uiState.value.onboardingStep)

                // Guest failure redirects to AUTH with error
                guestStatus = 500
                coordinator.completeOnboardingFree()
                DesktopTestFixtures.awaitCondition { uiState.value.screen == DesktopScreen.AUTH && uiState.value.authError != null }

                // Guest success enters home
                guestStatus = 201
                coordinator.completeOnboardingFree()
                DesktopTestFixtures.awaitCondition { enteredHome.get() == 1 && uiState.value.isGuest }

                // Layout chooser persists
                coordinator.confirmHomeLayoutChoice(DesktopHomeViewMode.SIMPLE)
                assertEquals(DesktopHomeViewMode.SIMPLE, settings.homeViewMode)
                assertTrue(settings.homeLayoutChosen)
                assertFalse(uiState.value.showHomeLayoutChooser)
            } finally {
                scope.cancel()
            }
        }
    }
}
