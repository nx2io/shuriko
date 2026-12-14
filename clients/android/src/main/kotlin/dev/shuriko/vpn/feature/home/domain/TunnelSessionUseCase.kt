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
import dev.shuriko.vpn.core.network.WireGuardSessionClient
import dev.shuriko.vpn.core.tunnel.ConnectionFailure
import dev.shuriko.vpn.core.tunnel.ConnectionFailureReason
import dev.shuriko.vpn.core.tunnel.ConnectionPhase
import dev.shuriko.vpn.core.tunnel.PreparedTunnel
import dev.shuriko.vpn.core.tunnel.VpnConnectionController
import dev.shuriko.vpn.core.tunnel.wireGuardConfig
import dev.shuriko.vpn.feature.servers.model.ServerNode
import dev.shuriko.vpn.feature.servers.model.ServersListState
import dev.shuriko.vpn.feature.settings.model.LocalNetworkOption
import dev.shuriko.vpn.feature.settings.model.SplitTunnelingMode
import dev.shuriko.vpn.token.SpareTokenPool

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
            val tokenStep = stepForcingFreshToken(effectiveStep, forceFreshToken, currentPlan)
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
                        message = "Monthly 2 GB free data limit reached. Upgrade to Shuriko Pro for unlimited encrypted traffic.",
                        reason = ConnectionFailureReason.QUOTA_EXCEEDED,
                        shortHint = "2 GB free limit reached · upgrade to Pro",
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

            fun requestWithCurrentHeld(): PreparedTunnel = WireGuardSessionClient.requestTunnelWithRetry(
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
                onSessionNegotiated = { params -> activeSessionParams = params },
            )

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
