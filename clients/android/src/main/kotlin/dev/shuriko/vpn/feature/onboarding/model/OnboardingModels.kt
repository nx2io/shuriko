package dev.shuriko.vpn.feature.onboarding.model

import androidx.annotation.StringRes
import androidx.compose.runtime.Immutable
import com.revenuecat.purchases.Offering
import dev.shuriko.vpn.BuildConfig
import dev.shuriko.vpn.R

/**
 * Runtime configuration for the onboarding flow.
 *
 * `paywallDismissible` defaults to `true` and can be toggled to `false` (hard paywall) via
 * `PAYWALL_DISMISSIBLE=false` in `.env` or `-PpaywallDismissible=false` at build time
 * without editing Kotlin code.
 */
object OnboardingConfig {
    val paywallDismissible: Boolean = BuildConfig.PAYWALL_DISMISSIBLE
}

enum class OnboardingStep(
    val stepNumber: Int,
    val analyticsName: String,
) {
    VALUE_PROP(stepNumber = 1, analyticsName = "value_prop"),
    PERSONALIZATION(stepNumber = 2, analyticsName = "personalization"),
    TRUST(stepNumber = 3, analyticsName = "trust"),
    PERMISSIONS(stepNumber = 4, analyticsName = "permissions"),
    PAYWALL(stepNumber = 5, analyticsName = "paywall"),
    ;

    fun next(): OnboardingStep? = entries.getOrNull(ordinal + 1)
    fun previous(): OnboardingStep? = entries.getOrNull(ordinal - 1)

    companion object {
        val totalSteps: Int = entries.size
    }
}

enum class VpnUseCase(
    val storageKey: String,
    @StringRes val titleRes: Int,
    @StringRes val descRes: Int,
) {
    STREAMING(
        storageKey = "streaming",
        titleRes = R.string.onboarding_goal_streaming_title,
        descRes = R.string.onboarding_goal_streaming_desc,
    ),
    TRAVEL(
        storageKey = "travel",
        titleRes = R.string.onboarding_goal_travel_title,
        descRes = R.string.onboarding_goal_travel_desc,
    ),
    PUBLIC_WIFI(
        storageKey = "public_wifi",
        titleRes = R.string.onboarding_goal_public_wifi_title,
        descRes = R.string.onboarding_goal_public_wifi_desc,
    ),
    PRIVACY(
        storageKey = "privacy",
        titleRes = R.string.onboarding_goal_privacy_title,
        descRes = R.string.onboarding_goal_privacy_desc,
    ),
    GAMING(
        storageKey = "gaming",
        titleRes = R.string.onboarding_goal_gaming_title,
        descRes = R.string.onboarding_goal_gaming_desc,
    ),
    ;

    companion object {
        fun fromKeys(keys: Set<String>): Set<VpnUseCase> =
            entries.filter { it.storageKey in keys }.toSet()
    }
}

sealed interface OnboardingPaywallState {
    data object Loading : OnboardingPaywallState
    data class Ready(
        val offering: Offering,
    ) : OnboardingPaywallState
    data class Error(
        val diagnostic: String?,
    ) : OnboardingPaywallState
}

@Immutable
data class OnboardingUiState(
    val currentStep: OnboardingStep = OnboardingStep.VALUE_PROP,
    val selectedUseCases: Set<VpnUseCase> = emptySet(),
    val vpnPermissionGranted: Boolean = false,
    val vpnPermissionDeclined: Boolean = false,
    val notificationPermissionGranted: Boolean = false,
    val notificationPermissionDeclined: Boolean = false,
    val paywallDismissible: Boolean = OnboardingConfig.paywallDismissible,
    val paywallState: OnboardingPaywallState = OnboardingPaywallState.Loading,
    val paywallBusy: Boolean = false,
    val paywallStatusMessage: String? = null,
    val paywallStatusIsError: Boolean = false,
)
