package dev.shuriko.vpn.desktop.feature.auth.logic

import dev.shuriko.vpn.desktop.app.model.DesktopAppUiState
import dev.shuriko.vpn.desktop.app.model.DesktopAuthMode
import dev.shuriko.vpn.desktop.app.model.DesktopConnectionPhase
import dev.shuriko.vpn.desktop.app.model.DesktopGoogleBrowserState
import dev.shuriko.vpn.desktop.app.model.DesktopQuotaState
import dev.shuriko.vpn.desktop.app.model.DesktopScreen
import dev.shuriko.vpn.desktop.app.model.DesktopTelemetryState
import dev.shuriko.vpn.desktop.app.model.toDesktopQuota
import dev.shuriko.vpn.desktop.core.DesktopVpnClient
import dev.shuriko.vpn.desktop.core.network.DesktopGoogleCallbackOutcome
import dev.shuriko.vpn.desktop.core.network.DesktopGoogleOAuthPurpose
import dev.shuriko.vpn.desktop.core.network.DesktopGooglePkce
import dev.shuriko.vpn.desktop.core.network.DesktopOAuthLoopbackListener
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Coordinates email sign-in/registration, backend-brokered browser Google Sign-In,
 * guest session bootstrapping, guest-to-email/Google upgrade, logout, and permanent account deletion.
 */
class DesktopAuthCoordinator(
    private val client: DesktopVpnClient,
    private val uiState: MutableStateFlow<DesktopAppUiState>,
    private val showUpgradeGuestModalFlag: MutableStateFlow<Boolean>,
    private val scope: CoroutineScope,
    private val ioDispatcher: CoroutineDispatcher,
    private val onEnterHome: () -> Unit,
    private val onDisconnectForAuthReset: suspend (reportPending: Boolean) -> Long,
    private val onStopCheckoutPolling: () -> Unit = {},
) {
    @Volatile
    private var activeGoogleJob: Job? = null
    @Volatile
    private var activeLoopbackListener: DesktopOAuthLoopbackListener? = null

    fun setAuthMode(mode: DesktopAuthMode) {
        cancelGoogleBrowserFlow()
        uiState.update { it.copy(authMode = mode, authError = null) }
    }

    fun submitEmailAuth(email: String, password: String, mode: DesktopAuthMode) {
        cancelGoogleBrowserFlow()
        uiState.update { it.copy(authLoading = true, authError = null) }
        scope.launch {
            val res = withContext(ioDispatcher) { client.authenticate(email, password, mode) }
            if (res.success) {
                uiState.update {
                    it.copy(
                        authLoading = false,
                        email = client.email,
                        isGuest = false,
                        hasPassword = res.hasPassword,
                        googleLinked = res.googleLinked,
                        plan = res.plan,
                        subscriptionChecked = true,
                        quota = res.quota?.toDesktopQuota() ?: it.quota,
                        authError = null,
                    )
                }
                onEnterHome()
            } else {
                uiState.update { it.copy(authLoading = false, authError = res.errorMessage) }
            }
        }
    }

    fun continueWithGoogle() {
        runGoogleBrowserFlow(DesktopGoogleOAuthPurpose.LOGIN)
    }

    fun upgradeGuestWithGoogle() {
        runGoogleBrowserFlow(DesktopGoogleOAuthPurpose.UPGRADE)
    }

    fun deleteAccountWithGoogle() {
        runGoogleBrowserFlow(DesktopGoogleOAuthPurpose.DELETE)
    }

    fun copyGoogleAuthLink(): Boolean {
        val url = uiState.value.googleBrowserState?.authorizeUrl ?: return false
        return client.copyToClipboard(url)
    }

    fun cancelGoogleBrowserFlow() {
        activeGoogleJob?.cancel()
        activeGoogleJob = null
        activeLoopbackListener?.let { listener ->
            activeLoopbackListener = null
            runCatching { listener.close() }
        }
        uiState.update {
            it.copy(
                googleBrowserState = null,
                deleteAccountLoading = if (it.deleteGoogleState != null) false else it.deleteAccountLoading,
            )
        }
    }

    private fun runGoogleBrowserFlow(purpose: DesktopGoogleOAuthPurpose) {
        cancelGoogleBrowserFlow()
        uiState.update {
            it.copy(
                googleBrowserState = DesktopGoogleBrowserState(
                    purpose = purpose,
                    authorizeUrl = null,
                    finalizing = false,
                ),
                authError = if (purpose == DesktopGoogleOAuthPurpose.LOGIN) null else it.authError,
                upgradeAccountError = if (purpose == DesktopGoogleOAuthPurpose.UPGRADE) null else it.upgradeAccountError,
                deleteAccountError = if (purpose == DesktopGoogleOAuthPurpose.DELETE) null else it.deleteAccountError,
            )
        }

        // Start lazily so activeGoogleJob is visible before the body runs. A cancelled
        // attempt can resume after the next attempt has published its own state, and must
        // not clear that newer state. Windows CI hits this more often than Linux.
        val job = scope.launch(start = CoroutineStart.LAZY) {
            var listener: DesktopOAuthLoopbackListener? = null
            fun stillCurrent(): Boolean = activeGoogleJob === coroutineContext[Job]
            try {
                val pkce = DesktopGooglePkce.generate()
                listener = withContext(ioDispatcher) {
                    client.createGoogleOAuthLoopbackListener(pkce.clientState, purpose)
                }
                if (!stillCurrent()) return@launch
                activeLoopbackListener = listener

                val startRes = withContext(ioDispatcher) {
                    client.startDesktopGoogleOAuth(
                        purpose = purpose,
                        loopbackPort = listener.port,
                        codeChallenge = pkce.codeChallenge,
                        clientState = pkce.clientState,
                    )
                }
                if (!stillCurrent()) return@launch
                if (!startRes.success || startRes.authorizeUrl.isNullOrBlank()) {
                    setGoogleFlowError(purpose, startRes.errorMessage ?: "auth_error_google_failed")
                    return@launch
                }

                val authorizeUrl = startRes.authorizeUrl
                uiState.update {
                    it.copy(
                        googleBrowserState = DesktopGoogleBrowserState(
                            purpose = purpose,
                            authorizeUrl = authorizeUrl,
                            finalizing = false,
                        ),
                    )
                }

                // Attempt to launch system browser; even if launch fails on a minimal desktop,
                // keep waiting so the user can use the inline Copy Link fallback.
                withContext(ioDispatcher) {
                    client.openUrlInBrowser(authorizeUrl)
                }
                if (!stillCurrent()) return@launch

                val outcome = withContext(ioDispatcher) {
                    listener.awaitCallback()
                }
                if (!stillCurrent()) return@launch

                when (outcome) {
                    DesktopGoogleCallbackOutcome.Cancelled -> {
                        clearGoogleBrowserState()
                        return@launch
                    }

                    DesktopGoogleCallbackOutcome.TimedOut -> {
                        setGoogleFlowError(purpose, "auth_error_google_timeout")
                        return@launch
                    }

                    is DesktopGoogleCallbackOutcome.Failed -> {
                        setGoogleFlowError(purpose, "auth_error_google_failed")
                        return@launch
                    }

                    is DesktopGoogleCallbackOutcome.Success -> {
                        uiState.update {
                            it.copy(
                                googleBrowserState = DesktopGoogleBrowserState(
                                    purpose = purpose,
                                    authorizeUrl = authorizeUrl,
                                    finalizing = true,
                                ),
                                deleteAccountLoading = if (purpose == DesktopGoogleOAuthPurpose.DELETE) true else it.deleteAccountLoading,
                            )
                        }

                        if (purpose == DesktopGoogleOAuthPurpose.DELETE) {
                            onStopCheckoutPolling()
                            onDisconnectForAuthReset(false)
                        }

                        val completeRes = withContext(ioDispatcher) {
                            client.completeDesktopGoogleOAuth(
                                purpose = purpose,
                                handoffCode = outcome.handoffCode,
                                codeVerifier = pkce.codeVerifier,
                            )
                        }
                        if (!stillCurrent()) return@launch

                        if (completeRes.success) {
                            when (purpose) {
                                DesktopGoogleOAuthPurpose.LOGIN -> {
                                    uiState.update {
                                        it.copy(
                                            googleBrowserState = null,
                                            authLoading = false,
                                            authError = null,
                                            email = client.email,
                                            isGuest = false,
                                            hasPassword = completeRes.hasPassword,
                                            googleLinked = completeRes.googleLinked,
                                            plan = completeRes.plan,
                                            subscriptionChecked = true,
                                            quota = completeRes.quota?.toDesktopQuota() ?: it.quota,
                                        )
                                    }
                                    onEnterHome()
                                }

                                DesktopGoogleOAuthPurpose.UPGRADE -> {
                                    showUpgradeGuestModalFlag.value = false
                                    uiState.update {
                                        it.copy(
                                            googleBrowserState = null,
                                            upgradeAccountLoading = false,
                                            upgradeAccountError = null,
                                            email = client.email,
                                            isGuest = false,
                                            hasPassword = completeRes.hasPassword,
                                            googleLinked = completeRes.googleLinked,
                                            plan = completeRes.plan,
                                            subscriptionChecked = true,
                                            quota = completeRes.quota?.toDesktopQuota() ?: it.quota,
                                            settingsBannerMessage = "settings_upgrade_google_success",
                                        )
                                    }
                                }

                                DesktopGoogleOAuthPurpose.DELETE -> {
                                    uiState.update {
                                        it.copy(
                                            googleBrowserState = null,
                                            deleteAccountLoading = false,
                                            deleteAccountError = null,
                                            screen = DesktopScreen.AUTH,
                                            email = "",
                                            isGuest = false,
                                            hasPassword = true,
                                            googleLinked = false,
                                            plan = "free",
                                            subscriptionChecked = false,
                                            proPolling = false,
                                            proCheckoutUrl = null,
                                            proManagementUrl = null,
                                            proMessage = null,
                                            proError = false,
                                            connectionPhase = DesktopConnectionPhase.IDLE,
                                            telemetry = DesktopTelemetryState(),
                                            quota = DesktopQuotaState(),
                                            showQuotaExceededModal = false,
                                            tokenExpiresAtMs = null,
                                        )
                                    }
                                }
                            }
                        } else {
                            setGoogleFlowError(
                                purpose,
                                completeRes.errorMessage ?: "auth_error_google_failed",
                            )
                        }
                    }
                }
            } catch (ce: CancellationException) {
                if (stillCurrent()) clearGoogleBrowserState()
                throw ce
            } catch (_: Throwable) {
                if (stillCurrent()) setGoogleFlowError(purpose, "auth_error_google_failed")
            } finally {
                if (listener != null) {
                    if (activeLoopbackListener === listener) {
                        activeLoopbackListener = null
                    }
                    runCatching { listener.close() }
                }
                if (activeGoogleJob === coroutineContext[Job]) {
                    activeGoogleJob = null
                }
            }
        }
        activeGoogleJob = job
        job.start()
    }

    private fun clearGoogleBrowserState() {
        uiState.update {
            it.copy(
                googleBrowserState = null,
                deleteAccountLoading = false,
            )
        }
    }

    private fun setGoogleFlowError(purpose: DesktopGoogleOAuthPurpose, errorKey: String) {
        uiState.update {
            it.copy(
                googleBrowserState = null,
                authError = if (purpose == DesktopGoogleOAuthPurpose.LOGIN) errorKey else it.authError,
                upgradeAccountError = if (purpose == DesktopGoogleOAuthPurpose.UPGRADE) errorKey else it.upgradeAccountError,
                deleteAccountLoading = if (purpose == DesktopGoogleOAuthPurpose.DELETE) false else it.deleteAccountLoading,
                deleteAccountError = if (purpose == DesktopGoogleOAuthPurpose.DELETE) errorKey else it.deleteAccountError,
            )
        }
    }

    fun continueAsGuest() {
        cancelGoogleBrowserFlow()
        uiState.update { it.copy(authLoading = true, authError = null) }
        scope.launch {
            val res = withContext(ioDispatcher) { client.continueAsGuest() }
            if (res.success) {
                uiState.update {
                    it.copy(
                        authLoading = false,
                        email = "",
                        isGuest = true,
                        hasPassword = false,
                        googleLinked = false,
                        plan = res.plan,
                        subscriptionChecked = true,
                        quota = res.quota?.toDesktopQuota() ?: it.quota,
                        authError = null,
                    )
                }
                onEnterHome()
            } else {
                uiState.update { it.copy(authLoading = false, authError = res.errorMessage) }
            }
        }
    }

    fun promptUpgradeGuest() {
        uiState.update { it.copy(upgradeAccountError = null) }
        showUpgradeGuestModalFlag.value = true
    }

    fun dismissUpgradeGuestModal() {
        cancelGoogleBrowserFlow()
        showUpgradeGuestModalFlag.value = false
        uiState.update { it.copy(upgradeAccountError = null) }
    }

    fun submitUpgradeGuest(email: String, password: String) {
        cancelGoogleBrowserFlow()
        uiState.update { it.copy(upgradeAccountLoading = true, upgradeAccountError = null) }
        scope.launch {
            val res = withContext(ioDispatcher) { client.upgradeGuestAccount(email, password) }
            if (res.success) {
                showUpgradeGuestModalFlag.value = false
                uiState.update {
                    it.copy(
                        upgradeAccountLoading = false,
                        email = client.email,
                        isGuest = false,
                        hasPassword = res.hasPassword,
                        googleLinked = res.googleLinked,
                        plan = res.plan,
                        subscriptionChecked = true,
                        quota = res.quota?.toDesktopQuota() ?: it.quota,
                        settingsBannerMessage = "settings_account_linked_banner",
                    )
                }
            } else {
                uiState.update {
                    it.copy(
                        upgradeAccountLoading = false,
                        upgradeAccountError = res.errorMessage,
                    )
                }
            }
        }
    }

    fun logout() {
        cancelGoogleBrowserFlow()
        onStopCheckoutPolling()
        scope.launch {
            val remainingDelta = onDisconnectForAuthReset(true)
            withContext(ioDispatcher) { client.logout(finalDeltaBytes = remainingDelta) }
            uiState.update {
                it.copy(
                    screen = DesktopScreen.AUTH,
                    isGuest = false,
                    hasPassword = true,
                    googleLinked = false,
                    plan = "free",
                    subscriptionChecked = false,
                    proPolling = false,
                    proCheckoutUrl = null,
                    proManagementUrl = null,
                    proMessage = null,
                    proError = false,
                    connectionPhase = DesktopConnectionPhase.IDLE,
                    telemetry = DesktopTelemetryState(),
                    quota = DesktopQuotaState(),
                    showQuotaExceededModal = false,
                    tokenExpiresAtMs = null,
                    warnSoon = false,
                    showServerSheet = false,
                )
            }
        }
    }

    fun clearDeleteAccountError() {
        uiState.update { it.copy(deleteAccountError = null) }
    }

    fun deleteAccount(password: String) {
        cancelGoogleBrowserFlow()
        onStopCheckoutPolling()
        uiState.update { it.copy(deleteAccountLoading = true, deleteAccountError = null) }
        scope.launch {
            val remainingDelta = onDisconnectForAuthReset(client.isGuest)
            if (remainingDelta > 0L && client.isGuest) {
                client.settingsStore.addOfflinePendingQuotaBytes(
                    client.settingsStore.currentAccountKey(),
                    remainingDelta,
                )
            }
            val res = withContext(ioDispatcher) { client.deleteAccount(password) }
            if (res.success) {
                uiState.update {
                    it.copy(
                        deleteAccountLoading = false,
                        deleteAccountError = null,
                        screen = DesktopScreen.AUTH,
                        email = "",
                        isGuest = false,
                        hasPassword = true,
                        googleLinked = false,
                        plan = "free",
                        subscriptionChecked = false,
                        proPolling = false,
                        proCheckoutUrl = null,
                        proManagementUrl = null,
                        proMessage = null,
                        proError = false,
                        connectionPhase = DesktopConnectionPhase.IDLE,
                        telemetry = DesktopTelemetryState(),
                        quota = DesktopQuotaState(),
                        showQuotaExceededModal = false,
                        tokenExpiresAtMs = null,
                    )
                }
            } else {
                uiState.update {
                    it.copy(
                        deleteAccountLoading = false,
                        deleteAccountError = res.errorMessage,
                    )
                }
            }
        }
    }
}
