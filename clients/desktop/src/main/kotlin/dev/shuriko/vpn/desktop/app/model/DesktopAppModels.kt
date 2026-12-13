package dev.shuriko.vpn.desktop.app.model

import dev.shuriko.vpn.connect.BillingInterval
import dev.shuriko.vpn.connect.DynamicBillingCatalog
import dev.shuriko.vpn.connect.QuotaSnapshot
import dev.shuriko.vpn.desktop.core.i18n.DesktopAppLanguage
import dev.shuriko.vpn.desktop.core.network.DesktopGoogleOAuthPurpose

enum class DesktopScreen {
    ONBOARDING,
    AUTH,
    HOME,
    SETTINGS,
    PRO,
}

enum class DesktopAuthMode {
    SIGN_IN,
    CREATE_ACCOUNT,
}

enum class DesktopOnboardingStep(val index: Int) {
    VALUE_PROP(0),
    PERSONALIZATION(1),
    TRUST(2),
    PERMISSIONS(3),
    PAYWALL(4);

    companion object {
        const val TOTAL_STEPS = 5
    }
}

sealed interface DesktopProPlansState {
    data object Loading : DesktopProPlansState
    data class Ready(val catalog: DynamicBillingCatalog) : DesktopProPlansState
    data class WebPurchaseLink(val checkoutUrl: String) : DesktopProPlansState
    data object Unavailable : DesktopProPlansState
}

data class DesktopAuthResult(
    val success: Boolean,
    val plan: String = "free",
    val errorMessage: String? = null,
    val quota: QuotaSnapshot? = null,
    val hasPassword: Boolean = true,
    val googleLinked: Boolean = false,
)

data class DesktopGoogleBrowserState(
    val purpose: DesktopGoogleOAuthPurpose,
    val authorizeUrl: String? = null,
    val finalizing: Boolean = false,
)

data class DesktopAppUiState(
    val screen: DesktopScreen = DesktopScreen.ONBOARDING,
    val onboardingStep: DesktopOnboardingStep = DesktopOnboardingStep.VALUE_PROP,
    val selectedUseCases: Set<DesktopVpnUseCase> = emptySet(),
    val wireGuardInstalled: Boolean = false,
    val wireGuardInstalling: Boolean = false,
    val wireGuardInstallMessage: String? = null,
    val wireGuardInstallError: Boolean = false,
    val showWireGuardInstallModal: Boolean = false,
    val homeViewMode: DesktopHomeViewMode = DesktopHomeViewMode.MAP,
    val showHomeLayoutChooser: Boolean = false,
    val showVpnDisclosure: Boolean = false,
    val showQuotaExceededModal: Boolean = false,
    val showServerSheet: Boolean = false,
    val appLanguage: DesktopAppLanguage = DesktopAppLanguage.SYSTEM,
    val themeMode: DesktopThemeMode = DesktopThemeMode.SYSTEM,
    val authMode: DesktopAuthMode = DesktopAuthMode.SIGN_IN,
    val email: String = "",
    val isGuest: Boolean = false,
    val hasPassword: Boolean = true,
    val googleLinked: Boolean = false,
    val plan: String = "free",
    val subscriptionChecked: Boolean = false,
    val authLoading: Boolean = false,
    val authError: String? = null,
    val googleBrowserState: DesktopGoogleBrowserState? = null,
    val connectionPhase: DesktopConnectionPhase = DesktopConnectionPhase.IDLE,
    val failureReason: DesktopFailureReason = DesktopFailureReason.NONE,
    val statusMessage: String = "",
    val tokenExpiresAtMs: Long? = null,
    val warnSoon: Boolean = false,
    val telemetry: DesktopTelemetryState = DesktopTelemetryState(),
    val quota: DesktopQuotaState = DesktopQuotaState(),
    val serversState: DesktopServersListState = DesktopServersListState.Loading,
    val servers: List<DesktopServerNode> = emptyList(),
    val selectedServerId: String? = null,
    val focusedMapServerId: String? = null,
    val autoSelectServer: Boolean = true,
    val serverSearchQuery: String = "",
    val serverFilter: DesktopServerFilter = DesktopServerFilter.ALL,
    val killSwitch: Boolean = true,
    val vpnProtocol: DesktopVpnProtocolOption = DesktopVpnProtocolOption.AUTOMATIC,
    val localNetworkOption: DesktopLocalNetworkOption = DesktopLocalNetworkOption.REACHABLE,
    val dnsServerOption: DesktopDnsServerOption = DesktopDnsServerOption.NODE_UNBOUND,
    val diagnosticsEnabled: Boolean = false,
    val proPlansState: DesktopProPlansState = DesktopProPlansState.Loading,
    val selectedBillingInterval: BillingInterval = BillingInterval.YEARLY,
    val proBusy: Boolean = false,
    val proPolling: Boolean = false,
    val proCheckoutUrl: String? = null,
    val proManagementUrl: String? = null,
    val proMessage: String? = null,
    val proError: Boolean = false,
    val settingsBannerMessage: String? = null,
    val deleteAccountLoading: Boolean = false,
    val deleteAccountError: String? = null,
    val upgradeAccountLoading: Boolean = false,
    val upgradeAccountError: String? = null,
) {
    /** Upgrade badge only. Hidden until billing confirms the account, and hidden again when it is paid. */
    val showProUpgradeBadge: Boolean
        get() = subscriptionChecked && plan != "paid"

    val authGoogleState: DesktopGoogleBrowserState?
        get() = googleBrowserState?.takeIf { it.purpose == DesktopGoogleOAuthPurpose.LOGIN }

    val upgradeGoogleState: DesktopGoogleBrowserState?
        get() = googleBrowserState?.takeIf { it.purpose == DesktopGoogleOAuthPurpose.UPGRADE }

    val deleteGoogleState: DesktopGoogleBrowserState?
        get() = googleBrowserState?.takeIf { it.purpose == DesktopGoogleOAuthPurpose.DELETE }

    val useGoogleReauthForDelete: Boolean
        get() = !isGuest && !hasPassword && googleLinked
}
