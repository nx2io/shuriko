package dev.shuriko.vpn.app.model

import androidx.compose.runtime.Immutable
import dev.shuriko.vpn.connect.BillingInterval
import dev.shuriko.vpn.connect.FREE_MONTHLY_QUOTA_BYTES
import dev.shuriko.vpn.connect.selectOptimalServer
import dev.shuriko.vpn.feature.auth.model.AuthMode
import dev.shuriko.vpn.feature.home.model.HomeViewMode
import dev.shuriko.vpn.feature.pro.model.ProPlansUiState
import dev.shuriko.vpn.feature.servers.model.ServerFilter
import dev.shuriko.vpn.feature.servers.model.ServerNode
import dev.shuriko.vpn.feature.servers.model.ServersListState
import dev.shuriko.vpn.feature.settings.model.DnsServerOption
import dev.shuriko.vpn.feature.settings.model.InstalledAppInfo
import dev.shuriko.vpn.feature.settings.model.LocalNetworkOption
import dev.shuriko.vpn.feature.settings.model.SplitTunnelingMode
import dev.shuriko.vpn.feature.settings.model.VpnProtocolOption
import dev.shuriko.vpn.core.ui.theme.AppLanguage
import dev.shuriko.vpn.core.ui.theme.ThemeMode
import dev.shuriko.vpn.feature.onboarding.model.OnboardingUiState
import java.util.Locale

enum class AppScreen {
    ONBOARDING,
    AUTH,
    HOME,
    SERVERS,
    SETTINGS,
    PRO,
}

@Immutable
data class AppUiState(
    val screen: AppScreen = AppScreen.ONBOARDING,
    val onboardingCompleted: Boolean = false,
    val authReturnToOnboarding: Boolean = false,
    val onboarding: OnboardingUiState = OnboardingUiState(),
    val themeMode: ThemeMode = ThemeMode.SYSTEM,
    val homeViewMode: HomeViewMode = HomeViewMode.MAP,
    val homeLayoutChosen: Boolean = false,
    val isAppLaunching: Boolean = true,
    val appLanguage: AppLanguage = AppLanguage.SYSTEM,
    val vpnProtocol: VpnProtocolOption = VpnProtocolOption.AUTOMATIC,
    val localNetwork: LocalNetworkOption = LocalNetworkOption.REACHABLE,
    val dnsServer: DnsServerOption = DnsServerOption.NODE_UNBOUND,
    val splitTunnelingMode: SplitTunnelingMode = SplitTunnelingMode.DISABLED,
    val includedApps: Set<String> = emptySet(),
    val excludedApps: Set<String> = emptySet(),
    val showSystemApps: Boolean = false,
    val installedApps: List<InstalledAppInfo> = emptyList(),
    val authMode: AuthMode = AuthMode.SIGN_IN,
    val email: String = "",
    val password: String = "",
    val authLoading: Boolean = false,
    val googleAuthLoading: Boolean = false,
    val guestLoading: Boolean = false,
    val authError: String? = null,
    val isGuest: Boolean = false,
    val hasPassword: Boolean = true,
    val googleLinked: Boolean = false,
    val plan: String = "free",
    val tokenExpiresAtMs: Long? = null,
    val warnSoon: Boolean = false,
    val serversState: ServersListState = ServersListState.Loading,
    val isRefreshingServers: Boolean = false,
    val searchQuery: String = "",
    val serverFilter: ServerFilter = ServerFilter.ALL,
    val selectedServer: ServerNode? = null,
    val autoSelectServer: Boolean = true,
    val killSwitch: Boolean = true,
    val hapticFeedback: Boolean = true,
    val diagnosticsEnabled: Boolean = false,
    val statusBanner: String? = null,
    val upgradeDialogVisible: Boolean = false,
    val upgradeModalForPro: Boolean = false,
    val upgradeEmail: String = "",
    val upgradePassword: String = "",
    val upgradeLoading: Boolean = false,
    val upgradeGoogleLoading: Boolean = false,
    val upgradeError: String? = null,
    val deleteDialogVisible: Boolean = false,
    val deletePassword: String = "",
    val deleteLoading: Boolean = false,
    val deleteError: String? = null,
    val proActivating: Boolean = false,
    val stripeCheckoutPending: Boolean = false,
    val vpnDisclosureAccepted: Boolean = false,
    val quotaUsedBytes: Long = 0L,
    val quotaLimitBytes: Long = FREE_MONTHLY_QUOTA_BYTES,
    val quotaResetsAtMs: Long? = null,
    val quotaExceeded: Boolean = false,
    val quotaExceededModalVisible: Boolean = false,
    val selectedBillingInterval: BillingInterval = BillingInterval.YEARLY,
    val proPlansState: ProPlansUiState = ProPlansUiState.Loading,
    val billingAccountToken: String? = null,
    val revenueCatConfigured: Boolean = false,
    val paywallWarmupSettled: Boolean = false,
    val paywallDialogVisible: Boolean = false,
    val customerCenterVisible: Boolean = false,
) {
    val isPaid: Boolean get() = plan == "paid"

    /**
     * Keeps the Home top-bar Pro pill cleanly hidden while RevenueCat offerings & user
     * identification are still warming up for free signed-in users, revealing it smoothly once
     * tapping Pro will present immediately (or once fallback settles).
     */
    val proButtonReady: Boolean
        get() = isPaid || isGuest || !revenueCatConfigured || paywallWarmupSettled

    val allServers: List<ServerNode>
        get() = (serversState as? ServersListState.Success)?.servers.orEmpty()

    val optimalServer: ServerNode?
        get() = selectOptimalServer(allServers.map { it.toAutoCandidate() }, plan)

    val visibleInstalledApps: List<InstalledAppInfo>
        get() = if (showSystemApps) {
            installedApps
        } else {
            installedApps.filter { !it.isSystemApp }
        }

    val filteredServers: List<ServerNode>
        get() {
            val all = (serversState as? ServersListState.Success)?.servers.orEmpty()
            val activeLocale = appLanguage.resolveLocale()
            val query = searchQuery.trim().lowercase(activeLocale)
            return all.filter { node ->
                val matchesFilter = when (serverFilter) {
                    ServerFilter.ALL -> true
                    ServerFilter.LOW_LOAD -> node.load < 50
                }
                val localizedCountry = node.localizedCountryName(activeLocale).lowercase(activeLocale)
                val matchesQuery = query.isEmpty() ||
                    localizedCountry.contains(query) ||
                    node.countryName.lowercase(Locale.US).contains(query) ||
                    node.region.lowercase(Locale.US).contains(query) ||
                    node.id.lowercase(Locale.US).contains(query) ||
                    node.country.lowercase(Locale.US).contains(query)
                matchesFilter && matchesQuery
            }.sortedWith(
                compareBy<ServerNode> { it.autoScore }
                    .thenBy { it.load }
                    .thenBy { it.pingMs ?: Int.MAX_VALUE }
                    .thenBy { it.id },
            )
        }
}
