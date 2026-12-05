package dev.shuriko.vpn.desktop

import com.sun.net.httpserver.HttpServer
import dev.shuriko.vpn.connect.TargetOs
import dev.shuriko.vpn.desktop.app.model.DesktopAppUiState
import dev.shuriko.vpn.desktop.app.model.DesktopScreen
import dev.shuriko.vpn.desktop.core.DesktopVpnClient
import dev.shuriko.vpn.desktop.core.network.DesktopGooglePkce
import dev.shuriko.vpn.desktop.core.network.DesktopHttpClient
import dev.shuriko.vpn.desktop.core.platform.DesktopPreferencesStore
import dev.shuriko.vpn.desktop.core.platform.DesktopSystemBridge
import dev.shuriko.vpn.desktop.core.platform.DesktopTunnelDriver
import dev.shuriko.vpn.desktop.core.storage.DesktopSettingsStore
import dev.shuriko.vpn.desktop.feature.auth.logic.DesktopAuthCoordinator
import java.net.HttpURLConnection
import java.net.InetSocketAddress
import java.net.URI
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicReference
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.runBlocking

class DesktopGoogleAuthTest {

    private class InMemoryPreferencesStore : DesktopPreferencesStore {
        private val map = LinkedHashMap<String, String>()
        override fun getString(key: String, default: String?): String? = map[key] ?: default
        override fun putString(key: String, value: String) { map[key] = value }
        override fun getBoolean(key: String, default: Boolean): Boolean = map[key]?.toBooleanStrictOrNull() ?: default
        override fun putBoolean(key: String, value: Boolean) { map[key] = value.toString() }
        override fun getLong(key: String, default: Long): Long = map[key]?.toLongOrNull() ?: default
        override fun putLong(key: String, value: Long) { map[key] = value.toString() }
        override fun remove(key: String) { map.remove(key) }
    }

    private class RecordingSystemBridge : DesktopSystemBridge {
        override val hostOs: TargetOs = TargetOs.LINUX
        val openedUrls = CopyOnWriteArrayList<String>()
        val copiedTexts = CopyOnWriteArrayList<String>()
        override fun isSystemDarkTheme(): Boolean = true
        override fun openUrlInBrowser(url: String): Boolean {
            openedUrls += url
            return true
        }
        override fun copyToClipboard(text: String): Boolean {
            copiedTexts += text
            return true
        }
    }

    private class NoOpTunnelDriver : DesktopTunnelDriver {
        override val hostOs: TargetOs = TargetOs.LINUX
        override fun isWireGuardInstalled(): Boolean = true
        override fun isTunnelActive(): Boolean = false
        override fun start(configText: String): Boolean = true
        override fun reconfigure(configText: String): Boolean = true
        override fun stop(): Boolean = true
        override fun cleanupOrphanedTunnel(): Boolean = false
        override fun trafficTotals(): Pair<Long, Long>? = null
    }

    private suspend fun awaitCondition(timeoutMs: Long = 3_000L, predicate: () -> Boolean) {
        val deadline = System.currentTimeMillis() + timeoutMs
        while (System.currentTimeMillis() < deadline) {
            if (predicate()) return
            delay(15L)
        }
        assertTrue(predicate(), "Condition not met within ${timeoutMs}ms")
    }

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
        val lastStartBody = AtomicReference<String>("")
        val lastCompleteBody = AtomicReference<String>("")
        val capturedPort = AtomicInteger(0)
        val capturedClientState = AtomicReference<String>("")
        val capturedChallenge = AtomicReference<String>("")

        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/v1/sessions/google/desktop/start") { exchange ->
            val body = exchange.requestBody.bufferedReader().readText()
            lastStartBody.set(body)
            val port = Regex(""""loopbackPort"\s*:\s*(\d+)""").find(body)?.groupValues?.get(1)?.toInt() ?: 0
            capturedPort.set(port)
            capturedClientState.set(DesktopHttpClient.extractJsonString(body, "clientState").orEmpty())
            capturedChallenge.set(DesktopHttpClient.extractJsonString(body, "codeChallenge").orEmpty())
            val response = """{"authorizeUrl":"https://accounts.google.com/o/oauth2/v2/auth?state=srv_state_1","expiresAt":1900000000000}"""
            val bytes = response.toByteArray()
            exchange.sendResponseHeaders(200, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.createContext("/v1/sessions/google/desktop/complete") { exchange ->
            val body = exchange.requestBody.bufferedReader().readText()
            lastCompleteBody.set(body)
            val verifier = DesktopHttpClient.extractJsonString(body, "codeVerifier").orEmpty()
            val expectedChallenge = DesktopGooglePkce.sha256Base64Url(verifier)
            val status = if (expectedChallenge == capturedChallenge.get()) 201 else 401
            val response = if (status == 201) {
                """{"token":"sess_google_123","account":{"id":"acc_1","email":"alice@gmail.com","plan":"paid","isGuest":false,"hasPassword":false,"googleLinked":true}}"""
            } else {
                """{"error":"invalid_credentials"}"""
            }
            val bytes = response.toByteArray()
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()

        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
        try {
            val prefs = InMemoryPreferencesStore()
            val bridge = RecordingSystemBridge()
            val client = DesktopVpnClient(
                apiBase = "http://127.0.0.1:${server.address.port}",
                settingsStore = DesktopSettingsStore(prefs),
                tunnelDriver = NoOpTunnelDriver(),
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

            awaitCondition {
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

            awaitCondition { enteredHome.get() == 1 }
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
            server.stop(0)
        }
    }

    @Test
    fun googleGuestUpgradeDeleteAndCancelWorkEndToEnd() = runBlocking {
        val capturedPort = AtomicInteger(0)
        val capturedState = AtomicReference<String>("")
        val deleteShouldMatch = AtomicReference(false)

        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/v1/sessions/google/desktop/start") { exchange ->
            val body = exchange.requestBody.bufferedReader().readText()
            val port = Regex(""""loopbackPort"\s*:\s*(\d+)""").find(body)?.groupValues?.get(1)?.toInt() ?: 0
            capturedPort.set(port)
            capturedState.set(DesktopHttpClient.extractJsonString(body, "clientState").orEmpty())
            val authHeader = exchange.requestHeaders.getFirst("Authorization")
            val ok = !authHeader.isNullOrBlank()
            val status = if (ok) 200 else 401
            val response = if (ok) {
                """{"authorizeUrl":"https://accounts.google.com/o/oauth2/v2/auth?state=srv_auth","expiresAt":1900000000000}"""
            } else {
                """{"error":"unauthorized"}"""
            }
            val bytes = response.toByteArray()
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.createContext("/v1/sessions/google/desktop/complete") { exchange ->
            val body = exchange.requestBody.bufferedReader().readText()
            val handoff = DesktopHttpClient.extractJsonString(body, "handoffCode").orEmpty()
            val (status, response) = when {
                handoff.startsWith("upgrade_") -> 200 to """{"token":"guest_sess_1","account":{"id":"acc_g","email":"upgraded@gmail.com","plan":"free","isGuest":false,"hasPassword":false,"googleLinked":true}}"""
                handoff.startsWith("delete_") && deleteShouldMatch.get() -> 200 to """{"ok":true}"""
                else -> 401 to """{"error":"invalid_credentials"}"""
            }
            val bytes = response.toByteArray()
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()

        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
        try {
            val prefs = InMemoryPreferencesStore()
            val settingsStore = DesktopSettingsStore(prefs).apply {
                sessionToken = "guest_sess_1"
                isGuest = true
                hasPassword = false
                googleLinked = false
                plan = "free"
            }
            val client = DesktopVpnClient(
                apiBase = "http://127.0.0.1:${server.address.port}",
                settingsStore = settingsStore,
                tunnelDriver = NoOpTunnelDriver(),
                systemBridge = RecordingSystemBridge(),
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
            awaitCondition { uiState.value.upgradeGoogleState?.authorizeUrl != null }
            coordinator.cancelGoogleBrowserFlow()
            assertNull(uiState.value.googleBrowserState)
            assertNull(uiState.value.upgradeAccountError)

            // 2. Complete guest upgrade with Google
            coordinator.upgradeGuestWithGoogle()
            awaitCondition { uiState.value.upgradeGoogleState?.authorizeUrl != null }
            val (upStatus, _) = httpGet(
                "http://127.0.0.1:${capturedPort.get()}/callback?state=${capturedState.get()}&code=upgrade_ok",
            )
            assertEquals(200, upStatus)
            awaitCondition { !uiState.value.isGuest && uiState.value.email == "upgraded@gmail.com" }
            assertFalse(upgradeModal.value)
            assertTrue(uiState.value.useGoogleReauthForDelete)
            assertEquals("settings_upgrade_google_success", uiState.value.settingsBannerMessage)

            // 3. Delete with mismatched Google account preserves session and sets mismatch error
            deleteShouldMatch.set(false)
            coordinator.deleteAccountWithGoogle()
            awaitCondition { uiState.value.deleteGoogleState?.authorizeUrl != null }
            httpGet("http://127.0.0.1:${capturedPort.get()}/callback?state=${capturedState.get()}&code=delete_mismatch")
            awaitCondition { uiState.value.deleteAccountError == "settings_delete_error_google_mismatch" }
            assertEquals("guest_sess_1", client.sessionToken)

            // 4. Delete with matching Google account resets to AUTH and clears session
            deleteShouldMatch.set(true)
            coordinator.deleteAccountWithGoogle()
            awaitCondition { uiState.value.deleteGoogleState?.authorizeUrl != null }
            httpGet("http://127.0.0.1:${capturedPort.get()}/callback?state=${capturedState.get()}&code=delete_match")
            awaitCondition { uiState.value.screen == DesktopScreen.AUTH && client.sessionToken == null }
            assertEquals("", uiState.value.email)
            assertFalse(uiState.value.googleLinked)
        } finally {
            scope.cancel()
            server.stop(0)
        }
    }
}
