package dev.shuriko.vpn.feature.home.domain

import com.wireguard.crypto.KeyPair
import dev.shuriko.vpn.app.model.AppUiState
import dev.shuriko.vpn.connect.ConnectInput
import dev.shuriko.vpn.connect.ConnectStep
import dev.shuriko.vpn.connect.QuotaSnapshot
import dev.shuriko.vpn.connect.TargetOs
import dev.shuriko.vpn.connect.connectStep
import dev.shuriko.vpn.connect.resolveAllowedIps
import dev.shuriko.vpn.connect.selectOptimalServer
import dev.shuriko.vpn.core.network.ActiveSessionParams
import dev.shuriko.vpn.core.network.AppCheckTokenProvider
import dev.shuriko.vpn.core.network.BlindTokenClient
import dev.shuriko.vpn.core.network.ControlApi
import dev.shuriko.vpn.core.network.HeldToken
import dev.shuriko.vpn.core.network.MultiProtocolSessionClient
import dev.shuriko.vpn.core.network.WireGuardSessionClient
import dev.shuriko.vpn.core.tunnel.ConnectionFailure
import dev.shuriko.vpn.core.tunnel.ConnectionFailureReason
import dev.shuriko.vpn.core.tunnel.ConnectionPhase
import dev.shuriko.vpn.core.tunnel.PreparedTunnel
import dev.shuriko.vpn.core.tunnel.ShurikoEngineBridge
import dev.shuriko.vpn.core.tunnel.VpnConnectionController
import dev.shuriko.vpn.core.tunnel.wireGuardConfig
import dev.shuriko.vpn.feature.servers.model.ServerNode
import dev.shuriko.vpn.feature.servers.model.ServersListState
import dev.shuriko.vpn.feature.settings.model.LocalNetworkOption
import dev.shuriko.vpn.feature.settings.model.SplitTunnelingMode
import dev.shuriko.vpn.protocol.AutoProtocolSelector
import dev.shuriko.vpn.protocol.NetworkProtocolCache
import dev.shuriko.vpn.protocol.ProtocolConfigBuilder
import dev.shuriko.vpn.protocol.ProtocolPreference
import dev.shuriko.vpn.protocol.SessionAssignment
import dev.shuriko.vpn.protocol.SessionResumeState
import dev.shuriko.vpn.protocol.VpnProtocol
import dev.shuriko.vpn.token.BlindTokenTier
import dev.shuriko.vpn.token.SpareTokenPool
import dev.shuriko.vpn.token.parseTokenInfoMetadata

/**
 * Orchestrates VPN connect policy evaluation, blind-token acquisition, fallback server negotiation,
 * and live WireGuard hot-reconfiguration when DNS, LAN bypass, or split-tunneling settings change.
 */
class TunnelSessionUseCase(
    private val api: ControlApi,
    private val selfPackageName: String,
) {
    companion object {
        @Volatile
        private var activeSessionParams: ActiveSessionParams? = null

        @Volatile
        var activeResumeState: SessionResumeState? = null
            internal set

        @Volatile
        internal var closedSessionToken: String? = null

        val networkProtocolCache: NetworkProtocolCache = NetworkProtocolCache()
    }

    /**
     * Voluntary disconnect teardown (`DELETE /v1/session`) so the exit node immediately purges
     * ephemeral WG keys, VLESS UUIDs, and Hysteria 2 credentials from RAM.
     */
    private fun sessionCloser(agentUrl: String?, sessionSecret: String?, token: String?): (() -> Unit)? {
        if (agentUrl.isNullOrBlank() || sessionSecret.isNullOrBlank()) return null
        return {
            // The node keeps a closed session's token marked as spent, so the next connect needs a new one.
            closedSessionToken = token
            if (activeResumeState?.sessionSecret == sessionSecret) activeResumeState = null
            runCatching {
                MultiProtocolSessionClient.closeSession(
                    agentUrl = agentUrl,
                    sessionSecret = sessionSecret,
                    addressCache = api.addressCache,
                )
            }
        }
    }

    fun evaluateConnectStep(
        plan: String,
        quotaExceeded: Boolean,
        held: HeldToken,
        nowMs: Long = System.currentTimeMillis(),
    ): ConnectStep {
        return if (plan != "paid" && quotaExceeded) {
            ConnectStep.QUOTA_EXCEEDED
        } else if (held.prepared == null && (held.expiresAtMs ?: 0L) > nowMs) {
            if (plan == "paid") ConnectStep.REFRESH_PAID else ConnectStep.REFRESH_FREE
        } else {
            connectStep(
                ConnectInput(
                    plan = plan,
                    tokenExpiresAtMs = held.expiresAtMs,
                    nowMs = nowMs,
                    quotaExceeded = quotaExceeded,
                ),
            )
        }
    }

    fun prepareConnection(
        connection: VpnConnectionController,
        effectiveStep: ConnectStep,
        initialServer: ServerNode,
        held: HeldToken,
        currentStateProvider: () -> AppUiState,
        onPersistHeldToken: (HeldToken) -> Unit,
        onSessionExpired: () -> Boolean,
        onQuotaExceeded: (QuotaSnapshot?) -> Unit,
        onServerSelected: (ServerNode) -> Unit,
        onMeasureMissingPings: (List<ServerNode>) -> Unit,
        replaceActive: Boolean = false,
        forceFreshToken: Boolean = false,
        spareTokenPool: SpareTokenPool? = null,
        onPersistSpareTokenPool: ((SpareTokenPool) -> Unit)? = null,
    ) {
        val currentPlan = currentStateProvider().plan
        val onTokenGranted: (HeldToken) -> Unit = { nextToken ->
            onPersistHeldToken(nextToken)
            connection.updateProgress("Connecting to VPN server…", nextToken.expiresAtMs)
        }

        val buildTunnel: () -> PreparedTunnel = {
            AppCheckTokenProvider.refresh(api)
            val heldTokenClosed = held.prepared != null && held.prepared == closedSessionToken
            val tokenStep = stepForcingFreshToken(effectiveStep, forceFreshToken || heldTokenClosed, currentPlan)
            val poppedSpare = if (
                tokenStep == ConnectStep.REFRESH_PAID ||
                tokenStep == ConnectStep.REFRESH_FREE ||
                tokenStep == ConnectStep.WARN_SOON
            ) {
                spareTokenPool?.popValid()?.also {
                    onPersistSpareTokenPool?.invoke(spareTokenPool)
                }
            } else {
                null
            }
            val ready = if (poppedSpare != null) {
                onTokenGranted(
                    HeldToken(
                        prepared = poppedSpare.prepared,
                        signature = poppedSpare.signature,
                        info = poppedSpare.info,
                        wgPrivate = KeyPair().privateKey.toBase64(),
                        expiresAtMs = poppedSpare.expiresAtMs,
                    ),
                )
                true
            } else when (tokenStep) {
                ConnectStep.QUOTA_EXCEEDED -> {
                    onQuotaExceeded(null)
                    throw ConnectionFailure(
                        message = "Monthly 5 GB free data limit reached. Upgrade to Shuriko Pro for unlimited encrypted traffic.",
                        reason = ConnectionFailureReason.QUOTA_EXCEEDED,
                        shortHint = "5 GB free limit reached · upgrade to Pro",
                    )
                }

                ConnectStep.CONNECT -> {
                    connection.updateProgress("Connecting to VPN server…", held.expiresAtMs)
                    held.prepared != null
                }

                ConnectStep.REFRESH_PAID -> {
                    connection.updateProgress("Refreshing Pro session token…")
                    BlindTokenClient.obtainToken(
                        api = api,
                        nonce = null,
                        existingKey = null,
                        onHeld = onTokenGranted,
                        onSessionExpired = onSessionExpired,
                        onQuotaExceeded = onQuotaExceeded,
                    )
                }

                ConnectStep.REFRESH_FREE -> {
                    connection.updateProgress("Issuing anonymous session token…")
                    BlindTokenClient.obtainToken(
                        api = api,
                        nonce = null,
                        existingKey = null,
                        onHeld = onTokenGranted,
                        onSessionExpired = onSessionExpired,
                        onQuotaExceeded = onQuotaExceeded,
                    )
                }

                ConnectStep.WARN_SOON -> {
                    connection.updateProgress(
                        if (currentPlan == "paid") "Renewing Pro session token…" else "Renewing session token…",
                    )
                    BlindTokenClient.obtainToken(
                        api = api,
                        nonce = null,
                        existingKey = null,
                        onHeld = onTokenGranted,
                        onSessionExpired = onSessionExpired,
                        onQuotaExceeded = onQuotaExceeded,
                    )
                }
            }
            if (!ready) {
                throw ConnectionFailure(
                    message = "Could not obtain a connection token. Check your network and try again.",
                    reason = ConnectionFailureReason.CONTROL_SERVER_UNREACHABLE,
                    shortHint = "token request failed · tap to retry",
                )
            }

            val snapshot = currentStateProvider()
            val allNodes = (snapshot.serversState as? ServersListState.Success)?.servers.orEmpty()
            val primaryServer = if (snapshot.autoSelectServer) {
                val best = selectOptimalServer(allNodes.map { it.toAutoCandidate() }, snapshot.plan)
                    ?: initialServer
                onServerSelected(best)
                if (allNodes.any { it.pingMs == null }) {
                    onMeasureMissingPings(allNodes)
                }
                best
            } else {
                snapshot.selectedServer ?: initialServer
            }

            val candidateServers = if (snapshot.autoSelectServer && allNodes.size > 1) {
                val fallbackNodes = allNodes
                    .filter { it.id != primaryServer.id && (snapshot.plan == "paid" || it.freeTier) }
                    .sortedBy { it.autoScore }
                    .take(2)
                listOf(primaryServer) + fallbackNodes
            } else {
                listOf(primaryServer)
            }

            val (included, excluded) = resolveSplitTunnelApps(snapshot)

            // Pre-cache candidate agent IPs before entering a possible blackhole reconnect
            candidateServers.forEach { node ->
                runCatching { api.addressCache.refreshUrl(node.agentUrl) }
            }

            val reusedExistingHeld = poppedSpare == null && tokenStep == ConnectStep.CONNECT

            fun acquireFreshTokenAfterRejection(): Boolean {
                onPersistHeldToken(HeldToken(null, null, null, null, null))
                val spare = spareTokenPool?.popValid()?.also {
                    onPersistSpareTokenPool?.invoke(spareTokenPool)
                }
                if (spare != null) {
                    onTokenGranted(
                        HeldToken(
                            prepared = spare.prepared,
                            signature = spare.signature,
                            info = spare.info,
                            wgPrivate = KeyPair().privateKey.toBase64(),
                            expiresAtMs = spare.expiresAtMs,
                        ),
                    )
                    return true
                }
                connection.updateProgress("Refreshing session token…")
                return BlindTokenClient.obtainToken(
                    api = api,
                    nonce = null,
                    existingKey = null,
                    onHeld = onTokenGranted,
                    onSessionExpired = onSessionExpired,
                    onQuotaExceeded = onQuotaExceeded,
                )
            }

            fun requestWithCurrentHeld(): PreparedTunnel {
                val preference: ProtocolPreference = snapshot.vpnProtocol.toProtocolPreference()
                val primaryHealthy = primaryServer.healthyProtocols()
                val cachedFastest = networkProtocolCache.getFastest("android-default")
                val attemptOrder = AutoProtocolSelector.buildAttemptOrder(
                    preference = preference,
                    healthyProtocols = primaryHealthy,
                    cachedFastest = cachedFastest,
                )
                val useMultiProtocolPath = ShurikoEngineBridge.isAvailable() ||
                    preference == ProtocolPreference.VLESS ||
                    preference == ProtocolPreference.HYSTERIA2 ||
                    (activeResumeState?.canResumeOn(primaryServer.id, System.currentTimeMillis()) == true)

                if (useMultiProtocolPath && attemptOrder.isNotEmpty()) {
                    val effectiveAttempts = if (ShurikoEngineBridge.isAvailable()) {
                        attemptOrder
                    } else {
                        attemptOrder.filter { it == VpnProtocol.WIREGUARD }.ifEmpty { attemptOrder }
                    }
                    val negotiated = MultiProtocolSessionClient.negotiateWithAutoFallback(
                        nodeId = primaryServer.id,
                        agentUrl = primaryServer.agentUrl,
                        attemptOrder = effectiveAttempts,
                        held = held,
                        resumeState = activeResumeState,
                        addressCache = api.addressCache,
                        onProtocolAttempt = { proto ->
                            connection.updateProgress(
                                "Connecting via ${proto.displayName}…",
                                held.expiresAtMs,
                            )
                        },
                    )
                    val assignment = negotiated.assignment
                    networkProtocolCache.recordSuccess("android-default", assignment.protocol)
                    val nowMs = System.currentTimeMillis()
                    val tier = held.info?.let { parseTokenInfoMetadata(it)?.tier }
                        ?: if (snapshot.plan == "paid") BlindTokenTier.PAID else BlindTokenTier.FREE_16M
                    assignment.sessionSecret?.let { secret ->
                        activeResumeState = SessionResumeState(
                            nodeId = primaryServer.id,
                            agentUrl = primaryServer.agentUrl,
                            sessionSecret = secret,
                            activeProtocol = assignment.protocol,
                            tier = tier,
                            createdAtMs = activeResumeState?.takeIf { it.nodeId == primaryServer.id }?.createdAtMs ?: nowMs,
                            lastActiveAtMs = nowMs,
                            expiresAtMs = assignment.expiresAtSeconds * 1000L,
                            wgPrivateKey = negotiated.wgPrivateKey,
                            wgPublicKey = negotiated.wgPublicKey,
                        )
                    }
                    return buildPreparedTunnelFromAssignment(
                        assignment = assignment,
                        wgPrivateKey = negotiated.wgPrivateKey,
                        dnsOverride = snapshot.dnsServer.dnsValue,
                        localNetwork = snapshot.localNetwork,
                        includedApplications = included,
                        excludedApplications = excluded,
                    ).copy(
                        closeSession = sessionCloser(primaryServer.agentUrl, assignment.sessionSecret, held.prepared),
                    )
                }

                var negotiatedParams: ActiveSessionParams? = null
                return WireGuardSessionClient.requestTunnelWithRetry(
                    candidateServers = candidateServers,
                    held = held,
                    dnsOverride = snapshot.dnsServer.dnsValue,
                    localNetwork = snapshot.localNetwork,
                    includedApplications = included,
                    excludedApplications = excluded,
                    addressCache = api.addressCache,
                    onProgress = { msg -> connection.updateProgress(msg, held.expiresAtMs) },
                    onServerConnected = { chosenServer ->
                        if (chosenServer.id != primaryServer.id) {
                            onServerSelected(chosenServer)
                        }
                    },
                    onSessionNegotiated = { params ->
                        activeSessionParams = params
                        negotiatedParams = params
                    },
                ).copy(
                    closeSession = sessionCloser(
                        negotiatedParams?.agentUrl,
                        negotiatedParams?.sessionSecret,
                        held.prepared,
                    ),
                )
            }

            try {
                requestWithCurrentHeld()
            } catch (err: ConnectionFailure) {
                if (err.reason == ConnectionFailureReason.TOKEN_EXPIRED && reusedExistingHeld) {
                    if (!acquireFreshTokenAfterRejection()) {
                        throw ConnectionFailure(
                            message = "Could not obtain a fresh connection token. Check your network and try again.",
                            reason = ConnectionFailureReason.CONTROL_SERVER_UNREACHABLE,
                            shortHint = "token request failed · tap to retry",
                        )
                    }
                    requestWithCurrentHeld()
                } else {
                    if (err.reason == ConnectionFailureReason.TOKEN_EXPIRED) {
                        onPersistHeldToken(HeldToken(null, null, null, null, null))
                    }
                    throw err
                }
            }
        }
        val phase = connection.state.value.phase
        if (forceFreshToken && (phase == ConnectionPhase.ACTIVE || phase == ConnectionPhase.ERROR)) {
            connection.recoverFromStale(buildTunnel)
        } else if (replaceActive && phase == ConnectionPhase.ACTIVE) {
            connection.switchServer(buildTunnel)
        } else {
            connection.prepare(buildTunnel)
        }
    }

    fun reconfigureTunnelIfActive(
        connection: VpnConnectionController?,
        snapshot: AppUiState,
    ) {
        if (connection == null) return
        val params = activeSessionParams ?: return
        val (included, excluded) = resolveSplitTunnelApps(snapshot)
        val effectiveDns = snapshot.dnsServer.dnsValue.takeIf { it.isNotBlank() } ?: params.defaultDns
        val effectiveAllowedIps = resolveAllowedIps(
            targetOs = TargetOs.ANDROID,
            lanBypassEnabled = snapshot.localNetwork == LocalNetworkOption.REACHABLE,
            dns = effectiveDns,
            baseAllowedIps = params.serverAllowedIps,
        )
        val updatedConfig = wireGuardConfig(
            privateKey = params.privateKey,
            address = params.address,
            dns = effectiveDns,
            peerPublicKey = params.serverPublicKey,
            endpoint = params.endpoint,
            allowedIps = effectiveAllowedIps,
            persistentKeepalive = params.persistentKeepalive,
            includedApplications = included,
            excludedApplications = excluded,
        )
        connection.reconfigureActive(updatedConfig)
    }

    private fun buildPreparedTunnelFromAssignment(
        assignment: SessionAssignment,
        wgPrivateKey: String?,
        dnsOverride: String?,
        localNetwork: LocalNetworkOption,
        includedApplications: Set<String>,
        excludedApplications: Set<String>,
    ): PreparedTunnel {
        val expiresAtMs = assignment.expiresAtSeconds * 1000L
        if (assignment is SessionAssignment.WireGuard) {
            val privKey = wgPrivateKey ?: error("Missing ephemeral WireGuard private key")
            val effectiveDns = dnsOverride?.takeIf { it.isNotBlank() } ?: assignment.dns
            val effectiveAllowedIps = resolveAllowedIps(
                targetOs = TargetOs.ANDROID,
                lanBypassEnabled = localNetwork == LocalNetworkOption.REACHABLE,
                dns = effectiveDns,
                baseAllowedIps = assignment.allowedIps,
            )
            activeSessionParams = ActiveSessionParams(
                privateKey = privKey,
                address = assignment.address,
                defaultDns = assignment.dns,
                serverPublicKey = assignment.serverPublicKey,
                endpoint = assignment.endpoint,
                serverAllowedIps = assignment.allowedIps,
                persistentKeepalive = assignment.persistentKeepalive,
                expiresAtMs = expiresAtMs,
            )
            return PreparedTunnel(
                config = wireGuardConfig(
                    privateKey = privKey,
                    address = assignment.address,
                    dns = effectiveDns,
                    peerPublicKey = assignment.serverPublicKey,
                    endpoint = assignment.endpoint,
                    allowedIps = effectiveAllowedIps,
                    persistentKeepalive = assignment.persistentKeepalive,
                    includedApplications = includedApplications,
                    excludedApplications = excludedApplications,
                ),
                expiresAtMs = expiresAtMs,
                protocol = VpnProtocol.WIREGUARD,
            )
        }
        // A settings change must not rebuild the WireGuard tunnel of an earlier session.
        activeSessionParams = null
        val dnsList = dnsOverride
            ?.split(',')
            ?.map { it.trim() }
            ?.filter { it.isNotEmpty() }
            ?.ifEmpty { listOf("1.1.1.1", "1.0.0.1") }
            ?: listOf("1.1.1.1", "1.0.0.1")
        val engineJson = ProtocolConfigBuilder.buildEngineStartConfigJson(
            assignment = withNumericEndpoint(assignment),
            tunFd = -1,
            wgPrivateKey = wgPrivateKey,
            dnsServers = dnsList,
            mtu = 1280,
            mobileMemoryMode = true,
        )
        return PreparedTunnel(
            config = engineJson,
            expiresAtMs = expiresAtMs,
            protocol = assignment.protocol,
        )
    }

    /**
     * Replaces the server name with its IP address before the tunnel exists. `protect(fd)` covers
     * the engine's own sockets but not name lookups, so a lookup made once the tunnel is up is sent
     * into the tunnel that is waiting for it.
     */
    private fun withNumericEndpoint(assignment: SessionAssignment): SessionAssignment {
        val host = assignment.endpoint.substringBeforeLast(':')
        val port = assignment.endpoint.substringAfterLast(':')
        val ip = api.addressCache.getCachedIps(host).ifEmpty { api.addressCache.refresh(host) }.firstOrNull()
            ?: throw ConnectionFailure(
                message = "Could not reach the VPN server. Check your connection or try another location.",
                reason = ConnectionFailureReason.VPN_SERVER_UNREACHABLE,
                shortHint = "server unreachable · tap to retry",
            )
        val endpoint = if (ip.contains(':')) "[$ip]:$port" else "$ip:$port"
        return when (assignment) {
            is SessionAssignment.WireGuard -> assignment
            is SessionAssignment.Vless -> assignment.copy(endpoint = endpoint)
            is SessionAssignment.Hysteria2 -> assignment.copy(endpoint = endpoint)
        }
    }

    private fun resolveSplitTunnelApps(snapshot: AppUiState): Pair<Set<String>, Set<String>> {
        val included = if (snapshot.splitTunnelingMode == SplitTunnelingMode.INCLUDE) {
            snapshot.includedApps - selfPackageName
        } else {
            emptySet()
        }
        val excluded = if (snapshot.splitTunnelingMode == SplitTunnelingMode.EXCLUDE) {
            snapshot.excludedApps
        } else {
            emptySet()
        }
        return included to excluded
    }
}

internal fun stepForcingFreshToken(
    effectiveStep: ConnectStep,
    forceFreshToken: Boolean,
    plan: String,
): ConnectStep {
    if (!forceFreshToken || effectiveStep != ConnectStep.CONNECT) return effectiveStep
    return if (plan == "paid") ConnectStep.REFRESH_PAID else ConnectStep.REFRESH_FREE
}
