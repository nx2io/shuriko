package dev.shuriko.vpn.feature.auth.data

import android.content.Context
import dev.shuriko.vpn.connect.QuotaSnapshot
import dev.shuriko.vpn.connect.StripeBillingParser
import dev.shuriko.vpn.core.auth.GoogleSignInHelper
import dev.shuriko.vpn.core.billing.RevenueCatBilling
import dev.shuriko.vpn.core.network.AppCheckTokenProvider
import dev.shuriko.vpn.core.network.ControlApi
import dev.shuriko.vpn.core.network.HeldToken
import dev.shuriko.vpn.core.platform.DeviceIdentityProvider
import dev.shuriko.vpn.core.storage.VpnPreferencesStore
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import dev.shuriko.vpn.core.json.optBoolean
import dev.shuriko.vpn.core.json.optJsonObject
import dev.shuriko.vpn.core.json.optString
import dev.shuriko.vpn.core.json.parseJsonObject
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

data class AuthSessionPayload(
    val token: String,
    val plan: String,
    val isGuest: Boolean,
    val email: String = "",
    val hasPassword: Boolean = !isGuest,
    val googleLinked: Boolean = false,
    val quota: QuotaSnapshot? = null,
)

sealed interface AuthCallResult {
    data class Success(val payload: AuthSessionPayload) : AuthCallResult
    data class HttpError(val status: Int, val errorCode: String? = null) : AuthCallResult
    data object NetworkError : AuthCallResult
}

/**
 * Handles account authentication (email/password & Google Sign-In), guest creation,
 * 401 guest session renewal, guest-to-account upgrade, logout, and permanent account deletion.
 */
class AuthRepository(
    private val api: ControlApi,
    private val prefs: VpnPreferencesStore,
    private val appContext: Context? = null,
) {
    private fun extractErrorCode(body: String): String? = runCatching {
        parseJsonObject(body).optString("error").takeIf { it.isNotBlank() }
    }.getOrNull()

    private fun resolveGuestDeviceId(): String? {
        val computed = appContext?.let(DeviceIdentityProvider::hashedDeviceId)
        val resolved = computed ?: api.deviceId
        if (!resolved.isNullOrBlank()) {
            api.deviceId = resolved
        }
        return resolved
    }

    private fun accountKeyFor(isGuest: Boolean, email: String): String? =
        if (isGuest) {
            VpnPreferencesStore.GUEST_ACCOUNT_KEY
        } else {
            VpnPreferencesStore.normalizeAccountKey(email) ?: prefs.sessionAccountKey
        }

    suspend fun flushPendingQuotaWithRetries(
        pendingQuotaDeltaBytes: Long,
        accountKey: String?,
        maxAttempts: Int = 3,
    ): Boolean = withContext(Dispatchers.IO) {
        val queuedBytes = prefs.peekOfflinePendingQuotaBytes(accountKey)
        val totalDelta = (pendingQuotaDeltaBytes.coerceAtLeast(0L) + queuedBytes).coerceAtLeast(0L)
        if (totalDelta <= 0L) return@withContext true
        if (api.session.isNullOrBlank()) return@withContext false

        val backoffMs = longArrayOf(0L, 400L, 900L)
        for (attempt in 0 until maxAttempts.coerceAtLeast(1)) {
            val waitMs = backoffMs.getOrElse(attempt) { 900L }
            if (waitMs > 0L) delay(waitMs)
            val status = runCatching {
                AppCheckTokenProvider.refresh(api, forceRefresh = attempt > 0 || api.appCheck.isNullOrBlank())
                val body = buildJsonObject { put("deltaBytes", totalDelta) }.toString()
                var response = api.post("/v1/quota/report", body)
                if (response.status == 401 && response.body.contains("app_check_required")) {
                    AppCheckTokenProvider.refresh(api, forceRefresh = true)
                    response = api.post("/v1/quota/report", body)
                }
                response.status
            }.getOrDefault(0)
            if (status == 200) {
                prefs.clearOfflinePendingQuotaBytes(accountKey)
                return@withContext true
            }
            // Non-retryable auth/client failure; stop retrying immediately.
            if (status in 400..499 && status != 408 && status != 429) {
                break
            }
        }
        false
    }

    private fun parseSessionPayload(
        json: JsonObject,
        fallbackToken: String = "",
        fallbackPlan: String = "free",
        fallbackIsGuest: Boolean = false,
        fallbackEmail: String = "",
        fallbackHasPassword: Boolean = !fallbackIsGuest,
        fallbackGoogleLinked: Boolean = false,
    ): AuthSessionPayload {
        val token = json.optString("token", fallbackToken)
        val account = json.optJsonObject("account")
        val nextPlan = account?.optString("plan", fallbackPlan) ?: fallbackPlan
        val nextIsGuest = account?.optBoolean("isGuest", fallbackIsGuest) ?: fallbackIsGuest
        val nextEmail = account?.optString("email", fallbackEmail)?.ifBlank { fallbackEmail } ?: fallbackEmail
        val nextHasPassword = account?.optBoolean("hasPassword", fallbackHasPassword) ?: fallbackHasPassword
        val nextGoogleLinked = account?.optBoolean("googleLinked", fallbackGoogleLinked) ?: fallbackGoogleLinked
        val quota = json.optJsonObject("quota")?.let { quotaObj ->
            StripeBillingParser.parseQuotaSnapshot(quotaObj.toString())
        }
        return AuthSessionPayload(
            token = token,
            plan = nextPlan,
            isGuest = nextIsGuest,
            email = nextEmail,
            hasPassword = nextHasPassword,
            googleLinked = nextGoogleLinked,
            quota = quota,
        )
    }

    suspend fun signInOrRegister(email: String, password: String): AuthCallResult =
        withContext(Dispatchers.IO) {
            runCatching {
                AppCheckTokenProvider.refresh(api)
                val body = buildJsonObject {
                    put("email", email)
                    put("password", password)
                }.toString()
                val login = api.post("/v1/sessions", body)
                val response = if (login.status == 401) api.post("/v1/accounts", body) else login
                if (response.status == 200 || response.status == 201) {
                    val payload = parseSessionPayload(
                        json = parseJsonObject(response.body),
                        fallbackIsGuest = false,
                        fallbackEmail = email,
                        fallbackHasPassword = true,
                        fallbackGoogleLinked = false,
                    )
                    api.session = payload.token
                    prefs.saveSession(
                        token = payload.token,
                        isGuest = payload.isGuest,
                        hasPassword = payload.hasPassword,
                        googleLinked = payload.googleLinked,
                        accountKey = accountKeyFor(payload.isGuest, payload.email.ifBlank { email }),
                    )
                    AuthCallResult.Success(payload)
                } else {
                    AuthCallResult.HttpError(response.status, extractErrorCode(response.body))
                }
            }.getOrElse { AuthCallResult.NetworkError }
        }

    suspend fun signInWithGoogle(idToken: String): AuthCallResult =
        withContext(Dispatchers.IO) {
            runCatching {
                AppCheckTokenProvider.refresh(api)
                val body = buildJsonObject {
                    put("idToken", idToken)
                }.toString()
                val response = api.post("/v1/sessions/google", body)
                if (response.status == 200 || response.status == 201) {
                    val payload = parseSessionPayload(
                        json = parseJsonObject(response.body),
                        fallbackIsGuest = false,
                        fallbackHasPassword = false,
                        fallbackGoogleLinked = true,
                    )
                    api.session = payload.token
                    prefs.saveSession(
                        token = payload.token,
                        isGuest = payload.isGuest,
                        hasPassword = payload.hasPassword,
                        googleLinked = payload.googleLinked,
                        accountKey = accountKeyFor(payload.isGuest, payload.email),
                    )
                    AuthCallResult.Success(payload)
                } else {
                    AuthCallResult.HttpError(response.status, extractErrorCode(response.body))
                }
            }.getOrElse { AuthCallResult.NetworkError }
        }

    suspend fun continueAsGuest(): AuthCallResult = withContext(Dispatchers.IO) {
        runCatching {
            AppCheckTokenProvider.refresh(api, forceRefresh = api.appCheck.isNullOrBlank())
            val deviceId = resolveGuestDeviceId()
            val body = buildJsonObject {
                if (!deviceId.isNullOrBlank()) put("deviceId", deviceId)
            }.toString()
            var response = api.post("/v1/accounts/guest", body)
            if (response.status == 401 && extractErrorCode(response.body) == "app_check_required") {
                AppCheckTokenProvider.refresh(api, forceRefresh = true)
                response = api.post("/v1/accounts/guest", body)
            }
            if (response.status == 201 || response.status == 200) {
                val payload = parseSessionPayload(
                    json = parseJsonObject(response.body),
                    fallbackIsGuest = true,
                    fallbackHasPassword = false,
                    fallbackGoogleLinked = false,
                )
                api.session = payload.token
                prefs.saveSession(
                    token = payload.token,
                    isGuest = payload.isGuest,
                    hasPassword = false,
                    googleLinked = false,
                    accountKey = VpnPreferencesStore.GUEST_ACCOUNT_KEY,
                )
                AuthCallResult.Success(payload)
            } else {
                AuthCallResult.HttpError(response.status, extractErrorCode(response.body))
            }
        }.getOrElse { AuthCallResult.NetworkError }
    }

    suspend fun upgradeGuestAccount(
        email: String,
        password: String,
        fallbackPlan: String,
    ): AuthCallResult = withContext(Dispatchers.IO) {
        runCatching {
            AppCheckTokenProvider.refresh(api)
            val body = buildJsonObject {
                put("email", email)
                put("password", password)
            }.toString()
            val response = api.post("/v1/accounts/upgrade", body)
            if (response.status == 200 || response.status == 201) {
                val payload = parseSessionPayload(
                    json = parseJsonObject(response.body),
                    fallbackToken = api.session ?: "",
                    fallbackPlan = fallbackPlan,
                    fallbackIsGuest = false,
                    fallbackEmail = email,
                    fallbackHasPassword = true,
                    fallbackGoogleLinked = false,
                )
                if (payload.token.isNotBlank()) {
                    api.session = payload.token
                    prefs.saveSession(
                        token = payload.token,
                        isGuest = false,
                        hasPassword = payload.hasPassword,
                        googleLinked = payload.googleLinked,
                        accountKey = accountKeyFor(false, payload.email.ifBlank { email }),
                    )
                }
                AuthCallResult.Success(payload)
            } else {
                AuthCallResult.HttpError(response.status, extractErrorCode(response.body))
            }
        }.getOrElse { AuthCallResult.NetworkError }
    }

    suspend fun upgradeGuestAccountWithGoogle(
        idToken: String,
        fallbackPlan: String,
    ): AuthCallResult = withContext(Dispatchers.IO) {
        runCatching {
            AppCheckTokenProvider.refresh(api)
            val body = buildJsonObject {
                put("idToken", idToken)
            }.toString()
            val response = api.post("/v1/accounts/upgrade/google", body)
            if (response.status == 200 || response.status == 201) {
                val payload = parseSessionPayload(
                    json = parseJsonObject(response.body),
                    fallbackToken = api.session ?: "",
                    fallbackPlan = fallbackPlan,
                    fallbackIsGuest = false,
                    fallbackHasPassword = false,
                    fallbackGoogleLinked = true,
                )
                if (payload.token.isNotBlank()) {
                    api.session = payload.token
                    prefs.saveSession(
                        token = payload.token,
                        isGuest = false,
                        hasPassword = payload.hasPassword,
                        googleLinked = payload.googleLinked,
                        accountKey = accountKeyFor(false, payload.email),
                    )
                }
                AuthCallResult.Success(payload)
            } else {
                AuthCallResult.HttpError(response.status, extractErrorCode(response.body))
            }
        }.getOrElse { AuthCallResult.NetworkError }
    }

    suspend fun logout(
        wasGuest: Boolean,
        held: HeldToken,
        revenueCatBilling: RevenueCatBilling?,
        onClearHeldToken: () -> Unit,
        pendingQuotaDeltaBytes: Long = 0L,
        accountEmail: String = "",
        onDisconnectTunnel: () -> Unit = {},
    ) {
        val accountKey = accountKeyFor(wasGuest, accountEmail)
        val existingQueued = prefs.peekOfflinePendingQuotaBytes(accountKey)
        val totalPending = (pendingQuotaDeltaBytes.coerceAtLeast(0L) + existingQueued).coerceAtLeast(0L)

        // 1. Flush pending bandwidth with retries BEFORE disconnecting VPN or revoking session.
        val flushedBeforeDisconnect = if (totalPending > 0L) {
            flushPendingQuotaWithRetries(pendingQuotaDeltaBytes, accountKey)
        } else {
            true
        }

        // 2. Disconnect VPN now that final usage flush has had a clean chance to complete.
        onDisconnectTunnel()

        revenueCatBilling?.logOut()
        appContext?.let { GoogleSignInHelper.clearCredentialState(it) }

        val remainingDelta = if (flushedBeforeDisconnect) 0L else totalPending
        var flushedOnLogout = flushedBeforeDisconnect
        withContext(Dispatchers.IO) {
            val status = runCatching {
                AppCheckTokenProvider.refresh(api)
                // Always revoke only the active session token; preserve server-side guest
                // monthly quota ledger across sign-out so re-entering Guest Mode resumes it.
                val payload = if (remainingDelta > 0L) {
                    buildJsonObject { put("deltaBytes", remainingDelta) }.toString()
                } else {
                    null
                }
                api.delete("/v1/sessions", payload).status
            }.getOrDefault(0)
            if (remainingDelta > 0L && status == 200) {
                prefs.clearOfflinePendingQuotaBytes(accountKey)
                flushedOnLogout = true
            }
        }

        // 3. If still unacknowledged (e.g. offline), persist delta for this account + UTC month.
        if (!flushedOnLogout && pendingQuotaDeltaBytes > 0L) {
            prefs.addOfflinePendingQuotaBytes(accountKey, pendingQuotaDeltaBytes)
        }

        api.session = null
        prefs.saveSession(null, isGuest = false)
        held.replace(HeldToken(null, null, null, null, null))
        prefs.saveHeldToken(held)
        onClearHeldToken()
    }

    suspend fun deleteAccount(
        isGuest: Boolean,
        password: String,
        held: HeldToken,
        revenueCatBilling: RevenueCatBilling?,
        googleIdToken: String? = null,
        pendingQuotaDeltaBytes: Long = 0L,
        accountEmail: String = "",
        onDisconnectTunnel: () -> Unit = {},
    ): Int {
        val accountKey = accountKeyFor(isGuest, accountEmail)
        if (pendingQuotaDeltaBytes > 0L || prefs.peekOfflinePendingQuotaBytes(accountKey) > 0L) {
            val flushed = flushPendingQuotaWithRetries(pendingQuotaDeltaBytes, accountKey)
            if (!flushed && pendingQuotaDeltaBytes > 0L && isGuest) {
                prefs.addOfflinePendingQuotaBytes(accountKey, pendingQuotaDeltaBytes)
            }
        }
        onDisconnectTunnel()
        val status = withContext(Dispatchers.IO) {
            runCatching {
                AppCheckTokenProvider.refresh(api)
                val payload = when {
                    isGuest -> "{}"
                    !googleIdToken.isNullOrBlank() -> buildJsonObject { put("googleIdToken", googleIdToken) }.toString()
                    else -> buildJsonObject { put("password", password) }.toString()
                }
                api.delete("/v1/account", payload).status
            }.getOrDefault(0)
        }
        if (status == 200) {
            if (!isGuest) {
                prefs.clearOfflinePendingQuotaBytes(accountKey)
            }
            revenueCatBilling?.logOut()
            appContext?.let { GoogleSignInHelper.clearCredentialState(it) }
            api.session = null
            prefs.saveSession(null, isGuest = false)
            held.replace(HeldToken(null, null, null, null, null))
            prefs.saveHeldToken(held)
        }
        return status
    }

    /**
     * Silently renews or resumes the device-linked Guest session when `isGuest` is true and an API
     * request returns 401. For registered accounts, clears the expired session and returns `null`.
     */
    fun renewGuestOrClearOn401(
        isGuestHint: Boolean,
        held: HeldToken,
        onHeldTokenReset: (HeldToken) -> Unit,
    ): AuthSessionPayload? {
        val isGuestMode = isGuestHint || prefs.isGuest
        if (isGuestMode) {
            AppCheckTokenProvider.refresh(api, forceRefresh = api.appCheck.isNullOrBlank())
            val deviceId = resolveGuestDeviceId()
            val body = buildJsonObject {
                if (!deviceId.isNullOrBlank()) put("deviceId", deviceId)
            }.toString()
            var guestResponse = api.post("/v1/accounts/guest", body)
            if (guestResponse.status == 401 && extractErrorCode(guestResponse.body) == "app_check_required") {
                AppCheckTokenProvider.refresh(api, forceRefresh = true)
                guestResponse = api.post("/v1/accounts/guest", body)
            }
            if (guestResponse.status == 201 || guestResponse.status == 200) {
                val payload = parseSessionPayload(
                    json = parseJsonObject(guestResponse.body),
                    fallbackIsGuest = true,
                    fallbackHasPassword = false,
                    fallbackGoogleLinked = false,
                )
                api.session = payload.token
                prefs.saveSession(
                    token = payload.token,
                    isGuest = payload.isGuest,
                    hasPassword = false,
                    googleLinked = false,
                    accountKey = VpnPreferencesStore.GUEST_ACCOUNT_KEY,
                )
                val cleared = HeldToken(null, null, null, held.wgPrivate, null)
                held.replace(cleared)
                prefs.saveHeldToken(cleared)
                onHeldTokenReset(cleared)
                return payload
            }
            return null
        } else {
            api.session = null
            prefs.saveSession(null, isGuest = false)
            return null
        }
    }
}
