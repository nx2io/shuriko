package dev.shuriko.vpn.desktop.core.tunnel

import dev.shuriko.vpn.connect.ConnectInput
import dev.shuriko.vpn.connect.ConnectStep
import dev.shuriko.vpn.connect.DesktopKillSwitchDriver
import dev.shuriko.vpn.connect.DesktopWgInstallResult
import dev.shuriko.vpn.connect.KillSwitchMode
import dev.shuriko.vpn.connect.KillSwitchPolicy
import dev.shuriko.vpn.connect.KillSwitchProtocol
import dev.shuriko.vpn.connect.OsDesktopKillSwitchDriver
import dev.shuriko.vpn.connect.WgKeyPair
import dev.shuriko.vpn.connect.buildMultiplatformWireGuardConfig
import dev.shuriko.vpn.connect.connectStep
import dev.shuriko.vpn.connect.resolveAllowedIps
import dev.shuriko.vpn.desktop.app.model.DesktopConnectResult
import dev.shuriko.vpn.desktop.app.model.DesktopFailureReason
import dev.shuriko.vpn.desktop.core.network.DesktopHttpClient
import dev.shuriko.vpn.desktop.core.network.DesktopHttpClient.Companion.extractJsonString
import dev.shuriko.vpn.desktop.core.platform.DesktopTunnelDriver
import dev.shuriko.vpn.desktop.core.storage.DesktopSettingsStore
import dev.shuriko.vpn.token.UnusedBlindToken

/**
 * Manages WireGuard exit-node session negotiation, ephemeral X25519 key generation,
 * OS-level kill-switch enforcement (including scoped control-plane token recovery when all
 * spare tokens have expired), live reconfiguration, disconnect, and orphan cleanup.
 */
class DesktopTunnelManager(
    private val http: DesktopHttpClient,
    private val settingsStore: DesktopSettingsStore,
    private val blindTokenClient: DesktopBlindTokenClient,
    private val tunnelDriver: DesktopTunnelDriver,
    private val killSwitchDriver: DesktopKillSwitchDriver = NoOpDesktopKillSwitchDriver(),
    private val appUidProvider: () -> Int? = OsDesktopKillSwitchDriver::detectCurrentProcessUid,
    private val appExecutableProvider: () -> String? = OsDesktopKillSwitchDriver::detectCurrentExecutablePath,
) {
    private data class NegotiatedSession(
        val privateKey: String,
        val address: String,
        val defaultDns: String,
        val serverPublicKey: String,
        val endpoint: String,
    )

    @Volatile
    private var lastNegotiated: NegotiatedSession? = null

    @Volatile
    private var tunnelStarted: Boolean = false

    fun isWireGuardInstalled(): Boolean = tunnelDriver.isWireGuardInstalled()

    fun installWireGuard(): DesktopWgInstallResult = tunnelDriver.installWireGuard()

    fun isTunnelActive(): Boolean? = tunnelDriver.isTunnelActive()

    fun trafficTotals(): Pair<Long, Long>? = tunnelDriver.trafficTotals()

    fun latestHandshakeEpochMillis(): Long? = tunnelDriver.latestHandshakeEpochMillis()

    fun currentKillSwitchPolicy(): KillSwitchPolicy = killSwitchDriver.currentPolicy

    fun isWarnSoon(nowMs: Long = System.currentTimeMillis()): Boolean =
        connectStep(ConnectInput(settingsStore.plan, settingsStore.tokenExpiresAtMs, nowMs)) == ConnectStep.WARN_SOON

    fun connectToNode(
        agentUrl: String,
        dnsOverride: String? = settingsStore.dnsValue,
        lanBypassEnabled: Boolean = settingsStore.lanBypass,
        forceFreshToken: Boolean = false,
    ): DesktopConnectResult {
        if (!tunnelDriver.isWireGuardInstalled()) {
            return DesktopConnectResult(false, DesktopFailureReason.WIREGUARD_MISSING)
        }

        val killSwitchEnabled = settingsStore.killSwitch
        val wasArmed = killSwitchDriver.currentPolicy.mode != KillSwitchMode.DISARMED
        val nowMs = System.currentTimeMillis()

        // Pre-warm control-plane & agent IPs while network is still reachable (not yet blackholed)
        if (!wasArmed) {
            runCatching { http.prewarmHost(http.apiBase) }
            runCatching { http.prewarmHost(agentUrl) }
        }

        // 1. Acquire a valid blind token:
        //    a) Reuse cached non-expired token unless forceFreshToken=true
        //    b) Pop a valid spare token from SpareTokenPool (zero control-plane round-trip!)
        //    c) If all spares are expired/missing, enter ARMED_TOKEN_RECOVERY (if kill switch
        //       is armed) allowing ONLY this process to reach the cached control-plane IP:port
        //       over TCP with zero OS DNS queries!
        val sparePool = settingsStore.loadSpareTokenPool()
        val cached = if (!forceFreshToken) settingsStore.readCachedBlindToken() else null
        val step = connectStep(ConnectInput(settingsStore.plan, settingsStore.tokenExpiresAtMs, nowMs))
        val cachedStillUsable = cached != null && step == ConnectStep.CONNECT &&
            (cached.expiresAtMs == null || cached.expiresAtMs > nowMs + UnusedBlindToken.DEFAULT_MIN_REMAINING_MS)

        var selectedPrepared: String? = null
        var selectedSignature: String? = null
        var selectedInfo: String? = null
        var ephemeralKeys: WgKeyPair

        if (cachedStillUsable) {
            val nonNullCached = requireNotNull(cached)
            selectedPrepared = nonNullCached.prepared
            selectedSignature = nonNullCached.signature
            selectedInfo = nonNullCached.info
            ephemeralKeys = runCatching { WgKeyPair.fromPrivateKeyBase64(nonNullCached.wgPrivateKey) }
                .getOrElse { WgKeyPair.generate() }
        } else {
            val spare = sparePool.popValid(nowMs)
            if (spare != null) {
                settingsStore.saveSpareTokenPool(sparePool)
                selectedPrepared = spare.prepared
                selectedSignature = spare.signature
                selectedInfo = spare.info
                ephemeralKeys = WgKeyPair.generate()
                settingsStore.saveCachedBlindToken(
                    prepared = spare.prepared,
                    signature = spare.signature,
                    info = spare.info,
                    wgPrivateKey = ephemeralKeys.privateKeyBase64,
                    expiresAtMs = spare.expiresAtMs,
                )
            } else {
                // No valid spare exists (all expired or empty): must contact control plane!
                val usePinnedRecovery = killSwitchEnabled && wasArmed
                if (usePinnedRecovery) {
                    applyTokenRecoveryKillSwitch(agentUrl = agentUrl, lanBypass = lanBypassEnabled)
                }
                val (tokenOutcome, freshToken) = blindTokenClient.obtainUnusedToken(
                    pinnedIpMode = usePinnedRecovery,
                )
                if (tokenOutcome != DesktopFailureReason.NONE || freshToken == null) {
                    if (usePinnedRecovery) {
                        enterKillSwitchLockdown(lanBypassEnabled)
                    }
                    return DesktopConnectResult(
                        connected = false,
                        failureReason = tokenOutcome,
                        quotaExceeded = tokenOutcome == DesktopFailureReason.QUOTA_EXCEEDED,
                    )
                }
                selectedPrepared = freshToken.prepared
                selectedSignature = freshToken.signature
                selectedInfo = freshToken.info
                ephemeralKeys = WgKeyPair.generate()
                settingsStore.saveCachedBlindToken(
                    prepared = freshToken.prepared,
                    signature = freshToken.signature,
                    info = freshToken.info,
                    wgPrivateKey = ephemeralKeys.privateKeyBase64,
                    expiresAtMs = freshToken.expiresAtMs,
                )
            }
        }

        // Negotiate WireGuard peer with exit-node agent (using pinned recovery rules if armed)
        val needAgentRecoveryRule = killSwitchEnabled &&
            (wasArmed || killSwitchDriver.currentPolicy.mode != KillSwitchMode.DISARMED)
        if (needAgentRecoveryRule) {
            applyTokenRecoveryKillSwitch(agentUrl = agentUrl, lanBypass = lanBypassEnabled)
        }

        val sessionBody =
            """{"message":"$selectedPrepared","signature":"$selectedSignature","info":"$selectedInfo","wgPublicKey":"${ephemeralKeys.publicKeyBase64}"}"""
        val nodeRes = http.exchangeUrl(
            url = "${agentUrl.trimEnd('/')}/v1/session",
            method = "POST",
            json = sessionBody,
            includeAuth = false,
            pinnedIpMode = needAgentRecoveryRule,
        )
        if (nodeRes.status == 0) {
            if (killSwitchEnabled && wasArmed) enterKillSwitchLockdown(lanBypassEnabled)
            return DesktopConnectResult(false, DesktopFailureReason.SERVER_UNREACHABLE)
        }
        if (nodeRes.status == 401 || nodeRes.status == 403 || nodeRes.status == 409) {
            settingsStore.clearCachedToken()
            if (cachedStillUsable && !forceFreshToken) {
                return connectToNode(
                    agentUrl = agentUrl,
                    dnsOverride = dnsOverride,
                    lanBypassEnabled = lanBypassEnabled,
                    forceFreshToken = true,
                )
            }
            if (killSwitchEnabled && wasArmed) enterKillSwitchLockdown(lanBypassEnabled)
            return DesktopConnectResult(false, DesktopFailureReason.TOKEN_EXPIRED)
        }
        if (nodeRes.status != 200) {
            if (killSwitchEnabled && wasArmed) enterKillSwitchLockdown(lanBypassEnabled)
            return DesktopConnectResult(false, DesktopFailureReason.SERVER_UNREACHABLE)
        }

        val session = NegotiatedSession(
            privateKey = ephemeralKeys.privateKeyBase64,
            address = extractJsonString(nodeRes.body, "address")
                ?: return DesktopConnectResult(false, DesktopFailureReason.GENERIC),
            defaultDns = extractJsonString(nodeRes.body, "dns") ?: "10.8.0.1",
            serverPublicKey = extractJsonString(nodeRes.body, "serverPublicKey")
                ?: return DesktopConnectResult(false, DesktopFailureReason.GENERIC),
            endpoint = extractJsonString(nodeRes.body, "endpoint")
                ?: return DesktopConnectResult(false, DesktopFailureReason.GENERIC),
        )
        lastNegotiated = session

        val configText = buildTunnelConfig(
            privateKey = session.privateKey,
            session = session,
            dnsOverride = dnsOverride,
            lanBypassEnabled = lanBypassEnabled,
        )

        // Arm (or tighten from ARMED_TOKEN_RECOVERY -> ARMED_TUNNEL_ACTIVE) the OS-level
        // kill switch BEFORE tearing down any old WireGuard interface and bringing up the new one,
        // revoking the temporary control-plane/agent TCP exception and guaranteeing zero leak
        // during the stop() -> start() transition.
        if (killSwitchEnabled) {
            applyActiveTunnelKillSwitch(
                exitEndpointStr = session.endpoint,
                lanBypass = lanBypassEnabled,
            )
        }

        // Tear down any existing tunnel interface while the OS firewall holds all non-tunnel traffic blocked
        if (tunnelStarted || tunnelDriver.isTunnelActive() == true) {
            val stoppedOld = tunnelDriver.stop()
            if (!stoppedOld && tunnelDriver.isTunnelActive() == true) {
                return DesktopConnectResult(false, DesktopFailureReason.TUNNEL_START_FAILED)
            }
            tunnelStarted = false
        }

        val started = tunnelDriver.start(configText)
        tunnelStarted = started
        if (started) {
            // Re-apply active kill switch with resolved interface name (e.g. utunX on macOS)
            if (killSwitchEnabled) {
                applyActiveTunnelKillSwitch(
                    exitEndpointStr = session.endpoint,
                    lanBypass = lanBypassEnabled,
                )
            }
            return DesktopConnectResult(true)
        }

        if (killSwitchEnabled) {
            if (wasArmed) {
                enterKillSwitchLockdown(lanBypassEnabled)
            } else {
                killSwitchDriver.disarm()
            }
        }
        val reason = if (!tunnelDriver.isWireGuardInstalled()) {
            DesktopFailureReason.WIREGUARD_MISSING
        } else {
            DesktopFailureReason.TUNNEL_START_FAILED
        }
        return DesktopConnectResult(false, reason)
    }

    fun reconfigureActiveTunnel(): Boolean {
        val session = lastNegotiated ?: return false
        val lanBypass = settingsStore.lanBypass
        if (settingsStore.killSwitch) {
            applyActiveTunnelKillSwitch(
                exitEndpointStr = session.endpoint,
                lanBypass = lanBypass,
            )
        }
        val configText = buildTunnelConfig(
            privateKey = session.privateKey,
            session = session,
            dnsOverride = settingsStore.dnsValue,
            lanBypassEnabled = lanBypass,
        )
        val ok = tunnelDriver.reconfigure(configText)
        tunnelStarted = ok
        if (!ok && settingsStore.killSwitch) {
            enterKillSwitchLockdown(lanBypass)
        }
        return ok
    }

    fun enterKillSwitchLockdown(lanBypass: Boolean = settingsStore.lanBypass): Boolean {
        if (!settingsStore.killSwitch) {
            return killSwitchDriver.disarm()
        }
        return killSwitchDriver.apply(
            KillSwitchPolicy(
                mode = KillSwitchMode.ARMED_BLACKHOLE,
                tunnelInterface = tunnelDriver.tunnelInterfaceName(),
                lanBypass = lanBypass,
            ),
        )
    }

    fun syncKillSwitchSetting(enabled: Boolean): Boolean {
        if (!enabled) {
            return killSwitchDriver.disarm()
        }
        val session = lastNegotiated
        return if (tunnelStarted && session != null) {
            applyActiveTunnelKillSwitch(session.endpoint, settingsStore.lanBypass)
        } else {
            true
        }
    }

    fun disconnect(): Boolean {
        val stopped = tunnelDriver.stop()
        if (stopped) {
            tunnelStarted = false
            lastNegotiated = null
            killSwitchDriver.disarm()
        }
        return stopped
    }

    fun cleanupOrphanedTunnel(): Boolean {
        val cleaned = tunnelDriver.cleanupOrphanedTunnel()
        killSwitchDriver.disarm()
        if (tunnelDriver.isTunnelActive() != true) {
            tunnelStarted = false
            lastNegotiated = null
        }
        return cleaned
    }

    private fun applyActiveTunnelKillSwitch(exitEndpointStr: String, lanBypass: Boolean): Boolean {
        val exitEp = OsDesktopKillSwitchDriver.parseEndpointString(exitEndpointStr, KillSwitchProtocol.UDP)
        return killSwitchDriver.apply(
            KillSwitchPolicy(
                mode = KillSwitchMode.ARMED_TUNNEL_ACTIVE,
                tunnelInterface = tunnelDriver.tunnelInterfaceName(),
                exitEndpoint = exitEp,
                lanBypass = lanBypass,
            ),
        )
    }

    private fun applyTokenRecoveryKillSwitch(agentUrl: String, lanBypass: Boolean): Boolean {
        val cpEndpoints = http.addressCache.getCachedEndpointsForUrl(http.apiBase, allowStale = true)
        val agentEndpoints = http.addressCache.getCachedEndpointsForUrl(agentUrl, allowStale = true)
        return killSwitchDriver.apply(
            KillSwitchPolicy(
                mode = KillSwitchMode.ARMED_TOKEN_RECOVERY,
                tunnelInterface = tunnelDriver.tunnelInterfaceName(),
                exitEndpoint = lastNegotiated?.endpoint?.let {
                    OsDesktopKillSwitchDriver.parseEndpointString(it, KillSwitchProtocol.UDP)
                },
                lanBypass = lanBypass,
                controlPlaneEndpoints = cpEndpoints,
                agentEndpoints = agentEndpoints,
                appUid = appUidProvider(),
                appExecutablePath = appExecutableProvider(),
            ),
        )
    }

    private fun buildTunnelConfig(
        privateKey: String,
        session: NegotiatedSession,
        dnsOverride: String?,
        lanBypassEnabled: Boolean,
    ): String {
        val effectiveDns = dnsOverride?.takeIf { it.isNotBlank() } ?: session.defaultDns
        val allowedIps = resolveAllowedIps(
            targetOs = tunnelDriver.hostOs,
            lanBypassEnabled = lanBypassEnabled,
            dns = effectiveDns,
        )
        return buildMultiplatformWireGuardConfig(
            privateKey = privateKey,
            address = session.address,
            dns = effectiveDns,
            peerPublicKey = session.serverPublicKey,
            endpoint = session.endpoint,
            allowedIps = allowedIps,
            targetOs = tunnelDriver.hostOs,
        )
    }
}

class NoOpDesktopKillSwitchDriver : DesktopKillSwitchDriver {
    @Volatile
    override var currentPolicy: KillSwitchPolicy = KillSwitchPolicy(mode = KillSwitchMode.DISARMED)
        private set

    override fun apply(policy: KillSwitchPolicy): Boolean {
        currentPolicy = policy
        return true
    }
}
