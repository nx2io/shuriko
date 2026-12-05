package dev.shuriko.vpn.desktop.core.network

import dev.shuriko.vpn.connect.StripeBillingParser
import dev.shuriko.vpn.desktop.app.model.DesktopAuthMode
import dev.shuriko.vpn.desktop.app.model.DesktopAuthResult
import dev.shuriko.vpn.desktop.core.network.DesktopHttpClient.Companion.escapeJson
import dev.shuriko.vpn.desktop.core.network.DesktopHttpClient.Companion.extractJsonBoolean
import dev.shuriko.vpn.desktop.core.network.DesktopHttpClient.Companion.extractJsonString
import dev.shuriko.vpn.desktop.core.platform.DesktopTunnelDriver
import dev.shuriko.vpn.desktop.core.storage.DesktopSettingsStore
import java.net.URI
import java.util.Locale

data class DesktopGoogleOAuthStartResult(
    val success: Boolean,
    val authorizeUrl: String? = null,
    val errorMessage: String? = null,
)

/**
 * Account & session API client: email sign-in/sign-up, backend-brokered browser Google Sign-In,
 * guest onboarding, guest upgrade (email or Google), logout, and permanent account deletion.
 */
class DesktopAuthApi(
    private val http: DesktopHttpClient,
    private val settingsStore: DesktopSettingsStore,
    private val tunnelDriver: DesktopTunnelDriver,
) {
    fun authenticate(
        rawEmail: String,
        password: String,
        mode: DesktopAuthMode = DesktopAuthMode.SIGN_IN,
    ): DesktopAuthResult {
        val trimmed = rawEmail.trim()
        if (trimmed.isBlank() || !trimmed.contains("@")) {
            return DesktopAuthResult(false, errorMessage = "auth_error_invalid_email")
        }
        if (password.isBlank()) {
            return DesktopAuthResult(false, errorMessage = "auth_error_empty_password")
        }
        if (password.length < 10) {
            return DesktopAuthResult(false, errorMessage = "auth_error_short_password")
        }
        val escapedEmail = escapeJson(trimmed)
        val escapedPass = escapeJson(password)
        val body = """{"email":"$escapedEmail","password":"$escapedPass"}"""
        val finalRes = when (mode) {
            DesktopAuthMode.SIGN_IN -> {
                val loginRes = http.post("/v1/sessions", body)
                if (loginRes.status == 401) http.post("/v1/accounts", body) else loginRes
            }
            DesktopAuthMode.CREATE_ACCOUNT -> http.post("/v1/accounts", body)
        }
        if (finalRes.status == 200 || finalRes.status == 201) {
            val token = extractJsonString(finalRes.body, "token")
            val nextPlan = extractJsonString(finalRes.body, "plan") ?: "free"
            val nextHasPassword = extractJsonBoolean(finalRes.body, "hasPassword") ?: true
            val nextGoogleLinked = extractJsonBoolean(finalRes.body, "googleLinked") ?: false
            if (token != null) {
                settingsStore.sessionToken = token
                settingsStore.email = trimmed
                settingsStore.isGuest = false
                settingsStore.hasPassword = nextHasPassword
                settingsStore.googleLinked = nextGoogleLinked
                settingsStore.plan = if (nextPlan == "paid") "paid" else "free"
                settingsStore.onboardingCompleted = true
                val quota = StripeBillingParser.parseQuotaSnapshot(finalRes.body)
                return DesktopAuthResult(
                    success = true,
                    plan = settingsStore.plan,
                    quota = quota,
                    hasPassword = nextHasPassword,
                    googleLinked = nextGoogleLinked,
                )
            }
        }
        val errKey = when (finalRes.status) {
            0 -> "auth_error_server_unreachable"
            400 -> "auth_error_invalid_format"
            401 -> "auth_error_invalid_credentials"
            409 -> "auth_error_email_taken"
            429 -> "auth_error_rate_limit"
            else -> "auth_error_connection_failed"
        }
        return DesktopAuthResult(false, errorMessage = errKey)
    }

    fun startDesktopGoogleOAuth(
        purpose: DesktopGoogleOAuthPurpose,
        loopbackPort: Int,
        codeChallenge: String,
        clientState: String,
    ): DesktopGoogleOAuthStartResult {
        val body = """{"purpose":"${purpose.apiValue}","loopbackPort":$loopbackPort,"codeChallenge":"${escapeJson(codeChallenge)}","clientState":"${escapeJson(clientState)}"}"""
        val includeAuth = purpose != DesktopGoogleOAuthPurpose.LOGIN
        val res = http.post("/v1/sessions/google/desktop/start", body, includeAuth = includeAuth)
        if (res.status == 200) {
            val authorizeUrl = extractJsonString(res.body, "authorizeUrl")
            if (isTrustedGoogleAuthorizeUrl(authorizeUrl)) {
                return DesktopGoogleOAuthStartResult(success = true, authorizeUrl = authorizeUrl)
            }
        }
        val errKey = when (res.status) {
            0 -> "auth_error_server_unreachable"
            401 -> "auth_error_session_expired"
            409 -> "auth_error_google_account_taken"
            429 -> "auth_error_rate_limit"
            503 -> "auth_error_google_unavailable"
            else -> "auth_error_google_failed"
        }
        return DesktopGoogleOAuthStartResult(success = false, errorMessage = errKey)
    }

    fun completeDesktopGoogleOAuth(
        purpose: DesktopGoogleOAuthPurpose,
        handoffCode: String,
        codeVerifier: String,
    ): DesktopAuthResult {
        val body = """{"handoffCode":"${escapeJson(handoffCode)}","codeVerifier":"${escapeJson(codeVerifier)}"}"""
        val includeAuth = purpose != DesktopGoogleOAuthPurpose.LOGIN
        val accountKeyBeforeDelete = settingsStore.currentAccountKey()
        val res = http.post("/v1/sessions/google/desktop/complete", body, includeAuth = includeAuth)

        if (purpose == DesktopGoogleOAuthPurpose.DELETE) {
            if (res.status == 200) {
                tunnelDriver.stop()
                settingsStore.clearOfflinePendingQuotaBytes(accountKeyBeforeDelete)
                settingsStore.sessionToken = null
                settingsStore.email = ""
                settingsStore.isGuest = false
                settingsStore.hasPassword = true
                settingsStore.googleLinked = false
                settingsStore.plan = "free"
                settingsStore.clearCachedToken()
                return DesktopAuthResult(success = true, hasPassword = true, googleLinked = false)
            }
            val errKey = when (res.status) {
                0 -> "auth_error_server_unreachable"
                401 -> "settings_delete_error_google_mismatch"
                429 -> "auth_error_rate_limit"
                503 -> "auth_error_google_unavailable"
                else -> "auth_error_google_failed"
            }
            return DesktopAuthResult(false, errorMessage = errKey)
        }

        if (res.status == 200 || res.status == 201) {
            val token = extractJsonString(res.body, "token")
            val resolvedEmail = extractJsonString(res.body, "email").orEmpty()
            val nextPlan = extractJsonString(res.body, "plan") ?: settingsStore.plan
            val nextHasPassword = extractJsonBoolean(res.body, "hasPassword") ?: false
            val nextGoogleLinked = extractJsonBoolean(res.body, "googleLinked") ?: true
            if (token != null || purpose == DesktopGoogleOAuthPurpose.UPGRADE) {
                if (token != null) {
                    settingsStore.sessionToken = token
                }
                if (resolvedEmail.isNotBlank()) {
                    settingsStore.email = resolvedEmail
                }
                settingsStore.isGuest = false
                settingsStore.hasPassword = nextHasPassword
                settingsStore.googleLinked = nextGoogleLinked
                settingsStore.plan = if (nextPlan == "paid") "paid" else "free"
                settingsStore.onboardingCompleted = true
                val quota = StripeBillingParser.parseQuotaSnapshot(res.body)
                return DesktopAuthResult(
                    success = true,
                    plan = settingsStore.plan,
                    quota = quota,
                    hasPassword = nextHasPassword,
                    googleLinked = nextGoogleLinked,
                )
            }
        }

        val errKey = when (res.status) {
            0 -> "auth_error_server_unreachable"
            401 -> "auth_error_google_failed"
            409 -> "auth_error_google_account_taken"
            429 -> "auth_error_rate_limit"
            503 -> "auth_error_google_unavailable"
            else -> "auth_error_google_failed"
        }
        return DesktopAuthResult(false, errorMessage = errKey)
    }

    fun continueAsGuest(): DesktopAuthResult {
        val body = """{"deviceId":"${escapeJson(settingsStore.deviceId)}"}"""
        val res = http.post("/v1/accounts/guest", body)
        if (res.status == 200 || res.status == 201) {
            val token = extractJsonString(res.body, "token")
            val nextPlan = extractJsonString(res.body, "plan") ?: "free"
            if (token != null) {
                settingsStore.sessionToken = token
                settingsStore.email = ""
                settingsStore.isGuest = true
                settingsStore.hasPassword = false
                settingsStore.googleLinked = false
                settingsStore.plan = if (nextPlan == "paid") "paid" else "free"
                settingsStore.onboardingCompleted = true
                val quota = StripeBillingParser.parseQuotaSnapshot(res.body)
                return DesktopAuthResult(
                    success = true,
                    plan = settingsStore.plan,
                    quota = quota,
                    hasPassword = false,
                    googleLinked = false,
                )
            }
        }
        val errKey = when (res.status) {
            0 -> "auth_error_server_unreachable"
            429 -> "auth_error_rate_limit"
            else -> "auth_error_connection_failed"
        }
        return DesktopAuthResult(false, errorMessage = errKey)
    }

    fun upgradeGuestAccount(rawEmail: String, password: String): DesktopAuthResult {
        val trimmed = rawEmail.trim()
        if (trimmed.isBlank() || !trimmed.contains("@")) {
            return DesktopAuthResult(false, errorMessage = "auth_error_invalid_email")
        }
        if (password.length < 10) {
            return DesktopAuthResult(false, errorMessage = "auth_error_short_password")
        }
        val escapedEmail = escapeJson(trimmed)
        val escapedPass = escapeJson(password)
        val body = """{"email":"$escapedEmail","password":"$escapedPass"}"""
        val res = http.post("/v1/accounts/upgrade", body)
        if (res.status == 200 || res.status == 201) {
            val token = extractJsonString(res.body, "token")
            val nextPlan = extractJsonString(res.body, "plan") ?: settingsStore.plan
            val nextHasPassword = extractJsonBoolean(res.body, "hasPassword") ?: true
            val nextGoogleLinked = extractJsonBoolean(res.body, "googleLinked") ?: false
            if (token != null) {
                settingsStore.sessionToken = token
            }
            settingsStore.email = trimmed
            settingsStore.isGuest = false
            settingsStore.hasPassword = nextHasPassword
            settingsStore.googleLinked = nextGoogleLinked
            settingsStore.plan = if (nextPlan == "paid") "paid" else "free"
            val quota = StripeBillingParser.parseQuotaSnapshot(res.body)
            return DesktopAuthResult(
                success = true,
                plan = settingsStore.plan,
                quota = quota,
                hasPassword = nextHasPassword,
                googleLinked = nextGoogleLinked,
            )
        }
        val errKey = when (res.status) {
            0 -> "auth_error_server_unreachable"
            400 -> "auth_error_invalid_format"
            409 -> "auth_error_email_taken"
            429 -> "auth_error_rate_limit"
            else -> "auth_error_connection_failed"
        }
        return DesktopAuthResult(false, errorMessage = errKey)
    }

    fun logout(finalDeltaBytes: Long = 0L) {
        val accountKey = settingsStore.currentAccountKey()
        val existingQueued = settingsStore.peekOfflinePendingQuotaBytes(accountKey)
        val totalRemaining = (finalDeltaBytes.coerceAtLeast(0L) + existingQueued).coerceAtLeast(0L)
        tunnelDriver.stop()
        // Always revoke only the active session token (never DELETE /v1/account for guests)
        // so server-side guest accounts and monthly device_quotas remain intact across logout.
        val body = if (totalRemaining > 0L) """{"deltaBytes":$totalRemaining}""" else null
        val res = runCatching { http.delete("/v1/sessions", body, includeAuth = true) }.getOrNull()
        if (totalRemaining > 0L) {
            if (res?.status == 200) {
                settingsStore.clearOfflinePendingQuotaBytes(accountKey)
            } else if (finalDeltaBytes > 0L) {
                settingsStore.addOfflinePendingQuotaBytes(accountKey, finalDeltaBytes)
            }
        }
        settingsStore.sessionToken = null
        settingsStore.isGuest = false
        settingsStore.hasPassword = true
        settingsStore.googleLinked = false
        settingsStore.clearCachedToken()
    }

    fun deleteAccount(password: String): DesktopAuthResult {
        if (!settingsStore.isGuest && password.isBlank()) {
            return DesktopAuthResult(false, errorMessage = "settings_delete_error_empty_password")
        }
        val wasGuest = settingsStore.isGuest
        val accountKey = settingsStore.currentAccountKey()
        tunnelDriver.stop()
        val body = if (wasGuest) {
            "{}"
        } else {
            """{"password":"${escapeJson(password)}"}"""
        }
        val res = http.delete("/v1/account", body, includeAuth = true)
        if (res.status == 200) {
            if (!wasGuest) {
                settingsStore.clearOfflinePendingQuotaBytes(accountKey)
            }
            settingsStore.sessionToken = null
            settingsStore.email = ""
            settingsStore.isGuest = false
            settingsStore.hasPassword = true
            settingsStore.googleLinked = false
            settingsStore.plan = "free"
            settingsStore.clearCachedToken()
            return DesktopAuthResult(true, hasPassword = true, googleLinked = false)
        }
        val errKey = when (res.status) {
            0 -> "auth_error_server_unreachable"
            401 -> "settings_delete_error_wrong_password"
            else -> "auth_error_connection_failed"
        }
        return DesktopAuthResult(false, errorMessage = errKey)
    }

    private fun isTrustedGoogleAuthorizeUrl(rawUrl: String?): Boolean {
        if (rawUrl.isNullOrBlank()) return false
        val uri = runCatching { URI(rawUrl) }.getOrNull() ?: return false
        val scheme = uri.scheme?.lowercase(Locale.US)
        val host = uri.host?.lowercase(Locale.US)
        return scheme == "https" && host == "accounts.google.com" && uri.userInfo == null
    }
}
