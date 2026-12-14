package dev.shuriko.vpn.core.auth

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class GoogleSignInHelperTest {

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
    fun detectsAdditionalConfigurationAndCooldownMarkersCaseInsensitively() {
        assertFalse(GoogleSignInHelper.isConfigurationError(null))
        assertFalse(GoogleSignInHelper.isConfigurationError("   "))
        assertTrue(GoogleSignInHelper.isConfigurationError("SHA-1 mismatch"))
        assertTrue(GoogleSignInHelper.isConfigurationError("Invalid Client ID"))
        assertTrue(GoogleSignInHelper.isConfigurationError("App is misconfigured"))

        assertFalse(GoogleSignInHelper.isOneTapCooldownError(null))
        assertTrue(GoogleSignInHelper.isOneTapCooldownError("Error 28436"))
        assertFalse(GoogleSignInHelper.isOneTapCooldownError("user canceled"))
    }

    @Test
    fun formatsFailureDetailCleanlyAndTruncatesLongMessages() {
        assertEquals(
            "GetCredentialCustomException: [16] Account reauth failed.",
            GoogleSignInHelper.formatFailureDetail("GetCredentialCustomException", "  [16] Account\nreauth   failed. "),
        )
        assertEquals(
            "NoCredentialException",
            GoogleSignInHelper.formatFailureDetail("NoCredentialException", null),
        )
        assertEquals(
            "NoCredentialException",
            GoogleSignInHelper.formatFailureDetail("NoCredentialException", "   "),
        )
        val longDetail = GoogleSignInHelper.formatFailureDetail("Err", "a".repeat(200))
        assertEquals("Err: " + "a".repeat(140), longDetail)
    }

    @Test
    fun formatsSha1FingerprintInUppercaseColonSeparatedHex() {
        val sample = byteArrayOf(0x0A, 0x1B, 0xFF.toByte(), 0x00, 0x42)
        assertEquals("0A:1B:FF:00:42", GoogleSignInHelper.formatSha1Hex(sample))
    }
}
