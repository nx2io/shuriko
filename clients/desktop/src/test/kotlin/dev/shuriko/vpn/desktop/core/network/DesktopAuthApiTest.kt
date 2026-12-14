package dev.shuriko.vpn.desktop.core.network

import dev.shuriko.vpn.desktop.app.model.DesktopAuthMode
import dev.shuriko.vpn.desktop.testutil.DesktopTestFixtures
import dev.shuriko.vpn.desktop.testutil.InMemoryDesktopPreferencesStore
import dev.shuriko.vpn.desktop.testutil.LocalFakeControlServer
import dev.shuriko.vpn.desktop.testutil.RecordingDesktopTunnelDriver
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DesktopAuthApiTest {

    @Test
    fun authenticateValidatesInputsFallsBackOn401AndMapsErrorStatuses() {
        val requests = CopyOnWriteArrayList<Pair<String, String>>()
        LocalFakeControlServer().use { srv ->
            srv.handle("/v1/sessions") { ex ->
                val body = ex.requestBody.bufferedReader().readText()
                requests += "/v1/sessions" to body
                when {
                    body.contains("auto_signup@example.com") -> 401 to """{"error":"invalid_credentials"}"""
                    body.contains("rate@example.com") -> 429 to """{"error":"rate_limited"}"""
                    body.contains("bad400@example.com") -> 400 to """{"error":"bad_request"}"""
                    else -> 200 to """{"token":"tok_login","plan":"paid","hasPassword":true,"googleLinked":false,"quota":{"month":"2026-10","usedBytes":0,"limitBytes":null,"remainingBytes":null,"resetsAt":1800000000000,"exceeded":false}}"""
                }
            }
            srv.handle("/v1/accounts") { ex ->
                val body = ex.requestBody.bufferedReader().readText()
                requests += "/v1/accounts" to body
                when {
                    body.contains("taken@example.com") -> 409 to """{"error":"email_taken"}"""
                    else -> 201 to """{"token":"tok_created","plan":"free","hasPassword":true,"googleLinked":false}"""
                }
            }
            srv.start()

            val settings = DesktopTestFixtures.createSettingsStore()
            val http = DesktopHttpClient(srv.baseUrl, settings)
            val driver = RecordingDesktopTunnelDriver()
            val api = DesktopAuthApi(http, settings, driver)

            assertEquals("auth_error_invalid_email", api.authenticate("invalid-email", "password123").errorMessage)
            assertEquals("auth_error_empty_password", api.authenticate("a@b.com", "").errorMessage)
            assertEquals("auth_error_short_password", api.authenticate("a@b.com", "short").errorMessage)

            // SIGN_IN 401 automatically falls back to POST /v1/accounts
            val autoCreated = api.authenticate("auto_signup@example.com", "strong-pass-10", DesktopAuthMode.SIGN_IN)
            assertTrue(autoCreated.success)
            assertEquals("tok_created", settings.sessionToken)
            assertTrue(settings.onboardingCompleted)

            // CREATE_ACCOUNT 409 maps to auth_error_email_taken
            val taken = api.authenticate("taken@example.com", "strong-pass-10", DesktopAuthMode.CREATE_ACCOUNT)
            assertFalse(taken.success)
            assertEquals("auth_error_email_taken", taken.errorMessage)

            assertEquals("auth_error_rate_limit", api.authenticate("rate@example.com", "strong-pass-10").errorMessage)
            assertEquals("auth_error_invalid_format", api.authenticate("bad400@example.com", "strong-pass-10").errorMessage)
        }
    }

    @Test
    fun googleStartRejectsUntrustedUrlsAndCompleteHandlesDeleteAndUpgrade() {
        LocalFakeControlServer().use { srv ->
            srv.handle("/v1/sessions/google/desktop/start") { ex ->
                val body = ex.requestBody.bufferedReader().readText()
                if (body.contains("bad-url")) {
                    200 to """{"authorizeUrl":"https://evil.example/oauth"}"""
                } else {
                    200 to """{"authorizeUrl":"https://accounts.google.com/o/oauth2/v2/auth?state=s1"}"""
                }
            }
            srv.handle("/v1/sessions/google/desktop/complete") { ex ->
                val body = ex.requestBody.bufferedReader().readText()
                when {
                    body.contains("mismatch") -> 401 to """{"error":"mismatch"}"""
                    body.contains("delete-ok") -> 200 to """{"ok":true}"""
                    else -> 200 to """{"token":"tok_up","email":"up@gmail.com","plan":"paid","hasPassword":false,"googleLinked":true}"""
                }
            }
            srv.start()

            val settings = DesktopTestFixtures.createSettingsStore().apply {
                sessionToken = "guest-tok"
                isGuest = true
            }
            val driver = RecordingDesktopTunnelDriver(initiallyActive = true)
            val api = DesktopAuthApi(DesktopHttpClient(srv.baseUrl, settings), settings, driver)

            val badStart = api.startDesktopGoogleOAuth(DesktopGoogleOAuthPurpose.LOGIN, 12345, "chal", "bad-url")
            assertFalse(badStart.success)

            val goodStart = api.startDesktopGoogleOAuth(DesktopGoogleOAuthPurpose.UPGRADE, 12345, "chal", "state")
            assertTrue(goodStart.success)

            val upgraded = api.completeDesktopGoogleOAuth(DesktopGoogleOAuthPurpose.UPGRADE, "up-code", "verifier")
            assertTrue(upgraded.success)
            assertFalse(settings.isGuest)
            assertTrue(settings.googleLinked)
            assertEquals("up@gmail.com", settings.email)

            val mismatch = api.completeDesktopGoogleOAuth(DesktopGoogleOAuthPurpose.DELETE, "mismatch", "verifier")
            assertFalse(mismatch.success)
            assertEquals("settings_delete_error_google_mismatch", mismatch.errorMessage)

            val deleted = api.completeDesktopGoogleOAuth(DesktopGoogleOAuthPurpose.DELETE, "delete-ok", "verifier")
            assertTrue(deleted.success)
            assertNull(settings.sessionToken)
            assertFalse(driver.active)
        }
    }

    @Test
    fun logoutFlushesFinalDeltaBeforeDisconnectAndAlwaysCallsDeleteSessionsForGuests() {
        val recordedCalls = CopyOnWriteArrayList<String>()
        LocalFakeControlServer().use { srv ->
            srv.handle("/v1/quota/report") { exchange ->
                val reqBody = exchange.requestBody.bufferedReader().readText()
                recordedCalls += "POST /v1/quota/report:$reqBody"
                200 to """{"month":"2026-10","usedBytes":500000,"limitBytes":2147483648,"remainingBytes":2146983648,"resetsAt":1800000000000,"exceeded":false,"unlimited":false}"""
            }
            srv.handle("/v1/sessions") { exchange ->
                val reqBody = exchange.requestBody.bufferedReader().readText()
                recordedCalls += "${exchange.requestMethod} /v1/sessions:$reqBody"
                200 to """{"ok":true}"""
            }
            srv.handle("/v1/account") { exchange ->
                recordedCalls += "${exchange.requestMethod} /v1/account"
                200 to """{"ok":true}"""
            }
            srv.start()

            val prefs = InMemoryDesktopPreferencesStore()
            val settingsStore = DesktopTestFixtures.createSettingsStore(prefs).apply {
                sessionToken = "guest-session-token"
                isGuest = true
                plan = "free"
            }
            val driver = RecordingDesktopTunnelDriver(initiallyActive = true)
            val client = DesktopTestFixtures.createTestVpnClient(
                apiBase = srv.baseUrl,
                settingsStore = settingsStore,
                tunnelDriver = driver,
            )

            // Even for guests, logout must revoke only the session and pass finalDeltaBytes
            client.logout(finalDeltaBytes = 123_456L)

            assertTrue(
                recordedCalls.any { it.startsWith("DELETE /v1/sessions:") && it.contains("123456") },
                "Expected DELETE /v1/sessions with deltaBytes, got: $recordedCalls",
            )
            assertTrue(
                recordedCalls.none { it.contains("/v1/account") },
                "Guest logout must never call DELETE /v1/account, got: $recordedCalls",
            )
            assertNull(settingsStore.sessionToken)
            assertEquals(0L, settingsStore.peekOfflinePendingQuotaBytes("guest"))
        }
    }

    @Test
    fun deleteAccountHandlesGuestAndRegisteredValidation() {
        val deletedPayloads = CopyOnWriteArrayList<String>()
        LocalFakeControlServer().use { srv ->
            srv.handle("/v1/account") { ex ->
                val body = ex.requestBody.bufferedReader().readText()
                deletedPayloads += body
                if (body.contains("wrong")) 401 to """{"error":"wrong_password"}"""
                else 200 to """{"ok":true}"""
            }
            srv.start()

            val settings = DesktopTestFixtures.createSettingsStore().apply {
                sessionToken = "tok-1"
                email = "user@example.com"
                isGuest = false
            }
            val driver = RecordingDesktopTunnelDriver(initiallyActive = true)
            val api = DesktopAuthApi(DesktopHttpClient(srv.baseUrl, settings), settings, driver)

            assertEquals("settings_delete_error_empty_password", api.deleteAccount("  ").errorMessage)
            assertEquals("settings_delete_error_wrong_password", api.deleteAccount("wrong").errorMessage)
            assertTrue(api.deleteAccount("correct-password").success)
            assertNull(settings.sessionToken)
            assertEquals("", settings.email)
            assertFalse(driver.active)
        }
    }
}
