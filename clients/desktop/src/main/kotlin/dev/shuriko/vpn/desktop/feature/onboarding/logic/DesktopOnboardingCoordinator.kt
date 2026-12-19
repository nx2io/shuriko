package dev.shuriko.vpn.desktop.feature.onboarding.logic

import dev.shuriko.vpn.desktop.app.model.DesktopAppUiState
import dev.shuriko.vpn.desktop.app.model.DesktopAuthMode
import dev.shuriko.vpn.desktop.app.model.DesktopHomeViewMode
import dev.shuriko.vpn.desktop.app.model.DesktopOnboardingStep
import dev.shuriko.vpn.desktop.app.model.DesktopProPlansState
import dev.shuriko.vpn.desktop.app.model.DesktopScreen
import dev.shuriko.vpn.desktop.app.model.DesktopVpnUseCase
import dev.shuriko.vpn.desktop.app.model.toDesktopQuota
import dev.shuriko.vpn.desktop.core.DesktopVpnClient
import dev.shuriko.vpn.desktop.core.i18n.desktopStringFor
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Coordinates the 5-step Desktop onboarding flow, WireGuard CLI readiness probe,
 * and first-launch Home layout chooser modal.
 */
class DesktopOnboardingCoordinator(
    private val client: DesktopVpnClient,
    private val uiState: MutableStateFlow<DesktopAppUiState>,
    private val scope: CoroutineScope,
    private val ioDispatcher: CoroutineDispatcher,
    private val onEnterHome: () -> Unit,
    private val onLoadBillingPlans: () -> Unit,
) {
    fun recheckWireGuard() {
        scope.launch {
            val installed = withContext(ioDispatcher) { client.isWireGuardInstalled() }
            uiState.update {
                it.copy(
                    wireGuardInstalled = installed,
                    wireGuardInstallMessage = if (installed) null else it.wireGuardInstallMessage,
                    wireGuardInstallError = if (installed) false else it.wireGuardInstallError,
                    showWireGuardInstallModal = if (installed) false else it.showWireGuardInstallModal,
                )
            }
        }
    }

    fun installWireGuard(onInstalled: (() -> Unit)? = null) {
        if (uiState.value.wireGuardInstalling) return
        uiState.update {
            it.copy(
                wireGuardInstalling = true,
                wireGuardInstallMessage = desktopStringFor(
                    it.appLanguage,
                    "desktop_wg_installing_message",
                ),
                wireGuardInstallError = false,
            )
        }
        scope.launch {
            val result = withContext(ioDispatcher) { client.installWireGuard() }
            uiState.update {
                val resolvedMessage = result.messageKey?.let { key ->
                    desktopStringFor(it.appLanguage, key, *result.messageArgs.toTypedArray())
                } ?: result.message
                it.copy(
                    wireGuardInstalled = result.installed,
                    wireGuardInstalling = false,
                    wireGuardInstallMessage = resolvedMessage,
                    wireGuardInstallError = !result.installed,
                    showWireGuardInstallModal = if (result.installed) false else it.showWireGuardInstallModal,
                )
            }
            if (result.installed) {
                onInstalled?.invoke()
            }
        }
    }

    fun dismissWireGuardInstallModal() {
        uiState.update { it.copy(showWireGuardInstallModal = false) }
    }

    fun setOnboardingStep(step: DesktopOnboardingStep) {
        uiState.update { it.copy(onboardingStep = step) }
        if (step == DesktopOnboardingStep.PERMISSIONS) {
            recheckWireGuard()
        } else if (step == DesktopOnboardingStep.PAYWALL && uiState.value.proPlansState !is DesktopProPlansState.Ready) {
            onLoadBillingPlans()
        }
    }

    fun toggleUseCase(useCase: DesktopVpnUseCase) {
        uiState.update { current ->
            val next = if (useCase in current.selectedUseCases) {
                current.selectedUseCases - useCase
            } else {
                current.selectedUseCases + useCase
            }
            client.selectedUseCases = next
            current.copy(selectedUseCases = next)
        }
    }

    fun completeOnboardingFree() {
        client.onboardingCompleted = true
        if (client.sessionToken != null) {
            onEnterHome()
            return
        }
        uiState.update { it.copy(authLoading = true, authError = null) }
        scope.launch {
            val res = withContext(ioDispatcher) { client.continueAsGuest() }
            if (res.success) {
                uiState.update {
                    it.copy(
                        authLoading = false,
                        email = "",
                        isGuest = true,
                        plan = res.plan,
                        subscriptionChecked = true,
                        quota = res.quota?.toDesktopQuota() ?: it.quota,
                    )
                }
                onEnterHome()
            } else {
                uiState.update {
                    it.copy(
                        authLoading = false,
                        screen = DesktopScreen.AUTH,
                        authError = res.errorMessage,
                    )
                }
            }
        }
    }

    fun openLoginFromOnboarding() {
        uiState.update {
            it.copy(
                screen = DesktopScreen.AUTH,
                authMode = DesktopAuthMode.SIGN_IN,
                authError = null,
            )
        }
    }

    fun backToOnboarding() {
        uiState.update {
            it.copy(
                screen = DesktopScreen.ONBOARDING,
                onboardingStep = DesktopOnboardingStep.VALUE_PROP,
                authError = null,
            )
        }
    }

    fun confirmHomeLayoutChoice(mode: DesktopHomeViewMode) {
        client.homeViewMode = mode
        client.homeLayoutChosen = true
        uiState.update {
            it.copy(
                homeViewMode = mode,
                showHomeLayoutChooser = false,
            )
        }
    }
}
