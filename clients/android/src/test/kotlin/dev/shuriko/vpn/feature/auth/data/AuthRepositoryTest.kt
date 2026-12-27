package dev.shuriko.vpn.feature.auth.data

import dev.shuriko.vpn.core.network.HeldToken
import dev.shuriko.vpn.core.storage.VpnPreferencesStore
import dev.shuriko.vpn.testutil.AndroidTestFixtures.createFakeContext
import dev.shuriko.vpn.testutil.AndroidTestFixtures.createPreferencesStore
import dev.shuriko.vpn.testutil.FakeControlApiServer
import kotlinx.coroutines.runBlocking
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class AuthRepositoryTest {

    @Test
    fun authSessionPayloadDefaultsMatchAccountType() {
        val emailAccount = AuthSessionPayload(
            token = "tok-email",
            plan = "free",
            isGuest = false,
            email = "user@example.com",
        )
        assertTrue(emailAccount.hasPassword)
        assertFalse(emailAccount.googleLinked)

        val guestAccount = AuthSessionPayload(
            token = "tok-guest",
            plan = "free",
            isGuest = true,
        )
        assertFalse(guestAccount.hasPassword)
        assertFalse(guestAccount.googleLinked)
        assertEquals("", guestAccount.email)

        val googleOnlyAccount = AuthSessionPayload(
            token = "tok-google",
            plan = "free",
            isGuest = false,
            email = "google@example.com",
            hasPassword = false,
            googleLinked = true,
        )
        assertFalse(googleOnlyAccount.hasPassword)
        assertTrue(googleOnlyAccount.googleLinked)
    }

    @Test
    fun signInOrRegisterFallsBackFrom401LoginToAccountCreationAndPersistsSession() = runBlocking {
        FakeControlApiServer { req ->
            when (req.path) {
                "/v1/sessions" -> 401 to """{"error":"invalid_credentials"}"""
                "/v1/accounts" -> 201 to """
                    {
                      "token": "tok-new",
                      "account": {"plan": "free", "isGuest": false, "email": "new@example.com", "hasPassword": true, "googleLinked": false},
                      "quota": {"month": "2026-04", "usedBytes": 0, "limitBytes": 5368709120, "exceeded": false, "resetsAtMs": 1777593600000}
                    }
                """.trimIndent()
                else -> 404 to "{}"
            }
        }.use { server ->
            val api = server.createControlApi()
            val prefs = createPreferencesStore()
            val repo = AuthRepository(api, prefs)

            val result = repo.signInOrRegister("new@example.com", "strong-pass-123")
            assertTrue(result is AuthCallResult.Success)
            assertEquals("tok-new", result.payload.token)
            assertEquals("tok-new", api.session)
            assertEquals("tok-new", prefs.sessionToken)
            assertEquals("new@example.com", prefs.sessionAccountKey)
            assertFalse(prefs.isGuest)
        }
    }

    @Test
    fun googleSignInAndGuestCreationAndAccountUpgradesWorkAgainstApi() = runBlocking {
        FakeControlApiServer { req ->
            when (req.path) {
                "/v1/sessions/google" -> 200 to """
                    {"token":"tok-goog","account":{"plan":"paid","isGuest":false,"email":"g@example.com","hasPassword":false,"googleLinked":true}}
                """.trimIndent()
                "/v1/accounts/guest" -> 201 to """
                    {"token":"tok-guest","account":{"plan":"free","isGuest":true,"hasPassword":false,"googleLinked":false}}
                """.trimIndent()
                "/v1/accounts/upgrade" -> 200 to """
                    {"token":"tok-upgraded","account":{"plan":"free","isGuest":false,"email":"up@example.com","hasPassword":true,"googleLinked":false}}
                """.trimIndent()
                "/v1/accounts/upgrade/google" -> 200 to """
                    {"token":"tok-up-g","account":{"plan":"paid","isGuest":false,"email":"ug@example.com","hasPassword":false,"googleLinked":true}}
                """.trimIndent()
                else -> 400 to """{"error":"bad"}"""
            }
        }.use { server ->
            val api = server.createControlApi().apply { deviceId = "hashed-dev-1" }
            val prefs = createPreferencesStore()
            val repo = AuthRepository(api, prefs)

            val guest = repo.continueAsGuest()
            assertTrue(guest is AuthCallResult.Success)
            assertTrue(prefs.isGuest)
            assertEquals(VpnPreferencesStore.GUEST_ACCOUNT_KEY, prefs.sessionAccountKey)

            val upgraded = repo.upgradeGuestAccount("up@example.com", "password1234", "free")
            assertTrue(upgraded is AuthCallResult.Success)
            assertFalse(prefs.isGuest)
            assertEquals("tok-upgraded", prefs.sessionToken)

            val googleUp = repo.upgradeGuestAccountWithGoogle("id-tok-1", "free")
            assertTrue(googleUp is AuthCallResult.Success)
            assertTrue(prefs.googleLinked)

            val googleLogin = repo.signInWithGoogle("id-tok-2")
            assertTrue(googleLogin is AuthCallResult.Success)
            assertEquals("paid", googleLogin.payload.plan)
        }
    }

    @Test
    fun logoutAndDeleteAccountFlushQuotaDisconnectTunnelAndClearLocalState() = runBlocking {
        FakeControlApiServer { req ->
            when (req.path) {
                "/v1/quota/report" -> 200 to """{"month":"2026-04","usedBytes":500,"limitBytes":5368709120,"exceeded":false}"""
                "/v1/sessions" -> 200 to "{}"
                "/v1/account" -> 200 to "{}"
                else -> 404 to "{}"
            }
        }.use { server ->
            val api = server.createControlApi().apply { session = "sess-live" }
            val prefs = createPreferencesStore(createFakeContext())
            prefs.saveSession("sess-live", isGuest = false, accountKey = "u@example.com")
            val held = HeldToken("p", "s", "i", "wg", 9_999_999L)
            val repo = AuthRepository(api, prefs)

            var disconnected = false
            var clearedCallback = false
            repo.logout(
                wasGuest = false,
                held = held,
                revenueCatBilling = null,
                onClearHeldToken = { clearedCallback = true },
                pendingQuotaDeltaBytes = 500L,
                accountEmail = "u@example.com",
                onDisconnectTunnel = { disconnected = true },
            )
            assertTrue(disconnected)
            assertTrue(clearedCallback)
            assertNull(api.session)
            assertNull(prefs.sessionToken)
            assertNull(held.prepared)

            // Re-establish session and delete account
            api.session = "sess-2"
            prefs.saveSession("sess-2", isGuest = false, accountKey = "u@example.com")
            var deleteDisconnected = false
            val deleteStatus = repo.deleteAccount(
                isGuest = false,
                password = "my-password",
                held = held,
                revenueCatBilling = null,
                accountEmail = "u@example.com",
                onDisconnectTunnel = { deleteDisconnected = true },
            )
            assertEquals(200, deleteStatus)
            assertTrue(deleteDisconnected)
            assertNull(api.session)
            assertNull(prefs.sessionToken)
        }
    }

    @Test
    fun renewGuestOrClearOn401RenewsGuestAndClearsRegisteredAccount() {
        FakeControlApiServer { req ->
            if (req.path == "/v1/accounts/guest") {
                201 to """{"token":"renewed-guest","account":{"plan":"free","isGuest":true}}"""
            } else {
                404 to "{}"
            }
        }.use { server ->
            val api = server.createControlApi().apply {
                session = "expired-guest"
                deviceId = "dev-1"
            }
            val prefs = createPreferencesStore()
            prefs.saveSession("expired-guest", isGuest = true)
            val held = HeldToken("old-p", "old-s", "old-i", "wg-priv", 1234L)
            val repo = AuthRepository(api, prefs)

            var resetCalled = false
            val renewed = repo.renewGuestOrClearOn401(
                isGuestHint = true,
                held = held,
                onHeldTokenReset = { resetCalled = true },
            )
            assertNotNull(renewed)
            assertEquals("renewed-guest", api.session)
            assertTrue(resetCalled)
            assertNull(held.prepared)
            assertEquals("wg-priv", held.wgPrivate)

            prefs.saveSession("expired-user", isGuest = false)
            api.session = "expired-user"
            val nonGuest = repo.renewGuestOrClearOn401(
                isGuestHint = false,
                held = held,
                onHeldTokenReset = {},
            )
            assertNull(nonGuest)
            assertNull(api.session)
            assertNull(prefs.sessionToken)
        }
    }
}
