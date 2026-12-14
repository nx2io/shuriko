package dev.shuriko.vpn.feature.auth.domain

import dev.shuriko.vpn.app.model.AppScreen
import dev.shuriko.vpn.app.model.AppUiState
import dev.shuriko.vpn.core.network.HeldToken
import dev.shuriko.vpn.core.tunnel.VpnConnectionController
import dev.shuriko.vpn.feature.auth.data.AuthRepository
import dev.shuriko.vpn.testutil.AndroidTestFixtures.createPreferencesStore
import dev.shuriko.vpn.testutil.AndroidTestFixtures.fakeLocalizedString
import dev.shuriko.vpn.testutil.AndroidTestFixtures.waitUntil
import dev.shuriko.vpn.testutil.FakeControlApiServer
import dev.shuriko.vpn.testutil.RecordingTunnelDriver
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class AuthActionHandlerTest {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Unconfined)

    @AfterTest
    fun tearDown() = scope.cancel()

    @Test
    fun submitAuthValidatesInputsAndHandlesSuccessAndHttpErrors() {
        FakeControlApiServer { req ->
            when {
                req.body.contains("bad@example.com") -> 429 to """{"error":"rate_limited"}"""
                req.path == "/v1/sessions" -> 200 to """
                    {
                      "token":"tok-user",
                      "account":{"plan":"paid","isGuest":false,"email":"ok@example.com","hasPassword":true,"googleLinked":false},
                      "quota":{"month":"2026-04","usedBytes":100,"limitBytes":null,"exceeded":false,"resetsAtMs":1777593600000}
                    }
                """.trimIndent()
                else -> 401 to "{}"
            }
        }.use { server ->
            val api = server.createControlApi()
            val prefs = createPreferencesStore()
            val state = MutableStateFlow(AppUiState(screen = AppScreen.AUTH))
            var refreshedServers = 0
            var authenticatedCalls = 0
            var quotaCaptured: Long? = null

            val handler = AuthActionHandler(
                scope = scope,
                uiState = state,
                authRepository = AuthRepository(api, prefs),
                held = HeldToken(null, null, null, null, null),
                localizedString = fakeLocalizedString(),
                isWarnSoon = { _, _ -> false },
                onServersRefreshNeeded = { refreshedServers++ },
                onQuotaSnapshot = { q, _ -> quotaCaptured = q.usedBytes },
                onAuthenticated = { authenticatedCalls++ },
            )

            // Invalid email
            state.value = state.value.copy(email = "invalid", password = "secret")
            handler.submitAuth()
            assertNotNull(state.value.authError)

            // Blank password
            state.value = state.value.copy(email = "ok@example.com", password = " ")
            handler.submitAuth()
            assertNotNull(state.value.authError)

            // HTTP 429 error
            state.value = state.value.copy(email = "bad@example.com", password = "secret")
            handler.submitAuth()
            waitUntil { !state.value.authLoading && state.value.authError != null }
            assertNotNull(state.value.authError)
            assertFalse(state.value.authLoading)

            // Success
            state.value = state.value.copy(email = "ok@example.com", password = "secret")
            handler.submitAuth()
            waitUntil { state.value.screen == AppScreen.HOME }
            assertEquals(AppScreen.HOME, state.value.screen)
            assertEquals("paid", state.value.plan)
            assertEquals("", state.value.password)
            assertNull(state.value.authError)
            assertEquals(1, refreshedServers)
            assertEquals(1, authenticatedCalls)
            assertEquals(100L, quotaCaptured)
        }
    }

    @Test
    fun guestSignInUpgradeDeleteAndLogoutTransitionUiStateCorrectly() {
        FakeControlApiServer { req ->
            when (req.path) {
                "/v1/accounts/guest" -> 201 to """{"token":"g-tok","account":{"plan":"free","isGuest":true}}"""
                "/v1/accounts/upgrade" -> 200 to """{"token":"u-tok","account":{"plan":"free","isGuest":false,"email":"up@example.com","hasPassword":true}}"""
                "/v1/account" -> 200 to "{}"
                "/v1/sessions" -> 200 to "{}"
                else -> 404 to "{}"
            }
        }.use { server ->
            val api = server.createControlApi().apply { deviceId = "dev-hash" }
            val prefs = createPreferencesStore()
            val state = MutableStateFlow(AppUiState(screen = AppScreen.AUTH))
            var resetQuotaCalls = 0
            val handler = AuthActionHandler(
                scope = scope,
                uiState = state,
                authRepository = AuthRepository(api, prefs),
                held = HeldToken(null, null, null, null, null),
                localizedString = fakeLocalizedString(),
                isWarnSoon = { _, _ -> false },
                onServersRefreshNeeded = {},
                onResetQuota = { resetQuotaCalls++ },
            )

            handler.continueAsGuest()
            waitUntil { state.value.screen == AppScreen.HOME }
            assertTrue(state.value.isGuest)
            assertEquals(AppScreen.HOME, state.value.screen)

            // Upgrade validation rejects short password
            state.value = state.value.copy(
                upgradeDialogVisible = true,
                upgradeEmail = "up@example.com",
                upgradePassword = "short",
            )
            handler.confirmUpgradeAccount()
            assertNotNull(state.value.upgradeError)

            // Valid upgrade links account and closes dialog
            state.value = state.value.copy(upgradePassword = "long-enough-password")
            var linkedCallback = false
            handler.confirmUpgradeAccount(onAccountLinked = { linkedCallback = true })
            waitUntil { linkedCallback }
            assertTrue(linkedCallback)
            assertFalse(state.value.isGuest)
            assertFalse(state.value.upgradeDialogVisible)
            assertEquals("up@example.com", state.value.email)

            // Logout returns to AUTH and resets quota
            val driver = RecordingTunnelDriver()
            val connection = VpnConnectionController(driver, scope, Dispatchers.Unconfined)
            handler.logout(connection, revenueCatBilling = null)
            waitUntil { state.value.screen == AppScreen.AUTH && resetQuotaCalls == 1 }
            assertEquals(AppScreen.AUTH, state.value.screen)
            assertEquals(1, resetQuotaCalls)

            // Delete account requires non-empty password for non-guest
            state.value = state.value.copy(isGuest = false, deletePassword = "")
            handler.confirmDeleteAccount(connection, revenueCatBilling = null)
            assertNotNull(state.value.deleteError)

            state.value = state.value.copy(deletePassword = "long-enough-password")
            handler.confirmDeleteAccount(connection, revenueCatBilling = null)
            waitUntil { resetQuotaCalls == 2 }
            assertEquals(AppScreen.AUTH, state.value.screen)
            assertEquals(2, resetQuotaCalls)
        }
    }

    @Test
    fun renewGuestOrExpireSessionOn401ExpiresRegisteredSessionToAuthScreen() {
        FakeControlApiServer { 401 to "{}" }.use { server ->
            val api = server.createControlApi().apply { session = "stale" }
            val prefs = createPreferencesStore()
            val state = MutableStateFlow(AppUiState(screen = AppScreen.HOME, isGuest = false))
            val handler = AuthActionHandler(
                scope = scope,
                uiState = state,
                authRepository = AuthRepository(api, prefs),
                held = HeldToken(null, null, null, null, null),
                localizedString = fakeLocalizedString(),
                isWarnSoon = { _, _ -> false },
                onServersRefreshNeeded = {},
            )

            assertFalse(handler.renewGuestOrExpireSessionOn401())
            assertEquals(AppScreen.AUTH, state.value.screen)
            assertNotNull(state.value.authError)
        }
    }
}
