package dev.shuriko.vpn.auth

import dev.shuriko.vpn.app.model.AppUiState
import dev.shuriko.vpn.core.auth.GoogleSignInHelper
import dev.shuriko.vpn.feature.auth.data.AuthSessionPayload
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class AuthGoogleStateTest {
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
    fun appUiStateStartsWithGoogleLoadingFlagsCleared() {
        val state = AppUiState()
        assertFalse(state.googleAuthLoading)
        assertFalse(state.upgradeGoogleLoading)
        assertTrue(state.hasPassword)
        assertFalse(state.googleLinked)
    }

    @Test
    fun classifiesUserCancellationVsPlayServicesConfigurationErrors() {
        assertFalse(GoogleSignInHelper.isTechnicalCancellationError(null))
        assertFalse(GoogleSignInHelper.isTechnicalCancellationError("activity is cancelled by the user."))

        assertTrue(GoogleSignInHelper.isTechnicalCancellationError("[16] Account reauth failed."))
        assertTrue(GoogleSignInHelper.isTechnicalCancellationError("[28444] Developer console is not set up correctly."))
        assertTrue(GoogleSignInHelper.isTechnicalCancellationError("10: DEVELOPER_ERROR"))
        assertTrue(GoogleSignInHelper.isTechnicalCancellationError("Caller has been temporarily blocked due to too many canceled sign-in prompts"))

        val oneTapNoMatch = "During begin sign in, failure response from one tap: 16: [28433] Cannot find a matching credential."
        assertFalse(GoogleSignInHelper.isTechnicalCancellationError(oneTapNoMatch))
        assertFalse(GoogleSignInHelper.isConfigurationError(oneTapNoMatch))

        assertTrue(GoogleSignInHelper.isConfigurationError("[28444] Developer console is not set up correctly."))
        assertTrue(GoogleSignInHelper.isConfigurationError("10: DEVELOPER_ERROR"))
        assertFalse(GoogleSignInHelper.isConfigurationError("16: [28436] Caller has been temporarily blocked"))
        assertTrue(GoogleSignInHelper.isOneTapCooldownError("16: [28436] Caller has been temporarily blocked"))
    }

    @Test
    fun formatsFailureDetailCleanly() {
        assertEquals(
            "GetCredentialCustomException: [16] Account reauth failed.",
            GoogleSignInHelper.formatFailureDetail("GetCredentialCustomException", "  [16] Account\nreauth   failed. "),
        )
        assertEquals(
            "NoCredentialException",
            GoogleSignInHelper.formatFailureDetail("NoCredentialException", null),
        )
    }

    @Test
    fun formatsSha1FingerprintInUppercaseColonSeparatedHex() {
        val sample = byteArrayOf(0x0A, 0x1B, 0xFF.toByte(), 0x00, 0x42)
        assertEquals("0A:1B:FF:00:42", GoogleSignInHelper.formatSha1Hex(sample))
    }
}
