package dev.shuriko.vpn.desktop.feature.auth.logic

import dev.shuriko.vpn.desktop.app.model.DesktopAppUiState
import dev.shuriko.vpn.desktop.app.model.DesktopAuthMode
import dev.shuriko.vpn.desktop.app.model.DesktopScreen
import dev.shuriko.vpn.desktop.core.network.DesktopGoogleCallbackOutcome
import dev.shuriko.vpn.desktop.core.network.DesktopGooglePkce
import dev.shuriko.vpn.desktop.core.network.DesktopHttpClient
import dev.shuriko.vpn.desktop.core.network.DesktopOAuthLoopbackListener
import dev.shuriko.vpn.desktop.testutil.DesktopTestFixtures
import dev.shuriko.vpn.desktop.testutil.FakeDesktopSystemBridge
import dev.shuriko.vpn.desktop.testutil.LocalFakeControlServer
import dev.shuriko.vpn.desktop.testutil.RecordingDesktopTunnelDriver
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import java.net.HttpURLConnection
import java.net.URI
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicReference
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DesktopAuthCoordinatorTest {

    private fun httpGet(url: String): Pair<Int, String> {
        val conn = URI.create(url).toURL().openConnection() as HttpURLConnection
        conn.requestMethod = "GET"
        conn.connectTimeout = 3_000
        conn.readTimeout = 3_000
        return try {
            val status = conn.responseCode
            val stream = if (status >= 400) conn.errorStream else conn.inputStream
            status to (stream?.bufferedReader()?.use { it.readText() } ?: "")
        } finally {
            conn.disconnect()
        }
    }

    @Test
    fun googleBrowserLoginCopiesLinkRejectsBadStateAndCompletesOverRealLoopback() = runBlocking {
        val capturedPort = AtomicInteger(0)
        val capturedClientState = AtomicReference("")
        val capturedChallenge = AtomicReference("")

        LocalFakeControlServer().use { srv ->
            srv.handle("/v1/sessions/google/desktop/start") { exchange ->
                val body = exchange.requestBody.bufferedReader().readText()
                val port = Regex(""""loopbackPort"\s*:\s*(\d+)""").find(body)?.groupValues?.get(1)?.toInt() ?: 0
                capturedPort.set(port)
                capturedClientState.set(DesktopHttpClient.extractJsonString(body, "clientState").orEmpty())
                capturedChallenge.set(DesktopHttpClient.extractJsonString(body, "codeChallenge").orEmpty())
                200 to """{"authorizeUrl":"https://accounts.google.com/o/oauth2/v2/auth?state=srv_state_1","expiresAt":1900000000000}"""
            }
            srv.handle("/v1/sessions/google/desktop/complete") { exchange ->
                val body = exchange.requestBody.bufferedReader().readText()
                val verifier = DesktopHttpClient.extractJsonString(body, "codeVerifier").orEmpty()
                val expectedChallenge = DesktopGooglePkce.sha256Base64Url(verifier)
                if (expectedChallenge == capturedChallenge.get()) {
                    201 to """{"token":"sess_google_123","account":{"id":"acc_1","email":"alice@gmail.com","plan":"paid","isGuest":false,"hasPassword":false,"googleLinked":true}}"""
                } else {
                    401 to """{"error":"invalid_credentials"}"""
                }
            }
            srv.start()

            val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
            try {
                val bridge = FakeDesktopSystemBridge()
                val client = DesktopTestFixtures.createTestVpnClient(
                    apiBase = srv.baseUrl,
                    systemBridge = bridge,
                )
                val uiState = MutableStateFlow(DesktopAppUiState(screen = DesktopScreen.AUTH))
                val upgradeModal = MutableStateFlow(false)
                val enteredHome = AtomicInteger(0)
                val coordinator = DesktopAuthCoordinator(
                    client = client,
                    uiState = uiState,
                    showUpgradeGuestModalFlag = upgradeModal,
                    scope = scope,
                    ioDispatcher = Dispatchers.IO,
                    onEnterHome = { enteredHome.incrementAndGet() },
                    onDisconnectForAuthReset = { 0L },
                )

                coordinator.continueWithGoogle()

                DesktopTestFixtures.awaitCondition {
                    uiState.value.authGoogleState?.authorizeUrl != null && bridge.openedUrls.isNotEmpty()
                }
                assertTrue(coordinator.copyGoogleAuthLink())
                assertEquals(
                    "https://accounts.google.com/o/oauth2/v2/auth?state=srv_state_1",
                    bridge.copiedTexts.firstOrNull(),
                )

                // Wrong state on loopback callback returns 400 and keeps waiting
                val (badStatus, _) = httpGet("http://127.0.0.1:${capturedPort.get()}/callback?state=wrong_state&code=handoff_1")
                assertEquals(400, badStatus)
                assertNotNull(uiState.value.authGoogleState)

                // Valid callback completes flow and returns styled HTML page
                val (okStatus, okHtml) = httpGet(
                    "http://127.0.0.1:${capturedPort.get()}/callback?state=${capturedClientState.get()}&code=handoff_good_1",
                )
                assertEquals(200, okStatus)
                assertTrue(okHtml.contains("Signed In to Shuriko VPN"))

                DesktopTestFixtures.awaitCondition { enteredHome.get() == 1 }
                assertEquals("alice@gmail.com", uiState.value.email)
                assertFalse(uiState.value.isGuest)
                assertFalse(uiState.value.hasPassword)
                assertTrue(uiState.value.googleLinked)
                assertTrue(uiState.value.useGoogleReauthForDelete)
                assertEquals("paid", uiState.value.plan)
                assertNull(uiState.value.googleBrowserState)
                assertEquals("sess_google_123", client.sessionToken)
            } finally {
                scope.cancel()
            }
        }
    }

    @Test
    fun googleGuestUpgradeDeleteAndCancelWorkEndToEnd() = runBlocking {
        val capturedPort = AtomicInteger(0)
        val capturedState = AtomicReference("")
        val deleteShouldMatch = AtomicReference(false)

        LocalFakeControlServer().use { srv ->
            srv.handle("/v1/sessions/google/desktop/start") { exchange ->
                val body = exchange.requestBody.bufferedReader().readText()
                val port = Regex(""""loopbackPort"\s*:\s*(\d+)""").find(body)?.groupValues?.get(1)?.toInt() ?: 0
                capturedPort.set(port)
                capturedState.set(DesktopHttpClient.extractJsonString(body, "clientState").orEmpty())
                val authHeader = exchange.requestHeaders.getFirst("Authorization")
                if (!authHeader.isNullOrBlank()) {
                    200 to """{"authorizeUrl":"https://accounts.google.com/o/oauth2/v2/auth?state=srv_auth","expiresAt":1900000000000}"""
                } else {
                    401 to """{"error":"unauthorized"}"""
                }
            }
            srv.handle("/v1/sessions/google/desktop/complete") { exchange ->
                val body = exchange.requestBody.bufferedReader().readText()
                val handoff = DesktopHttpClient.extractJsonString(body, "handoffCode").orEmpty()
                when {
                    handoff.startsWith("upgrade_") -> 200 to """{"token":"guest_sess_1","account":{"id":"acc_g","email":"upgraded@gmail.com","plan":"free","isGuest":false,"hasPassword":false,"googleLinked":true}}"""
                    handoff.startsWith("delete_") && deleteShouldMatch.get() -> 200 to """{"ok":true}"""
                    else -> 401 to """{"error":"invalid_credentials"}"""
                }
            }
            srv.start()

            val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
            try {
                val settingsStore = DesktopTestFixtures.createSettingsStore().apply {
                    sessionToken = "guest_sess_1"
                    isGuest = true
                    hasPassword = false
                    googleLinked = false
                    plan = "free"
                }
                val client = DesktopTestFixtures.createTestVpnClient(
                    apiBase = srv.baseUrl,
                    settingsStore = settingsStore,
                )
                val uiState = MutableStateFlow(
                    DesktopAppUiState(
                        screen = DesktopScreen.SETTINGS,
                        isGuest = true,
                        hasPassword = false,
                        googleLinked = false,
                    ),
                )
                val upgradeModal = MutableStateFlow(true)
                val coordinator = DesktopAuthCoordinator(
                    client = client,
                    uiState = uiState,
                    showUpgradeGuestModalFlag = upgradeModal,
                    scope = scope,
                    ioDispatcher = Dispatchers.IO,
                    onEnterHome = {},
                    onDisconnectForAuthReset = { 0L },
                )

                // 1. Cancel waiting flow cleanly
                coordinator.upgradeGuestWithGoogle()
                DesktopTestFixtures.awaitCondition { uiState.value.upgradeGoogleState?.authorizeUrl != null }
                coordinator.cancelGoogleBrowserFlow()
                assertNull(uiState.value.googleBrowserState)
                assertNull(uiState.value.upgradeAccountError)

                // 2. Complete guest upgrade with Google
                coordinator.upgradeGuestWithGoogle()
                DesktopTestFixtures.awaitCondition { uiState.value.upgradeGoogleState?.authorizeUrl != null }
                val (upStatus, _) = httpGet(
                    "http://127.0.0.1:${capturedPort.get()}/callback?state=${capturedState.get()}&code=upgrade_ok",
                )
                assertEquals(200, upStatus)
                DesktopTestFixtures.awaitCondition { !uiState.value.isGuest && uiState.value.email == "upgraded@gmail.com" }
                assertFalse(upgradeModal.value)
                assertTrue(uiState.value.useGoogleReauthForDelete)
                assertEquals("settings_upgrade_google_success", uiState.value.settingsBannerMessage)

                // 3. Delete with mismatched Google account preserves session and sets mismatch error
                deleteShouldMatch.set(false)
                coordinator.deleteAccountWithGoogle()
                DesktopTestFixtures.awaitCondition { uiState.value.deleteGoogleState?.authorizeUrl != null }
                httpGet("http://127.0.0.1:${capturedPort.get()}/callback?state=${capturedState.get()}&code=delete_mismatch")
                DesktopTestFixtures.awaitCondition { uiState.value.deleteAccountError == "settings_delete_error_google_mismatch" }
                assertEquals("guest_sess_1", client.sessionToken)

                // 4. Delete with matching Google account resets to AUTH and clears session
                deleteShouldMatch.set(true)
                coordinator.deleteAccountWithGoogle()
                DesktopTestFixtures.awaitCondition { uiState.value.deleteGoogleState?.authorizeUrl != null }
                httpGet("http://127.0.0.1:${capturedPort.get()}/callback?state=${capturedState.get()}&code=delete_match")
                DesktopTestFixtures.awaitCondition { uiState.value.screen == DesktopScreen.AUTH && client.sessionToken == null }
                assertEquals("", uiState.value.email)
                assertFalse(uiState.value.googleLinked)
            } finally {
                scope.cancel()
            }
        }
    }

    @Test
    fun cancelledGoogleAttemptDoesNotClearTheNextAttempt() = runBlocking {
        val first = HoldingLoopbackListener()
        val second = IdleLoopbackListener()
        val created = AtomicInteger(0)
        LocalFakeControlServer().use { srv ->
            val starts = AtomicInteger(0)
            srv.handle("/v1/sessions/google/desktop/start") {
                val n = starts.incrementAndGet()
                200 to """{"authorizeUrl":"https://accounts.google.com/o/oauth2/v2/auth?state=attempt-$n","expiresAt":1900000000000}"""
            }
            srv.start()

            val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
            try {
                val settingsStore = DesktopTestFixtures.createSettingsStore().apply {
                    sessionToken = "guest_sess_1"
                }
                val client = DesktopTestFixtures.createTestVpnClient(
                    apiBase = srv.baseUrl,
                    settingsStore = settingsStore,
                    googleLoopbackFactory = { _, _ -> if (created.incrementAndGet() == 1) first else second },
                )
                val uiState = MutableStateFlow(DesktopAppUiState(screen = DesktopScreen.SETTINGS, isGuest = true))
                val coordinator = DesktopAuthCoordinator(
                    client = client,
                    uiState = uiState,
                    showUpgradeGuestModalFlag = MutableStateFlow(true),
                    scope = scope,
                    ioDispatcher = Dispatchers.IO,
                    onEnterHome = {},
                    onDisconnectForAuthReset = { 0L },
                )

                coordinator.upgradeGuestWithGoogle()
                DesktopTestFixtures.awaitCondition {
                    first.reachedAwait.isCompleted &&
                        uiState.value.upgradeGoogleState?.authorizeUrl?.contains("attempt-1") == true
                }

                coordinator.cancelGoogleBrowserFlow()
                DesktopTestFixtures.awaitCondition { first.cancellationPaused.isCompleted }

                coordinator.upgradeGuestWithGoogle()
                DesktopTestFixtures.awaitCondition {
                    uiState.value.upgradeGoogleState?.authorizeUrl?.contains("attempt-2") == true
                }

                first.releaseCancellation.complete(Unit)
                DesktopTestFixtures.awaitCondition { first.finishedCleanup.isCompleted }
                assertEquals(
                    "https://accounts.google.com/o/oauth2/v2/auth?state=attempt-2",
                    uiState.value.upgradeGoogleState?.authorizeUrl,
                )
                assertNull(uiState.value.upgradeAccountError)
            } finally {
                scope.cancel()
            }
        }
    }

    @Test
    fun emailAuthGuestUpgradeLogoutAndDeleteAccountUpdateUiState() = runBlocking {
        LocalFakeControlServer().use { srv ->
            srv.handle("/v1/accounts/guest") {
                201 to """{"token":"guest_t","plan":"free"}"""
            }
            srv.handle("/v1/accounts/upgrade") {
                200 to """{"token":"reg_t","plan":"paid","hasPassword":true,"googleLinked":false}"""
            }
            srv.handle("/v1/sessions") { ex ->
                if (ex.requestMethod == "DELETE") 200 to """{"ok":true}"""
                else 200 to """{"token":"email_t","plan":"free","hasPassword":true,"googleLinked":false}"""
            }
            srv.handle("/v1/account") {
                200 to """{"ok":true}"""
            }
            srv.start()

            val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
            try {
                val client = DesktopTestFixtures.createTestVpnClient(
                    apiBase = srv.baseUrl,
                    tunnelDriver = RecordingDesktopTunnelDriver(),
                )
                val uiState = MutableStateFlow(DesktopAppUiState(screen = DesktopScreen.AUTH))
                val upgradeModal = MutableStateFlow(false)
                val homeEntries = AtomicInteger(0)
                val coordinator = DesktopAuthCoordinator(
                    client = client,
                    uiState = uiState,
                    showUpgradeGuestModalFlag = upgradeModal,
                    scope = scope,
                    ioDispatcher = Dispatchers.IO,
                    onEnterHome = { homeEntries.incrementAndGet() },
                    onDisconnectForAuthReset = { 0L },
                )

                coordinator.setAuthMode(DesktopAuthMode.CREATE_ACCOUNT)
                assertEquals(DesktopAuthMode.CREATE_ACCOUNT, uiState.value.authMode)

                coordinator.continueAsGuest()
                DesktopTestFixtures.awaitCondition { uiState.value.isGuest && homeEntries.get() == 1 }

                coordinator.promptUpgradeGuest()
                assertTrue(upgradeModal.value)
                coordinator.submitUpgradeGuest("alice@example.com", "strong-pass-10")
                DesktopTestFixtures.awaitCondition { !uiState.value.isGuest && uiState.value.email == "alice@example.com" }
                assertFalse(upgradeModal.value)

                coordinator.logout()
                DesktopTestFixtures.awaitCondition { uiState.value.screen == DesktopScreen.AUTH && client.sessionToken == null }

                coordinator.submitEmailAuth("alice@example.com", "strong-pass-10", DesktopAuthMode.SIGN_IN)
                DesktopTestFixtures.awaitCondition { homeEntries.get() == 2 && client.sessionToken == "email_t" }

                coordinator.deleteAccount("strong-pass-10")
                DesktopTestFixtures.awaitCondition { uiState.value.screen == DesktopScreen.AUTH && client.sessionToken == null }
                coordinator.clearDeleteAccountError()
                assertNull(uiState.value.deleteAccountError)
            } finally {
                scope.cancel()
            }
        }
    }
}

/**
 * Holds the cancelled attempt inside [awaitCallback] until the test has published the next
 * attempt's authorize URL. Models a loopback listener whose cancellation resumes late.
 */
private class HoldingLoopbackListener : DesktopOAuthLoopbackListener {
    val reachedAwait = CompletableDeferred<Unit>()
    val cancellationPaused = CompletableDeferred<Unit>()
    val releaseCancellation = CompletableDeferred<Unit>()
    val finishedCleanup = CompletableDeferred<Unit>()
    private val closes = AtomicInteger(0)
    private val gate = CompletableDeferred<DesktopGoogleCallbackOutcome>()

    override val port: Int = 9

    override suspend fun awaitCallback(timeoutMs: Long): DesktopGoogleCallbackOutcome {
        reachedAwait.complete(Unit)
        try {
            return gate.await()
        } catch (ce: CancellationException) {
            cancellationPaused.complete(Unit)
            withContext(NonCancellable) { releaseCancellation.await() }
            throw ce
        }
    }

    override fun close() {
        if (closes.incrementAndGet() >= 2) finishedCleanup.complete(Unit)
    }
}

private class IdleLoopbackListener : DesktopOAuthLoopbackListener {
    private val gate = CompletableDeferred<DesktopGoogleCallbackOutcome>()

    override val port: Int = 10

    override suspend fun awaitCallback(timeoutMs: Long): DesktopGoogleCallbackOutcome = gate.await()

    override fun close() {
        if (!gate.isCompleted) gate.cancel()
    }
}
