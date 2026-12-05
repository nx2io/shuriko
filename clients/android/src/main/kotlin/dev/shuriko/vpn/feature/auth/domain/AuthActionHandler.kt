package dev.shuriko.vpn.feature.auth.domain

import android.app.Activity
import android.util.Log
import dev.shuriko.vpn.R
import dev.shuriko.vpn.app.model.AppScreen
import dev.shuriko.vpn.app.model.AppUiState
import dev.shuriko.vpn.connect.QuotaSnapshot
import dev.shuriko.vpn.core.auth.GoogleSignInHelper
import dev.shuriko.vpn.core.auth.GoogleSignInResult
import dev.shuriko.vpn.core.billing.RevenueCatBilling
import dev.shuriko.vpn.core.network.HeldToken
import dev.shuriko.vpn.core.tunnel.VpnConnectionController
import dev.shuriko.vpn.feature.auth.data.AuthCallResult
import dev.shuriko.vpn.feature.auth.data.AuthRepository
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * Coordinates email/password auth, Google Sign-In, guest onboarding, account linking,
 * logout, and permanent deletion UI state transitions.
 */
class AuthActionHandler(
    private val scope: CoroutineScope,
    private val uiState: MutableStateFlow<AppUiState>,
    private val authRepository: AuthRepository,
    private val held: HeldToken,
    private val localizedString: (Int, Array<out Any>) -> String,
    private val isWarnSoon: (String, Long?) -> Boolean,
    private val onServersRefreshNeeded: () -> Unit,
    private val onQuotaSnapshot: (QuotaSnapshot, String) -> Unit = { _, _ -> },
    private val onResetQuota: () -> Unit = {},
    private val onAuthenticated: () -> Unit = {},
) {
    private fun str(resId: Int, vararg args: Any): String = localizedString(resId, args)

    private fun googleFailureMessage(detail: String?): String {
        val base = str(R.string.auth_error_google_failed)
        val clean = detail?.trim().orEmpty()
        return if (clean.isNotEmpty()) "$base ($clean)" else base
    }

    fun submitAuth() {
        val current = uiState.value
        if (current.authLoading || current.googleAuthLoading || current.guestLoading) return
        val trimmedEmail = current.email.trim()
        val password = current.password
        if (trimmedEmail.isBlank() || !trimmedEmail.contains("@")) {
            uiState.update { it.copy(authError = str(R.string.auth_error_invalid_email)) }
            return
        }
        if (password.isBlank()) {
            uiState.update { it.copy(authError = str(R.string.auth_error_empty_password)) }
            return
        }

        uiState.update { it.copy(authLoading = true, authError = null) }
        scope.launch {
            when (val result = authRepository.signInOrRegister(trimmedEmail, password)) {
                is AuthCallResult.Success -> {
                    val payload = result.payload
                    uiState.update {
                        it.copy(
                            authLoading = false,
                            googleAuthLoading = false,
                            guestLoading = false,
                            authError = null,
                            email = payload.email.ifBlank { trimmedEmail },
                            password = "",
                            isGuest = payload.isGuest,
                            hasPassword = payload.hasPassword,
                            googleLinked = payload.googleLinked,
                            plan = payload.plan,
                            billingAccountToken = null,
                            paywallWarmupSettled = false,
                            warnSoon = isWarnSoon(payload.plan, it.tokenExpiresAtMs),
                            screen = AppScreen.HOME,
                        )
                    }
                    payload.quota?.let { onQuotaSnapshot(it, payload.plan) }
                    onAuthenticated()
                    onServersRefreshNeeded()
                }

                is AuthCallResult.HttpError -> {
                    val message = when (result.status) {
                        0 -> str(R.string.auth_error_server_unreachable)
                        400 -> str(R.string.auth_error_invalid_format)
                        401, 409 -> str(R.string.auth_error_invalid_credentials)
                        429 -> str(R.string.auth_error_rate_limit)
                        else -> "${str(R.string.auth_error_connection_failed)} (HTTP ${result.status})"
                    }
                    uiState.update { it.copy(authLoading = false, authError = message) }
                }

                AuthCallResult.NetworkError -> {
                    uiState.update {
                        it.copy(
                            authLoading = false,
                            authError = str(R.string.auth_error_connection_failed),
                        )
                    }
                }
            }
        }
    }

    fun signInWithGoogle(activity: Activity) {
        val current = uiState.value
        if (current.authLoading || current.googleAuthLoading || current.guestLoading) return
        uiState.update { it.copy(googleAuthLoading = true, authError = null) }
        scope.launch {
            when (val credential = GoogleSignInHelper.requestIdToken(activity)) {
                is GoogleSignInResult.Success -> {
                    Log.i("ShurikoGoogleAuth", "Obtained Google ID token; posting to /v1/sessions/google")
                    when (val result = authRepository.signInWithGoogle(credential.idToken)) {
                        is AuthCallResult.Success -> {
                            Log.i("ShurikoGoogleAuth", "Google sign-in succeeded on backend")
                            val payload = result.payload
                            uiState.update {
                                it.copy(
                                    authLoading = false,
                                    googleAuthLoading = false,
                                    guestLoading = false,
                                    authError = null,
                                    email = payload.email,
                                    password = "",
                                    isGuest = payload.isGuest,
                                    hasPassword = payload.hasPassword,
                                    googleLinked = payload.googleLinked,
                                    plan = payload.plan,
                                    billingAccountToken = null,
                                    paywallWarmupSettled = false,
                                    warnSoon = isWarnSoon(payload.plan, it.tokenExpiresAtMs),
                                    screen = AppScreen.HOME,
                                )
                            }
                            payload.quota?.let { onQuotaSnapshot(it, payload.plan) }
                            onAuthenticated()
                            onServersRefreshNeeded()
                        }

                        is AuthCallResult.HttpError -> {
                            Log.w("ShurikoGoogleAuth", "Backend /v1/sessions/google returned HTTP ${result.status}")
                            val message = when (result.status) {
                                0 -> str(R.string.auth_error_server_unreachable)
                                401 -> str(R.string.auth_error_google_failed)
                                429 -> str(R.string.auth_error_rate_limit)
                                503 -> str(R.string.auth_error_google_unavailable)
                                else -> "${str(R.string.auth_error_connection_failed)} (HTTP ${result.status})"
                            }
                            uiState.update { it.copy(googleAuthLoading = false, authError = message) }
                        }

                        AuthCallResult.NetworkError -> {
                            Log.w("ShurikoGoogleAuth", "Network error calling /v1/sessions/google")
                            uiState.update {
                                it.copy(
                                    googleAuthLoading = false,
                                    authError = str(R.string.auth_error_connection_failed),
                                )
                            }
                        }
                    }
                }

                GoogleSignInResult.Cancelled -> {
                    uiState.update { it.copy(googleAuthLoading = false) }
                }

                GoogleSignInResult.NotConfigured -> {
                    uiState.update {
                        it.copy(
                            googleAuthLoading = false,
                            authError = str(R.string.auth_error_google_not_configured),
                        )
                    }
                }

                GoogleSignInResult.NoAccountsAvailable -> {
                    uiState.update {
                        it.copy(
                            googleAuthLoading = false,
                            authError = str(R.string.auth_error_google_no_account),
                        )
                    }
                }

                is GoogleSignInResult.Failure -> {
                    uiState.update {
                        it.copy(
                            googleAuthLoading = false,
                            authError = googleFailureMessage(credential.message),
                        )
                    }
                }
            }
        }
    }

    fun continueAsGuest() {
        val current = uiState.value
        if (current.authLoading || current.googleAuthLoading || current.guestLoading) return
        uiState.update { it.copy(guestLoading = true, authError = null) }
        scope.launch {
            when (val result = authRepository.continueAsGuest()) {
                is AuthCallResult.Success -> {
                    val payload = result.payload
                    uiState.update {
                        it.copy(
                            authLoading = false,
                            googleAuthLoading = false,
                            guestLoading = false,
                            authError = null,
                            email = "",
                            password = "",
                            isGuest = payload.isGuest,
                            hasPassword = false,
                            googleLinked = false,
                            plan = payload.plan,
                            warnSoon = isWarnSoon(payload.plan, it.tokenExpiresAtMs),
                            screen = AppScreen.HOME,
                        )
                    }
                    payload.quota?.let { onQuotaSnapshot(it, payload.plan) }
                    onAuthenticated()
                    onServersRefreshNeeded()
                }

                is AuthCallResult.HttpError -> {
                    val message = when {
                        result.status == 0 -> str(R.string.auth_error_server_unreachable)
                        result.errorCode == "app_check_required" ||
                            result.errorCode == "device_id_required" ||
                            result.status == 400 ||
                            result.status == 401 -> str(R.string.auth_error_guest_attestation_failed)
                        result.status == 429 -> str(R.string.auth_error_rate_limit)
                        else -> "${str(R.string.auth_error_connection_failed)} (HTTP ${result.status})"
                    }
                    uiState.update { it.copy(guestLoading = false, authError = message) }
                }

                AuthCallResult.NetworkError -> {
                    uiState.update {
                        it.copy(
                            guestLoading = false,
                            authError = str(R.string.auth_error_connection_failed),
                        )
                    }
                }
            }
        }
    }

    fun logout(
        connection: VpnConnectionController,
        revenueCatBilling: RevenueCatBilling?,
        pendingQuotaDeltaBytes: Long = 0L,
    ) {
        val current = uiState.value
        val wasGuest = current.isGuest
        val accountEmail = current.email
        scope.launch {
            authRepository.logout(
                wasGuest = wasGuest,
                held = held,
                revenueCatBilling = revenueCatBilling,
                onClearHeldToken = {
                    uiState.update {
                        it.copy(
                            plan = "free",
                            tokenExpiresAtMs = null,
                            warnSoon = false,
                        )
                    }
                },
                pendingQuotaDeltaBytes = pendingQuotaDeltaBytes,
                accountEmail = accountEmail,
                onDisconnectTunnel = { connection.disconnect() },
            )
            onResetQuota()
            uiState.update {
                it.copy(
                    screen = AppScreen.AUTH,
                    isGuest = false,
                    hasPassword = true,
                    googleLinked = false,
                    password = "",
                    authError = null,
                    statusBanner = null,
                    billingAccountToken = null,
                    paywallWarmupSettled = false,
                    quotaUsedBytes = 0L,
                    quotaResetsAtMs = null,
                    quotaExceeded = false,
                    quotaExceededModalVisible = false,
                    upgradeDialogVisible = false,
                    upgradeModalForPro = false,
                    paywallDialogVisible = false,
                    customerCenterVisible = false,
                )
            }
        }
    }

    fun confirmUpgradeAccount(
        onUpgradeLinkedForPro: () -> Unit = {},
        onAccountLinked: () -> Unit = {},
    ) {
        val current = uiState.value
        if (current.upgradeLoading || current.upgradeGoogleLoading) return
        val shouldContinueToPro = current.upgradeModalForPro
        val trimmedEmail = current.upgradeEmail.trim()
        val password = current.upgradePassword
        if (trimmedEmail.isBlank() || !trimmedEmail.contains("@")) {
            uiState.update { it.copy(upgradeError = str(R.string.auth_error_invalid_email)) }
            return
        }
        if (password.length < 10) {
            uiState.update { it.copy(upgradeError = str(R.string.auth_error_short_password)) }
            return
        }
        uiState.update { it.copy(upgradeLoading = true, upgradeError = null) }
        scope.launch {
            when (val result = authRepository.upgradeGuestAccount(trimmedEmail, password, current.plan)) {
                is AuthCallResult.Success -> {
                    val payload = result.payload
                    uiState.update {
                        it.copy(
                            isGuest = false,
                            hasPassword = payload.hasPassword,
                            googleLinked = payload.googleLinked,
                            email = payload.email.ifBlank { trimmedEmail },
                            plan = payload.plan,
                            upgradeDialogVisible = false,
                            upgradeModalForPro = false,
                            upgradeLoading = false,
                            upgradeGoogleLoading = false,
                            upgradePassword = "",
                            upgradeError = null,
                            statusBanner = if (shouldContinueToPro) null else str(R.string.settings_account_linked_banner),
                        )
                    }
                    payload.quota?.let { onQuotaSnapshot(it, payload.plan) }
                    onAccountLinked()
                    if (shouldContinueToPro) {
                        onUpgradeLinkedForPro()
                    }
                }

                is AuthCallResult.HttpError -> {
                    val err = when (result.status) {
                        0 -> str(R.string.auth_error_server_unreachable)
                        400 -> str(R.string.auth_error_invalid_format)
                        409 -> str(R.string.auth_error_email_taken)
                        429 -> str(R.string.auth_error_rate_limit)
                        else -> "${str(R.string.auth_error_connection_failed)} (HTTP ${result.status})"
                    }
                    uiState.update { it.copy(upgradeLoading = false, upgradeError = err) }
                }

                AuthCallResult.NetworkError -> {
                    uiState.update {
                        it.copy(
                            upgradeLoading = false,
                            upgradeError = str(R.string.auth_error_server_unreachable),
                        )
                    }
                }
            }
        }
    }

    fun confirmUpgradeAccountWithGoogle(
        activity: Activity,
        onUpgradeLinkedForPro: () -> Unit = {},
        onAccountLinked: () -> Unit = {},
    ) {
        val current = uiState.value
        if (current.upgradeLoading || current.upgradeGoogleLoading) return
        val shouldContinueToPro = current.upgradeModalForPro
        uiState.update { it.copy(upgradeGoogleLoading = true, upgradeError = null) }
        scope.launch {
            when (val credential = GoogleSignInHelper.requestIdToken(activity)) {
                is GoogleSignInResult.Success -> {
                    when (val result = authRepository.upgradeGuestAccountWithGoogle(credential.idToken, current.plan)) {
                        is AuthCallResult.Success -> {
                            val payload = result.payload
                            uiState.update {
                                it.copy(
                                    isGuest = false,
                                    hasPassword = payload.hasPassword,
                                    googleLinked = payload.googleLinked,
                                    email = payload.email,
                                    plan = payload.plan,
                                    upgradeDialogVisible = false,
                                    upgradeModalForPro = false,
                                    upgradeLoading = false,
                                    upgradeGoogleLoading = false,
                                    upgradePassword = "",
                                    upgradeError = null,
                                    statusBanner = if (shouldContinueToPro) null else str(R.string.settings_account_linked_banner),
                                )
                            }
                            payload.quota?.let { onQuotaSnapshot(it, payload.plan) }
                            onAccountLinked()
                            if (shouldContinueToPro) {
                                onUpgradeLinkedForPro()
                            }
                        }

                        is AuthCallResult.HttpError -> {
                            val err = when (result.status) {
                                0 -> str(R.string.auth_error_server_unreachable)
                                401 -> str(R.string.auth_error_google_failed)
                                409 -> str(R.string.auth_error_google_account_taken)
                                429 -> str(R.string.auth_error_rate_limit)
                                503 -> str(R.string.auth_error_google_unavailable)
                                else -> "${str(R.string.auth_error_connection_failed)} (HTTP ${result.status})"
                            }
                            uiState.update { it.copy(upgradeGoogleLoading = false, upgradeError = err) }
                        }

                        AuthCallResult.NetworkError -> {
                            uiState.update {
                                it.copy(
                                    upgradeGoogleLoading = false,
                                    upgradeError = str(R.string.auth_error_server_unreachable),
                                )
                            }
                        }
                    }
                }

                GoogleSignInResult.Cancelled -> {
                    uiState.update { it.copy(upgradeGoogleLoading = false) }
                }

                GoogleSignInResult.NotConfigured -> {
                    uiState.update {
                        it.copy(
                            upgradeGoogleLoading = false,
                            upgradeError = str(R.string.auth_error_google_not_configured),
                        )
                    }
                }

                GoogleSignInResult.NoAccountsAvailable -> {
                    uiState.update {
                        it.copy(
                            upgradeGoogleLoading = false,
                            upgradeError = str(R.string.auth_error_google_no_account),
                        )
                    }
                }

                is GoogleSignInResult.Failure -> {
                    uiState.update {
                        it.copy(
                            upgradeGoogleLoading = false,
                            upgradeError = googleFailureMessage(credential.message),
                        )
                    }
                }
            }
        }
    }

    fun confirmDeleteAccount(
        connection: VpnConnectionController,
        revenueCatBilling: RevenueCatBilling?,
        pendingQuotaDeltaBytes: Long = 0L,
    ) {
        val isGuest = uiState.value.isGuest
        val accountEmail = uiState.value.email
        val password = uiState.value.deletePassword
        if (!isGuest && password.isBlank()) {
            uiState.update { it.copy(deleteError = str(R.string.settings_delete_error_empty_password)) }
            return
        }
        uiState.update { it.copy(deleteLoading = true, deleteError = null) }
        scope.launch {
            val status = authRepository.deleteAccount(
                isGuest = isGuest,
                password = password,
                held = held,
                revenueCatBilling = revenueCatBilling,
                pendingQuotaDeltaBytes = pendingQuotaDeltaBytes,
                accountEmail = accountEmail,
                onDisconnectTunnel = { connection.disconnect() },
            )
            handleDeleteAccountStatus(status, usedGoogle = false)
        }
    }

    fun confirmDeleteAccountWithGoogle(
        activity: Activity,
        connection: VpnConnectionController,
        revenueCatBilling: RevenueCatBilling?,
        pendingQuotaDeltaBytes: Long = 0L,
    ) {
        if (uiState.value.deleteLoading) return
        val accountEmail = uiState.value.email
        uiState.update { it.copy(deleteLoading = true, deleteError = null) }
        scope.launch {
            when (val credential = GoogleSignInHelper.requestIdToken(activity)) {
                is GoogleSignInResult.Success -> {
                    val status = authRepository.deleteAccount(
                        isGuest = false,
                        password = "",
                        held = held,
                        revenueCatBilling = revenueCatBilling,
                        googleIdToken = credential.idToken,
                        pendingQuotaDeltaBytes = pendingQuotaDeltaBytes,
                        accountEmail = accountEmail,
                        onDisconnectTunnel = { connection.disconnect() },
                    )
                    handleDeleteAccountStatus(status, usedGoogle = true)
                }

                GoogleSignInResult.Cancelled -> {
                    uiState.update { it.copy(deleteLoading = false) }
                }

                GoogleSignInResult.NotConfigured -> {
                    uiState.update {
                        it.copy(
                            deleteLoading = false,
                            deleteError = str(R.string.auth_error_google_not_configured),
                        )
                    }
                }

                GoogleSignInResult.NoAccountsAvailable -> {
                    uiState.update {
                        it.copy(
                            deleteLoading = false,
                            deleteError = str(R.string.auth_error_google_no_account),
                        )
                    }
                }

                is GoogleSignInResult.Failure -> {
                    uiState.update {
                        it.copy(
                            deleteLoading = false,
                            deleteError = googleFailureMessage(credential.message),
                        )
                    }
                }
            }
        }
    }

    private fun handleDeleteAccountStatus(status: Int, usedGoogle: Boolean) {
        if (status == 200) {
            onResetQuota()
            uiState.update {
                it.copy(
                    deleteDialogVisible = false,
                    deleteLoading = false,
                    deletePassword = "",
                    isGuest = false,
                    hasPassword = true,
                    googleLinked = false,
                    plan = "free",
                    tokenExpiresAtMs = null,
                    warnSoon = false,
                    screen = AppScreen.AUTH,
                    email = "",
                    password = "",
                    billingAccountToken = null,
                    paywallWarmupSettled = false,
                    quotaUsedBytes = 0L,
                    quotaResetsAtMs = null,
                    quotaExceeded = false,
                    quotaExceededModalVisible = false,
                    upgradeDialogVisible = false,
                    upgradeModalForPro = false,
                    paywallDialogVisible = false,
                    customerCenterVisible = false,
                )
            }
        } else {
            val err = when {
                status == 401 && usedGoogle -> str(R.string.settings_delete_error_google_mismatch)
                status == 401 -> str(R.string.settings_delete_error_wrong_password)
                status == 503 && usedGoogle -> str(R.string.auth_error_google_unavailable)
                else -> str(R.string.settings_delete_error_failed, status)
            }
            uiState.update { it.copy(deleteLoading = false, deleteError = err) }
        }
    }

    fun renewGuestOrExpireSessionOn401(): Boolean {
        val isGuestHint = uiState.value.isGuest
        val renewed = authRepository.renewGuestOrClearOn401(
            isGuestHint = isGuestHint,
            held = held,
            onHeldTokenReset = {
                uiState.update {
                    it.copy(
                        plan = "free",
                        tokenExpiresAtMs = null,
                        warnSoon = false,
                    )
                }
            },
        )
        if (renewed != null) {
            uiState.update {
                it.copy(
                    isGuest = renewed.isGuest,
                    hasPassword = renewed.hasPassword,
                    googleLinked = renewed.googleLinked,
                    plan = renewed.plan,
                    tokenExpiresAtMs = null,
                    warnSoon = false,
                    authError = null,
                )
            }
            renewed.quota?.let { onQuotaSnapshot(it, renewed.plan) }
            return true
        }
        if (!isGuestHint) {
            uiState.update {
                it.copy(
                    screen = AppScreen.AUTH,
                    isGuest = false,
                    hasPassword = true,
                    googleLinked = false,
                    password = "",
                    authError = str(R.string.auth_error_session_expired),
                )
            }
        }
        return false
    }
}
