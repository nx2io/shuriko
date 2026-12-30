package dev.shuriko.vpn.desktop.core.tunnel

import dev.shuriko.vpn.connect.ConnectInput
import dev.shuriko.vpn.connect.ConnectStep
import dev.shuriko.vpn.connect.ControlPlaneAddressCache
import dev.shuriko.vpn.connect.DesktopKillSwitchDriver
import dev.shuriko.vpn.connect.DesktopWgInstallResult
import dev.shuriko.vpn.connect.KillSwitchMode
import dev.shuriko.vpn.connect.KillSwitchPolicy
import dev.shuriko.vpn.connect.KillSwitchProtocol
import dev.shuriko.vpn.connect.OsDesktopKillSwitchDriver
import dev.shuriko.vpn.connect.WgKeyPair
import dev.shuriko.vpn.connect.connectStep
import dev.shuriko.vpn.connect.resolveAllowedIps
import dev.shuriko.vpn.desktop.app.model.DesktopConnectResult
import dev.shuriko.vpn.desktop.app.model.DesktopFailureReason
import dev.shuriko.vpn.desktop.core.network.DesktopHttpClient
import dev.shuriko.vpn.desktop.core.network.DesktopHttpClient.Companion.extractJsonString
import dev.shuriko.vpn.desktop.core.platform.DesktopTunnelDriver
import dev.shuriko.vpn.desktop.core.storage.DesktopSettingsStore
import dev.shuriko.vpn.protocol.AutoProtocolSelector
import dev.shuriko.vpn.protocol.NetworkProtocolCache
import dev.shuriko.vpn.protocol.ProtocolConfigBuilder
import dev.shuriko.vpn.protocol.SessionAssignment
import dev.shuriko.vpn.protocol.SessionResumeState
import dev.shuriko.vpn.protocol.VpnProtocol
import dev.shuriko.vpn.token.BlindTokenTier
import dev.shuriko.vpn.token.UnusedBlindToken
import dev.shuriko.vpn.token.parseTokenInfoMetadata
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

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
        val privateKey: String?,
        val assignment: SessionAssignment,
        val defaultDns: String,
        val endpoint: String,
    )

    @Volatile
    private var lastNegotiated: NegotiatedSession? = null

    @Volatile
    var activeResumeState: SessionResumeState? = null
        private set

    @Volatile
    var activeProtocol: VpnProtocol? = null
        private set

    private val networkProtocolCache = NetworkProtocolCache()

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
        nodeId: String = agentUrl,
        healthyProtocols: Set<VpnProtocol> = setOf(VpnProtocol.WIREGUARD),
    ): DesktopConnectResult {
        if (!tunnelDriver.isWireGuardInstalled()) {
            return DesktopConnectResult(false, DesktopFailureReason.WIREGUARD_MISSING)
        }

        val killSwitchEnabled = settingsStore.killSwitch
        val wasArmed = killSwitchDriver.currentPolicy.mode != KillSwitchMode.DISARMED
        val nowMs = System.currentTimeMillis()
        val preference = settingsStore.vpnProtocol.toProtocolPreference()
        val attemptOrder = AutoProtocolSelector.buildAttemptOrder(
            preference = preference,
            healthyProtocols = healthyProtocols,
            cachedFastest = networkProtocolCache.getFastest("desktop-default", nowMs),
        )
        if (attemptOrder.isEmpty()) {
            return DesktopConnectResult(false, DesktopFailureReason.SERVER_UNREACHABLE)
        }

        // Pre-warm control-plane & agent IPs while network is still reachable (not yet blackholed)
        if (!wasArmed) {
            runCatching { http.prewarmHost(http.apiBase) }
            runCatching { http.prewarmHost(agentUrl) }
        }

        val existingResume = if (!forceFreshToken) {
            activeResumeState?.takeIf { it.canResumeOn(nodeId, nowMs) }
        } else {
            null
        }

        var selectedPrepared: String? = null
        var selectedSignature: String? = null
        var selectedInfo: String? = null
        var ephemeralKeys: WgKeyPair = existingResume?.wgPrivateKey
            ?.let { runCatching { WgKeyPair.fromPrivateKeyBase64(it) }.getOrNull() }
            ?: WgKeyPair.generate()
        var cachedStillUsable = false

        // 1. Only consume/mint a blind token when we cannot resume an existing session on this node.
        if (existingResume == null) {
            val sparePool = settingsStore.loadSpareTokenPool()
            val cached = if (!forceFreshToken) settingsStore.readCachedBlindToken() else null
            val step = connectStep(ConnectInput(settingsStore.plan, settingsStore.tokenExpiresAtMs, nowMs))
            cachedStillUsable = cached != null && step == ConnectStep.CONNECT &&
                (cached.expiresAtMs == null || cached.expiresAtMs > nowMs + UnusedBlindToken.DEFAULT_MIN_REMAINING_MS)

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
        }

        val needAgentRecoveryRule = killSwitchEnabled &&
            (wasArmed || killSwitchDriver.currentPolicy.mode != KillSwitchMode.DISARMED)
        if (needAgentRecoveryRule) {
            applyTokenRecoveryKillSwitch(agentUrl = agentUrl, lanBypass = lanBypassEnabled)
        }

        // 2. Try protocols in Auto/forced order; once a sessionSecret is issued on this node,
        //    any fallback to subsequent protocols uses POST /v1/session/resume (0 extra tokens!).
        var currentSecret: String? = existingResume?.sessionSecret
        var lastFailure: DesktopFailureReason = DesktopFailureReason.SERVER_UNREACHABLE
        var lastAttemptedProtocol: VpnProtocol? = attemptOrder.firstOrNull()
        var lastTunnelError: String? = null

        for (protocol in attemptOrder) {
            lastAttemptedProtocol = protocol
            val isResume = currentSecret != null
            val endpointPath = if (isResume) "/v1/session/resume" else "/v1/session"
            val reqBody = if (isResume) {
                buildJsonObject {
                    put("sessionSecret", currentSecret!!)
                    put("protocol", protocol.wireName)
                    if (protocol == VpnProtocol.WIREGUARD) {
                        put("wgPublicKey", ephemeralKeys.publicKeyBase64)
                    }
                }.toString()
            } else {
                buildJsonObject {
                    selectedPrepared?.let { put("message", it) }
                    selectedSignature?.let { put("signature", it) }
                    selectedInfo?.let { put("info", it) }
                    put("protocol", protocol.wireName)
                    if (protocol == VpnProtocol.WIREGUARD) {
                        put("wgPublicKey", ephemeralKeys.publicKeyBase64)
                    }
                }.toString()
            }

            val nodeRes = http.exchangeUrl(
                url = "${agentUrl.trimEnd('/')}$endpointPath",
                method = "POST",
                json = reqBody,
                includeAuth = false,
                pinnedIpMode = needAgentRecoveryRule,
            )
            if (nodeRes.status == 0) {
                lastFailure = DesktopFailureReason.SERVER_UNREACHABLE
                continue
            }
            if (nodeRes.status == 401 || nodeRes.status == 403 || nodeRes.status == 409 || (isResume && nodeRes.status == 404)) {
                if (isResume && !forceFreshToken) {
                    activeResumeState = null
                    return connectToNode(
                        agentUrl = agentUrl,
                        dnsOverride = dnsOverride,
                        lanBypassEnabled = lanBypassEnabled,
                        forceFreshToken = false,
                        nodeId = nodeId,
                        healthyProtocols = healthyProtocols,
                    )
                }
                settingsStore.clearCachedToken()
                if (cachedStillUsable && !forceFreshToken) {
                    return connectToNode(
                        agentUrl = agentUrl,
                        dnsOverride = dnsOverride,
                        lanBypassEnabled = lanBypassEnabled,
                        forceFreshToken = true,
                        nodeId = nodeId,
                        healthyProtocols = healthyProtocols,
                    )
                }
                if (killSwitchEnabled && wasArmed) enterKillSwitchLockdown(lanBypassEnabled)
                return DesktopConnectResult(false, DesktopFailureReason.TOKEN_EXPIRED)
            }
            if (nodeRes.status != 200) {
                lastFailure = DesktopFailureReason.SERVER_UNREACHABLE
                continue
            }

            val parsedAssignment = runCatching { ProtocolConfigBuilder.parseSessionAssignment(nodeRes.body) }.getOrNull()
            if (parsedAssignment == null) {
                lastFailure = DesktopFailureReason.GENERIC
                continue
            }
            val assignment = pinEndpoint(parsedAssignment)
            assignment.sessionSecret?.let { currentSecret = it }

            val defaultDns = (assignment as? SessionAssignment.WireGuard)?.dns ?: "1.1.1.1"
            val session = NegotiatedSession(
                privateKey = if (assignment is SessionAssignment.WireGuard) ephemeralKeys.privateKeyBase64 else null,
                assignment = assignment,
                defaultDns = defaultDns,
                endpoint = assignment.endpoint,
            )
            val configText = buildTunnelConfig(
                session = session,
                dnsOverride = dnsOverride,
                lanBypassEnabled = lanBypassEnabled,
            )

            // Arm/update OS-level kill switch to ONLY this active protocol's endpoint port
            // (UDP 51820 for WireGuard, UDP 443 for Hysteria 2, TCP 443 for VLESS) BEFORE bringing up the tunnel.
            if (killSwitchEnabled) {
                applyActiveTunnelKillSwitch(
                    exitEndpointStr = session.endpoint,
                    vpnProtocol = assignment.protocol,
                    lanBypass = lanBypassEnabled,
                )
            }

            if (tunnelStarted || tunnelDriver.isTunnelActive() == true) {
                val stoppedOld = tunnelDriver.stop()
                if (!stoppedOld && tunnelDriver.isTunnelActive() == true) {
                    lastFailure = DesktopFailureReason.TUNNEL_START_FAILED
                    continue
                }
                tunnelStarted = false
            }

            val started = tunnelDriver.start(configText)
            tunnelStarted = started
            if (started) {
                // macOS assigns the real utun name during engine startup. Refresh the
                // interface-scoped kill-switch rule now that the helper reports it.
                if (killSwitchEnabled) {
                    applyActiveTunnelKillSwitch(
                        exitEndpointStr = session.endpoint,
                        vpnProtocol = assignment.protocol,
                        lanBypass = lanBypassEnabled,
                    )
                }
                lastNegotiated = session
                activeProtocol = assignment.protocol
                networkProtocolCache.recordSuccess("desktop-default", assignment.protocol, nowMs = nowMs)
                val tier = selectedInfo?.let { parseTokenInfoMetadata(it)?.tier }
                    ?: existingResume?.tier
                    ?: if (settingsStore.plan == "paid") BlindTokenTier.PAID else BlindTokenTier.FREE_16M
                assignment.sessionSecret?.let { secret ->
                    activeResumeState = SessionResumeState(
                        nodeId = nodeId,
                        agentUrl = agentUrl,
                        sessionSecret = secret,
                        activeProtocol = assignment.protocol,
                        tier = tier,
                        createdAtMs = existingResume?.createdAtMs ?: nowMs,
                        lastActiveAtMs = nowMs,
                        expiresAtMs = assignment.expiresAtSeconds * 1000L,
                        wgPrivateKey = ephemeralKeys.privateKeyBase64,
                        wgPublicKey = ephemeralKeys.publicKeyBase64,
                    )
                }
                return DesktopConnectResult(true, attemptedProtocol = assignment.protocol)
            }

            // Protocol failed to start on this network; record failure and fall back to next candidate
            // using the captured sessionSecret via /v1/session/resume (0 extra tokens burned!).
            networkProtocolCache.recordFailure("desktop-default", assignment.protocol)
            lastTunnelError = tunnelDriver.lastError()
            lastFailure = if (assignment.protocol == VpnProtocol.WIREGUARD && !tunnelDriver.isWireGuardInstalled()) {
                DesktopFailureReason.WIREGUARD_MISSING
            } else {
                DesktopFailureReason.TUNNEL_START_FAILED
            }
        }

        if (killSwitchEnabled) {
            if (wasArmed) {
                enterKillSwitchLockdown(lanBypassEnabled)
            } else {
                killSwitchDriver.disarm()
            }
        }
        return DesktopConnectResult(
            connected = false,
            failureReason = lastFailure,
            attemptedProtocol = lastAttemptedProtocol,
            errorDetail = lastTunnelError,
        )
    }

    fun reconfigureActiveTunnel(): Boolean {
        val session = lastNegotiated ?: return false
        val lanBypass = settingsStore.lanBypass
        if (settingsStore.killSwitch) {
            applyActiveTunnelKillSwitch(
                exitEndpointStr = session.endpoint,
                vpnProtocol = session.assignment.protocol,
                lanBypass = lanBypass,
            )
        }
        val configText = buildTunnelConfig(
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
            applyActiveTunnelKillSwitch(session.endpoint, session.assignment.protocol, settingsStore.lanBypass)
        } else {
            true
        }
    }

    fun disconnect(): Boolean {
        val resumeToClose = activeResumeState
        val stopped = tunnelDriver.stop()
        if (stopped) {
            tunnelStarted = false
            lastNegotiated = null
            activeProtocol = null
            activeResumeState = null
            killSwitchDriver.disarm()
            if (resumeToClose != null) {
                runCatching {
                    val body = buildJsonObject { put("sessionSecret", resumeToClose.sessionSecret) }.toString()
                    http.exchangeUrl(
                        url = "${resumeToClose.agentUrl.trimEnd('/')}/v1/session",
                        method = "DELETE",
                        json = body,
                        includeAuth = false,
                    )
                }
            }
        }
        return stopped
    }

    fun cleanupOrphanedTunnel(): Boolean {
        val preserveBlock = settingsStore.killSwitch && killSwitchDriver.hasActiveRules()
        if (preserveBlock && !enterKillSwitchLockdown()) return false

        val cleaned = tunnelDriver.cleanupOrphanedTunnel()
        val disarmed = if (preserveBlock) true else killSwitchDriver.disarm()
        if (tunnelDriver.isTunnelActive() != true) {
            tunnelStarted = false
            lastNegotiated = null
            activeProtocol = null
            activeResumeState = null
        }
        return cleaned && disarmed
    }

    private fun applyActiveTunnelKillSwitch(
        exitEndpointStr: String,
        vpnProtocol: VpnProtocol = VpnProtocol.WIREGUARD,
        lanBypass: Boolean,
    ): Boolean {
        val exitEp = OsDesktopKillSwitchDriver.endpointForVpnProtocol(exitEndpointStr, vpnProtocol)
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
        val activeProto = lastNegotiated?.assignment?.protocol ?: VpnProtocol.WIREGUARD
        return killSwitchDriver.apply(
            KillSwitchPolicy(
                mode = KillSwitchMode.ARMED_TOKEN_RECOVERY,
                tunnelInterface = tunnelDriver.tunnelInterfaceName(),
                exitEndpoint = lastNegotiated?.endpoint?.let {
                    OsDesktopKillSwitchDriver.endpointForVpnProtocol(it, activeProto)
                },
                lanBypass = lanBypass,
                controlPlaneEndpoints = cpEndpoints,
                agentEndpoints = agentEndpoints,
                appUid = appUidProvider(),
                appExecutablePath = appExecutableProvider(),
            ),
        )
    }

    /**
     * Replaces a hostname endpoint with its IPv4 address before the kill switch blocks DNS.
     * Once armed, only previously cached addresses are used.
     */
    private fun pinEndpoint(assignment: SessionAssignment): SessionAssignment {
        val host = assignment.endpoint.substringBeforeLast(':')
        val port = assignment.endpoint.substringAfterLast(':')
        val ips = if (killSwitchDriver.currentPolicy.mode == KillSwitchMode.DISARMED) {
            http.prewarmHost("https://$host")
        } else {
            http.addressCache.getCachedIps(host, allowStale = true)
        }
        val ip = ips.firstOrNull(ControlPlaneAddressCache::isIpv4Literal) ?: return assignment
        val pinned = "$ip:$port"
        return when (assignment) {
            is SessionAssignment.WireGuard -> assignment.copy(endpoint = pinned)
            is SessionAssignment.Vless -> assignment.copy(endpoint = pinned)
            is SessionAssignment.Hysteria2 -> assignment.copy(endpoint = pinned)
        }
    }

    private fun buildTunnelConfig(
        session: NegotiatedSession,
        dnsOverride: String?,
        lanBypassEnabled: Boolean,
    ): String {
        val assignment = session.assignment
        if (assignment is SessionAssignment.WireGuard) {
            val hasIpv6Address = assignment.address.split(",").any { it.trim().contains(':') }
            val rawDns = dnsOverride?.takeIf { it.isNotBlank() } ?: session.defaultDns
            val effectiveDns = if (hasIpv6Address) {
                rawDns
            } else {
                rawDns.split(",")
                    .map { it.trim() }
                    .filter { it.isNotEmpty() && !it.contains(':') }
                    .ifEmpty { listOf("1.1.1.1", "1.0.0.1") }
                    .joinToString(", ")
            }
            val rawAllowedIps = resolveAllowedIps(
                targetOs = tunnelDriver.hostOs,
                lanBypassEnabled = lanBypassEnabled,
                dns = effectiveDns,
                baseAllowedIps = assignment.allowedIps,
            )
            val allowedIps = if (hasIpv6Address) {
                rawAllowedIps
            } else {
                rawAllowedIps.filterNot { it.contains(':') }.ifEmpty { listOf("0.0.0.0/0") }
            }
            val engineAssignment = assignment.copy(
                dns = effectiveDns,
                allowedIps = allowedIps,
            )
            return ProtocolConfigBuilder.buildEngineStartConfigJson(
                assignment = engineAssignment,
                tunFd = -1,
                tunName = tunnelDriver.tunnelInterfaceName(),
                wgPrivateKey = requireNotNull(session.privateKey),
                dnsServers = effectiveDns.split(",").map { it.trim() }.filter { it.isNotEmpty() },
                mtu = 1280,
                mobileMemoryMode = false,
            )
        }
        val dnsList = dnsOverride
            ?.split(',')
            ?.map { it.trim() }
            ?.filter { it.isNotEmpty() }
            ?.ifEmpty { listOf("1.1.1.1", "1.0.0.1") }
            ?: listOf("1.1.1.1", "1.0.0.1")
        return ProtocolConfigBuilder.buildEngineStartConfigJson(
            assignment = assignment,
            tunFd = -1,
            tunName = tunnelDriver.tunnelInterfaceName(),
            wgPrivateKey = session.privateKey,
            dnsServers = dnsList,
            mtu = 1280,
            mobileMemoryMode = false,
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
