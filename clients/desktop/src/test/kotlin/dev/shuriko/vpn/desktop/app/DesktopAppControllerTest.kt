package dev.shuriko.vpn.desktop.app

import dev.shuriko.vpn.connect.BillingInterval
import dev.shuriko.vpn.desktop.app.model.DesktopAuthMode
import dev.shuriko.vpn.desktop.app.model.DesktopHomeViewMode
import dev.shuriko.vpn.desktop.app.model.DesktopOnboardingStep
import dev.shuriko.vpn.desktop.app.model.DesktopScreen
import dev.shuriko.vpn.desktop.app.model.DesktopThemeMode
import dev.shuriko.vpn.desktop.app.model.DesktopVpnProtocolOption
import dev.shuriko.vpn.desktop.app.model.DesktopVpnUseCase
import dev.shuriko.vpn.desktop.testutil.DesktopTestFixtures
import dev.shuriko.vpn.desktop.testutil.FakeDesktopSystemBridge
import dev.shuriko.vpn.desktop.testutil.LocalFakeControlServer
import dev.shuriko.vpn.desktop.testutil.RecordingDesktopTunnelDriver
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class DesktopAppControllerTest {

    @Test
    fun determinesInitialScreenFromOnboardingAndSessionState() = runBlocking {
        LocalFakeControlServer().use { srv ->
            srv.handle("/v1/billing/plans") { 200 to """{"available":false,"plans":[]}""" }
            srv.handle("/v1/servers") { 200 to """{"servers":[]}""" }
            srv.handle("/v1/billing/status") { 200 to """{"plan":"free","accessExpiresAt":null}""" }
            srv.start()

            // 1. Fresh install -> ONBOARDING
            val s1 = DesktopTestFixtures.createSettingsStore()
            val c1 = DesktopAppController(
                client = DesktopTestFixtures.createTestVpnClient(apiBase = srv.baseUrl, settingsStore = s1),
                ioDispatcher = Dispatchers.IO,
                scope = CoroutineScope(SupervisorJob() + Dispatchers.Default),
            )
            assertEquals(DesktopScreen.ONBOARDING, c1.uiState.value.screen)
            assertFalse(c1.uiState.value.showHomeLayoutChooser)
            c1.shutdown()

            // 2. Onboarding completed, logged out -> AUTH
            val s2 = DesktopTestFixtures.createSettingsStore().apply { onboardingCompleted = true }
            val c2 = DesktopAppController(
                client = DesktopTestFixtures.createTestVpnClient(apiBase = srv.baseUrl, settingsStore = s2),
                ioDispatcher = Dispatchers.IO,
                scope = CoroutineScope(SupervisorJob() + Dispatchers.Default),
            )
            assertEquals(DesktopScreen.AUTH, c2.uiState.value.screen)
            c2.shutdown()

            // 3. Signed in, layout not yet chosen -> HOME + layout chooser
            val s3 = DesktopTestFixtures.createSettingsStore().apply {
                onboardingCompleted = true
                sessionToken = "tok-123"
                homeLayoutChosen = false
            }
            val c3 = DesktopAppController(
                client = DesktopTestFixtures.createTestVpnClient(apiBase = srv.baseUrl, settingsStore = s3),
                ioDispatcher = Dispatchers.IO,
                scope = CoroutineScope(SupervisorJob() + Dispatchers.Default),
            )
            assertEquals(DesktopScreen.HOME, c3.uiState.value.screen)
            assertTrue(c3.uiState.value.showHomeLayoutChooser)
            c3.shutdown()
        }
    }

    @Test
    fun navigateToDelegatesWorkflowsAndShutdownAndExitRunsCompletion() = runBlocking {
        LocalFakeControlServer().use { srv ->
            srv.handle("/v1/billing/plans") { 200 to """{"available":false,"plans":[]}""" }
            srv.handle("/v1/billing/web/checkout") { 502 to """{"error":"unavailable"}""" }
            srv.start()

            val bridge = FakeDesktopSystemBridge()
            val driver = RecordingDesktopTunnelDriver()
            val settings = DesktopTestFixtures.createSettingsStore().apply {
                onboardingCompleted = true
            }
            val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
            val controller = DesktopAppController(
                client = DesktopTestFixtures.createTestVpnClient(
                    apiBase = srv.baseUrl,
                    settingsStore = settings,
                    tunnelDriver = driver,
                    systemBridge = bridge,
                ),
                ioDispatcher = Dispatchers.IO,
                scope = scope,
            )

            controller.setAuthMode(DesktopAuthMode.CREATE_ACCOUNT)
            assertEquals(DesktopAuthMode.CREATE_ACCOUNT, controller.uiState.value.authMode)

            controller.setOnboardingStep(DesktopOnboardingStep.PERSONALIZATION)
            controller.toggleUseCase(DesktopVpnUseCase.PRIVACY)
            assertTrue(DesktopVpnUseCase.PRIVACY in controller.uiState.value.selectedUseCases)

            controller.setThemeMode(DesktopThemeMode.DARK)
            controller.setHomeViewMode(DesktopHomeViewMode.SIMPLE)
            controller.setVpnProtocol(DesktopVpnProtocolOption.VLESS)
            controller.selectBillingInterval(BillingInterval.MONTHLY)
            assertEquals(DesktopThemeMode.DARK, controller.uiState.value.themeMode)
            assertEquals(DesktopHomeViewMode.SIMPLE, controller.uiState.value.homeViewMode)
            assertEquals(DesktopVpnProtocolOption.VLESS, controller.uiState.value.vpnProtocol)
            assertEquals(BillingInterval.MONTHLY, controller.uiState.value.selectedBillingInterval)

            controller.navigateTo(DesktopScreen.PRO)
            assertEquals(DesktopScreen.PRO, controller.uiState.value.screen)
            controller.navigateTo(DesktopScreen.SETTINGS)
            assertEquals(DesktopScreen.SETTINGS, controller.uiState.value.screen)

            val exited = AtomicBoolean(false)
            controller.shutdownAndExit { exited.set(true) }
            DesktopTestFixtures.awaitCondition { exited.get() }
            scope.cancel()
        }
    }
}
