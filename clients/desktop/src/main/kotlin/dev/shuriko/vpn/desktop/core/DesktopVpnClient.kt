package dev.shuriko.vpn.desktop.core

import dev.shuriko.vpn.connect.BillingEntitlementStatus
import dev.shuriko.vpn.connect.BillingInterval
import dev.shuriko.vpn.connect.DesktopKillSwitchDriver
import dev.shuriko.vpn.connect.DesktopWgInstallResult
import dev.shuriko.vpn.connect.DynamicBillingCatalog
import dev.shuriko.vpn.connect.OsDesktopKillSwitchDriver
import dev.shuriko.vpn.connect.QuotaSnapshot
import dev.shuriko.vpn.connect.StripeCheckoutSession
import dev.shuriko.vpn.connect.TargetOs
import dev.shuriko.vpn.desktop.core.tunnel.NoOpDesktopKillSwitchDriver
import dev.shuriko.vpn.desktop.app.model.DesktopAuthMode
import dev.shuriko.vpn.desktop.core.i18n.DesktopAppLanguage
import dev.shuriko.vpn.desktop.app.model.DesktopAuthResult
import dev.shuriko.vpn.desktop.app.model.DesktopConnectResult
import dev.shuriko.vpn.desktop.app.model.DesktopDnsServerOption
import dev.shuriko.vpn.desktop.app.model.DesktopLocalNetworkOption
import dev.shuriko.vpn.desktop.app.model.DesktopServerNode
import dev.shuriko.vpn.desktop.app.model.DesktopServersFetchResult
import dev.shuriko.vpn.desktop.app.model.DesktopThemeMode
import dev.shuriko.vpn.desktop.app.model.DesktopVpnProtocolOption
import dev.shuriko.vpn.desktop.app.model.DesktopVpnUseCase
import dev.shuriko.vpn.desktop.core.network.DesktopAuthApi
import dev.shuriko.vpn.desktop.core.network.DesktopBillingApi
import dev.shuriko.vpn.desktop.core.network.DesktopGoogleOAuthPurpose
import dev.shuriko.vpn.desktop.core.network.DesktopGoogleOAuthStartResult
import dev.shuriko.vpn.desktop.core.network.DesktopHttpClient
import dev.shuriko.vpn.desktop.core.network.DesktopOAuthLoopbackListener
import dev.shuriko.vpn.desktop.core.network.DesktopServersApi
import dev.shuriko.vpn.desktop.core.network.JvmDesktopOAuthLoopbackListener
import dev.shuriko.vpn.desktop.core.platform.DesktopNetworkProbe
import dev.shuriko.vpn.desktop.core.platform.DesktopSystemBridge
import dev.shuriko.vpn.desktop.core.platform.DesktopTunnelDriver
import dev.shuriko.vpn.desktop.core.platform.GoEngineTunnelDriver
import dev.shuriko.vpn.desktop.core.platform.JvmDesktopNetworkProbe
import dev.shuriko.vpn.desktop.core.platform.JvmDesktopSystemBridge
import dev.shuriko.vpn.desktop.core.platform.LinuxHelperClient
import dev.shuriko.vpn.desktop.core.platform.WgCliDesktopTunnelDriver
import dev.shuriko.vpn.protocol.VpnProtocol
import dev.shuriko.vpn.desktop.core.storage.DesktopSettingsStore
import dev.shuriko.vpn.desktop.core.tunnel.DesktopBlindTokenClient
import dev.shuriko.vpn.desktop.core.tunnel.DesktopTunnelManager

/**
 * Slim core composition root assembling storage, platform bridges, network APIs,
 * blind-token cryptography, and the WireGuard tunnel manager.
 */
class DesktopVpnClient(
    val apiBase: String = System.getenv("VPN_API_BASE") ?: "https://api.shuriko.cc",
    val webBaseUrl: String = System.getenv("SHURIKO_WEB_BASE") ?: "https://shuriko.cc",
    val settingsStore: DesktopSettingsStore = DesktopSettingsStore(),
    private val linuxHelperClient: LinuxHelperClient? = if (dev.shuriko.vpn.connect.DesktopWgCliDriver.detectHostOs() == TargetOs.LINUX) LinuxHelperClient() else null,
    val tunnelDriver: DesktopTunnelDriver = GoEngineTunnelDriver(linuxHelper = linuxHelperClient),
    val killSwitchDriver: DesktopKillSwitchDriver = if (tunnelDriver is WgCliDesktopTunnelDriver || tunnelDriver is GoEngineTunnelDriver) {
        OsDesktopKillSwitchDriver(
            os = tunnelDriver.hostOs,
            linuxHelperNftApplier = linuxHelperClient?.let { helper -> { rules -> helper.applyNftables(rules) } },
        )
    } else {
        NoOpDesktopKillSwitchDriver()
    },
    val systemBridge: DesktopSystemBridge = JvmDesktopSystemBridge(tunnelDriver.hostOs),
    val networkProbe: DesktopNetworkProbe = JvmDesktopNetworkProbe(tunnelDriver.hostOs),
    private val googleLoopbackFactory: (expectedState: String, purpose: DesktopGoogleOAuthPurpose) -> DesktopOAuthLoopbackListener =
        { state, purpose -> JvmDesktopOAuthLoopbackListener(state, purpose) },
) {
    val httpClient: DesktopHttpClient = DesktopHttpClient(apiBase = apiBase, settingsStore = settingsStore)
    val authApi: DesktopAuthApi = DesktopAuthApi(httpClient, settingsStore, tunnelDriver)
    val serversApi: DesktopServersApi = DesktopServersApi(httpClient, networkProbe)
    val billingApi: DesktopBillingApi = DesktopBillingApi(httpClient, settingsStore, systemBridge)
    val blindTokenClient: DesktopBlindTokenClient = DesktopBlindTokenClient(httpClient, settingsStore)
    val tunnelManager: DesktopTunnelManager = DesktopTunnelManager(
        http = httpClient,
        settingsStore = settingsStore,
        blindTokenClient = blindTokenClient,
        tunnelDriver = tunnelDriver,
        killSwitchDriver = killSwitchDriver,
    )

    val hostOs: TargetOs = tunnelDriver.hostOs

    val privacyPolicyUrl: String get() = "${webBaseUrl.trimEnd('/')}/privacy"
    val termsOfUseUrl: String get() = "${webBaseUrl.trimEnd('/')}/terms"
    val dataSafetyUrl: String get() = "${webBaseUrl.trimEnd('/')}/data-safety"
    val deletionPortalUrl: String get() = "${webBaseUrl.trimEnd('/')}/delete-account"
    val githubUrl: String get() = "https://github.com/nx2io/shuriko"
    val xUrl: String get() = "https://x.com/ShurikoVPN"
    val supportEmailUrl: String get() = "mailto:support@shuriko.cc"
    val privacyEmailUrl: String get() = "mailto:privacy@shuriko.cc"
    val bugsEmailUrl: String get() = "mailto:bugs@shuriko.cc"
    val feedbackEmailUrl: String get() = "mailto:feedback@shuriko.cc"

    val deviceId: String get() = settingsStore.deviceId
    var onboardingCompleted: Boolean by settingsStore::onboardingCompleted
    var appLanguage: DesktopAppLanguage by settingsStore::appLanguage
    var vpnDisclosureAccepted: Boolean by settingsStore::vpnDisclosureAccepted
    var autoSelectServer: Boolean by settingsStore::autoSelectServer
    var diagnosticsEnabled: Boolean by settingsStore::diagnosticsEnabled
    var selectedUseCases: Set<DesktopVpnUseCase> by settingsStore::selectedUseCases
    var sessionToken: String? by settingsStore::sessionToken
    var email: String by settingsStore::email
    var isGuest: Boolean by settingsStore::isGuest
    var hasPassword: Boolean by settingsStore::hasPassword
    var googleLinked: Boolean by settingsStore::googleLinked
    var plan: String by settingsStore::plan
    var killSwitch: Boolean by settingsStore::killSwitch
    var lanBypass: Boolean by settingsStore::lanBypass
    var localNetworkOption: DesktopLocalNetworkOption by settingsStore::localNetworkOption
    var dnsValue: String by settingsStore::dnsValue
    var dnsServerOption: DesktopDnsServerOption by settingsStore::dnsServerOption
    var vpnProtocol: DesktopVpnProtocolOption by settingsStore::vpnProtocol
    var themeMode: DesktopThemeMode by settingsStore::themeMode
    var selectedServerId: String? by settingsStore::selectedServerId
    val tokenExpiresAtMs: Long? get() = settingsStore.tokenExpiresAtMs

    fun isWireGuardInstalled(): Boolean = tunnelManager.isWireGuardInstalled()
    fun installWireGuard(): DesktopWgInstallResult = tunnelManager.installWireGuard()
    fun trafficTotals(): Pair<Long, Long>? = tunnelManager.trafficTotals()
    fun isWarnSoon(nowMs: Long = System.currentTimeMillis()): Boolean = tunnelManager.isWarnSoon(nowMs)
    fun resetSettingsToDefaults() = settingsStore.resetSettingsToDefaults()

    fun authenticate(
        rawEmail: String,
        password: String,
        mode: DesktopAuthMode = DesktopAuthMode.SIGN_IN,
    ): DesktopAuthResult = authApi.authenticate(rawEmail, password, mode)

    fun continueAsGuest(): DesktopAuthResult = authApi.continueAsGuest()
    fun upgradeGuestAccount(rawEmail: String, password: String): DesktopAuthResult = authApi.upgradeGuestAccount(rawEmail, password)
    fun startDesktopGoogleOAuth(
        purpose: DesktopGoogleOAuthPurpose,
        loopbackPort: Int,
        codeChallenge: String,
        clientState: String,
    ): DesktopGoogleOAuthStartResult = authApi.startDesktopGoogleOAuth(purpose, loopbackPort, codeChallenge, clientState)
    fun completeDesktopGoogleOAuth(
        purpose: DesktopGoogleOAuthPurpose,
        handoffCode: String,
        codeVerifier: String,
    ): DesktopAuthResult = authApi.completeDesktopGoogleOAuth(purpose, handoffCode, codeVerifier)
    fun createGoogleOAuthLoopbackListener(
        expectedState: String,
        purpose: DesktopGoogleOAuthPurpose,
    ): DesktopOAuthLoopbackListener = googleLoopbackFactory(expectedState, purpose)
    fun logout(finalDeltaBytes: Long = 0L) = authApi.logout(finalDeltaBytes)
    fun deleteAccount(password: String): DesktopAuthResult = authApi.deleteAccount(password)

    fun fetchServersResult(existingPingById: Map<String, Int?> = emptyMap()): DesktopServersFetchResult =
        serversApi.fetchServersResult(existingPingById)

    fun measureServerPing(server: DesktopServerNode): Int? = serversApi.measureServerPing(server)

    fun fetchBillingPlans(): DynamicBillingCatalog? = billingApi.fetchBillingPlans()
    fun fetchWebCheckoutSession(
        interval: BillingInterval = BillingInterval.YEARLY,
        packageId: String? = null,
    ): StripeCheckoutSession? = billingApi.fetchWebCheckoutSession(interval, packageId)

    fun launchWebCheckout(
        interval: BillingInterval = BillingInterval.YEARLY,
        packageId: String? = null,
    ): StripeCheckoutSession? = billingApi.launchWebCheckout(interval, packageId)

    fun verifyWebSubscription(): BillingEntitlementStatus? = billingApi.verifyWebSubscription()
    fun fetchBillingStatus(): BillingEntitlementStatus? = billingApi.fetchBillingStatus()
    fun openManagementPortal(url: String): Boolean = billingApi.openManagementPortal(url)
    fun fetchQuota(): QuotaSnapshot? = billingApi.fetchQuota()
    fun reportQuotaUsage(deltaBytes: Long): QuotaSnapshot? = billingApi.reportQuotaUsage(deltaBytes)

    fun openUrlInBrowser(url: String): Boolean = systemBridge.openUrlInBrowser(url)
    fun copyToClipboard(text: String): Boolean = systemBridge.copyToClipboard(text)

    fun connectToNode(
        agentUrl: String,
        dnsOverride: String? = dnsValue,
        lanBypassEnabled: Boolean = lanBypass,
        forceFreshToken: Boolean = false,
        nodeId: String = agentUrl,
        healthyProtocols: Set<VpnProtocol> = setOf(VpnProtocol.WIREGUARD),
    ): DesktopConnectResult = tunnelManager.connectToNode(
        agentUrl = agentUrl,
        dnsOverride = dnsOverride,
        lanBypassEnabled = lanBypassEnabled,
        forceFreshToken = forceFreshToken,
        nodeId = nodeId,
        healthyProtocols = healthyProtocols,
    )

    fun isTunnelActive(): Boolean? = tunnelManager.isTunnelActive()
    fun latestHandshakeEpochMillis(): Long? = tunnelManager.latestHandshakeEpochMillis()
    fun reconfigureActiveTunnel(): Boolean = tunnelManager.reconfigureActiveTunnel()
    fun enterKillSwitchLockdown(): Boolean = tunnelManager.enterKillSwitchLockdown()
    fun syncKillSwitchSetting(enabled: Boolean): Boolean = tunnelManager.syncKillSwitchSetting(enabled)
    fun disconnect(): Boolean = tunnelManager.disconnect()
    fun cleanupOrphanedTunnel(): Boolean = tunnelManager.cleanupOrphanedTunnel()
}
