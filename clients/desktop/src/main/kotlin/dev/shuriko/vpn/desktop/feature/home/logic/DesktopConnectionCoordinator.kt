package dev.shuriko.vpn.desktop.feature.home.logic

import dev.shuriko.vpn.desktop.app.model.DesktopAppUiState
import dev.shuriko.vpn.desktop.app.model.DesktopConnectionPhase
import dev.shuriko.vpn.desktop.app.model.DesktopFailureReason
import dev.shuriko.vpn.desktop.app.model.DesktopServerNode
import dev.shuriko.vpn.desktop.app.model.DesktopTelemetryState
import dev.shuriko.vpn.desktop.app.model.toDesktopQuota
import dev.shuriko.vpn.desktop.core.DesktopVpnClient
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import java.util.concurrent.atomic.AtomicLong

/**
 * Coordinates the desktop VPN connect/disconnect lifecycle with serialized tunnel transitions:
 * - Guards all connect, cancel, disconnect, reconfigure, auth-reset, and startup-cleanup calls
 *   behind a single [Mutex] + monotonic [operationCounter] so async operations never race.
 * - Preserves terminal error outcomes (e.g., token expiry, quota limit) across teardown.
 * - Monitors 1-second WireGuard telemetry, 3-strike external tunnel drop detection, and
 *   periodic free-tier quota usage reporting.
 */
class DesktopConnectionCoordinator(
    private val client: DesktopVpnClient,
    private val uiState: MutableStateFlow<DesktopAppUiState>,
    private val showDisconnectConfirmFlag: MutableStateFlow<Boolean>,
    private val scope: CoroutineScope,
    private val ioDispatcher: CoroutineDispatcher,
    private val resolveEffectiveSelectedServer: () -> DesktopServerNode?,
    private val telemetryPollIntervalMs: Long = 1_000L,
) {
    private val tunnelMutex = Mutex()
    private val operationCounter = AtomicLong(0L)

    private var activeTransitionJob: Job? = null
    private var telemetryJob: Job? = null
    private var pendingConnectAfterDisclosure: DesktopServerNode? = null
    private var pendingConnectPreserveAutoSelect: Boolean = false
    private var lastReportedTotalBytes: Long = 0L

    /**
     * Cleans up any orphaned WireGuard interface or leftover temp config left behind by a prior crash.
     */
    fun reconcileStartupOrphan() {
        scope.launch {
            tunnelMutex.withLock {
                if (operationCounter.get() != 0L) return@withLock
                withContext(ioDispatcher) {
                    runCatching { client.cleanupOrphanedTunnel() }
                }
            }
        }
    }

    fun handlePrimaryConnectClick() {
        when (uiState.value.connectionPhase) {
            DesktopConnectionPhase.ACTIVE -> showDisconnectConfirmFlag.value = true
            DesktopConnectionPhase.PREPARING, DesktopConnectionPhase.STARTING -> cancelConnect()
            DesktopConnectionPhase.STOPPING -> Unit
            DesktopConnectionPhase.IDLE, DesktopConnectionPhase.ERROR -> quickConnect()
        }
    }

    fun quickConnect() {
        val target = resolveEffectiveSelectedServer()
        if (target == null) {
            uiState.update {
                it.copy(
                    connectionPhase = DesktopConnectionPhase.ERROR,
                    failureReason = DesktopFailureReason.GENERIC,
                    statusMessage = "Select a VPN exit server first.",
                )
            }
            return
        }
        connectToServer(target, preserveAutoSelect = true)
    }

    fun connectToServer(
        server: DesktopServerNode,
        forceFreshToken: Boolean = false,
        preserveAutoSelect: Boolean = false,
    ) {
        if (uiState.value.plan != "paid" && uiState.value.quota.exceeded) {
            uiState.update {
                it.copy(
                    showQuotaExceededModal = true,
                    connectionPhase = DesktopConnectionPhase.ERROR,
                    failureReason = DesktopFailureReason.QUOTA_EXCEEDED,
                )
            }
            return
        }
        if (!client.vpnDisclosureAccepted) {
            pendingConnectAfterDisclosure = server
            pendingConnectPreserveAutoSelect = preserveAutoSelect
            uiState.update { it.copy(showVpnDisclosure = true) }
            return
        }

        val wasActive = uiState.value.connectionPhase == DesktopConnectionPhase.ACTIVE
        val opId = operationCounter.incrementAndGet()
        val pendingDelta = stopTelemetryAndConsumePendingDelta(reportPending = wasActive)

        if (!preserveAutoSelect) {
            client.autoSelectServer = false
        }
        client.selectedServerId = server.id
        uiState.update {
            it.copy(
                autoSelectServer = if (preserveAutoSelect) it.autoSelectServer else false,
                selectedServerId = server.id,
                focusedMapServerId = null,
                connectionPhase = DesktopConnectionPhase.PREPARING,
                failureReason = DesktopFailureReason.NONE,
                statusMessage = "",
                telemetry = DesktopTelemetryState(),
            )
        }

        activeTransitionJob = scope.launch {
            tunnelMutex.withLock {
                if (operationCounter.get() != opId) return@withLock
                if (pendingDelta > 0L) {
                    flushQuotaDeltaWithRetries(pendingDelta, persistOfflineOnFailure = true)
                }
                if (operationCounter.get() != opId) return@withLock

                uiState.update { it.copy(connectionPhase = DesktopConnectionPhase.STARTING) }
                val result = withContext(ioDispatcher) {
                    client.connectToNode(
                        agentUrl = server.agentUrl,
                        dnsOverride = client.dnsValue,
                        lanBypassEnabled = client.lanBypass,
                        forceFreshToken = forceFreshToken,
                        nodeId = server.id,
                        healthyProtocols = server.healthyProtocols(),
                    )
                }

                // If superseded or cancelled while connectToNode was running, immediately roll back a started tunnel
                if (operationCounter.get() != opId || !isActive) {
                    if (result.connected) {
                        withContext(ioDispatcher) { runCatching { client.disconnect() } }
                    }
                    return@withLock
                }

                if (result.connected) {
                    uiState.update {
                        it.copy(
                            connectionPhase = DesktopConnectionPhase.ACTIVE,
                            failureReason = DesktopFailureReason.NONE,
                            tokenExpiresAtMs = client.tokenExpiresAtMs,
                            warnSoon = client.isWarnSoon(),
                            plan = client.plan,
                            statusMessage = "",
                        )
                    }
                    startTelemetryLoop(expectedOpId = opId)
                } else {
                    val wgMissing = result.failureReason == DesktopFailureReason.WIREGUARD_MISSING
                    uiState.update {
                        it.copy(
                            connectionPhase = DesktopConnectionPhase.ERROR,
                            failureReason = result.failureReason,
                            statusMessage = failureMessageFor(
                                reason = result.failureReason,
                                attemptedProtocol = result.attemptedProtocol,
                                errorDetail = result.errorDetail,
                            ),
                            showQuotaExceededModal = result.quotaExceeded,
                            wireGuardInstalled = if (wgMissing) false else it.wireGuardInstalled,
                            showWireGuardInstallModal = wgMissing,
                        )
                    }
                }
            }
        }
    }

    fun acceptVpnDisclosure() {
        client.vpnDisclosureAccepted = true
        uiState.update { it.copy(showVpnDisclosure = false) }
        val pending = pendingConnectAfterDisclosure
        val preserveAutoSelect = pendingConnectPreserveAutoSelect
        pendingConnectAfterDisclosure = null
        pendingConnectPreserveAutoSelect = false
        if (pending != null) {
            connectToServer(pending, preserveAutoSelect = preserveAutoSelect)
        }
    }

    fun declineVpnDisclosure() {
        pendingConnectAfterDisclosure = null
        pendingConnectPreserveAutoSelect = false
        uiState.update { it.copy(showVpnDisclosure = false) }
    }

    fun dismissQuotaModal() {
        uiState.update { it.copy(showQuotaExceededModal = false) }
    }

    fun dismissDisconnectConfirm() {
        showDisconnectConfirmFlag.value = false
    }

    fun confirmDisconnect() {
        showDisconnectConfirmFlag.value = false
        disconnect()
    }

    fun cancelConnect() {
        val opId = operationCounter.incrementAndGet()
        stopTelemetryAndConsumePendingDelta(reportPending = false)
        uiState.update {
            it.copy(
                connectionPhase = DesktopConnectionPhase.STOPPING,
                failureReason = DesktopFailureReason.NONE,
                statusMessage = "",
            )
        }
        activeTransitionJob = scope.launch {
            tunnelMutex.withLock {
                if (operationCounter.get() != opId) return@withLock
                val stillActive = withContext(ioDispatcher) { client.isTunnelActive() == true }
                if (stillActive) {
                    withContext(ioDispatcher) { runCatching { client.disconnect() } }
                }
                if (operationCounter.get() != opId) return@withLock
                uiState.update {
                    it.copy(
                        connectionPhase = DesktopConnectionPhase.IDLE,
                        failureReason = DesktopFailureReason.NONE,
                        statusMessage = "",
                        telemetry = DesktopTelemetryState(),
                        warnSoon = false,
                    )
                }
            }
        }
    }

    fun disconnect() {
        teardownToTerminalState(
            targetPhase = DesktopConnectionPhase.IDLE,
            failureReason = DesktopFailureReason.NONE,
            statusMessage = "",
            showQuotaModal = false,
            reportPending = true,
        )
    }

    /**
     * Serialized live tunnel reconfiguration after DNS or LAN bypass changes while connected.
     * Transitions cleanly to [DesktopConnectionPhase.ERROR] if the OS tunnel fails to restart.
     */
    fun reconfigureActiveTunnel() {
        if (uiState.value.connectionPhase != DesktopConnectionPhase.ACTIVE) return
        val expectedOpId = operationCounter.get()
        scope.launch {
            tunnelMutex.withLock {
                if (operationCounter.get() != expectedOpId) return@withLock
                if (uiState.value.connectionPhase != DesktopConnectionPhase.ACTIVE) return@withLock

                val ok = withContext(ioDispatcher) { client.reconfigureActiveTunnel() }
                if (operationCounter.get() != expectedOpId) return@withLock
                if (!ok) {
                    val stillUp = withContext(ioDispatcher) { client.isTunnelActive() == true }
                    if (!stillUp) {
                        stopTelemetryAndConsumePendingDelta(reportPending = true)
                        uiState.update {
                            it.copy(
                                connectionPhase = DesktopConnectionPhase.ERROR,
                                failureReason = DesktopFailureReason.TUNNEL_START_FAILED,
                                statusMessage = "Could not reapply VPN settings. Tap Connect to reconnect.",
                                telemetry = DesktopTelemetryState(),
                                warnSoon = false,
                            )
                        }
                    }
                }
            }
        }
    }

    /**
     * Serialized teardown used before logout or permanent account deletion so no in-flight
     * connect or active tunnel survives an auth reset. Flushes pending free-tier bytes with
     * bounded retries BEFORE disconnecting the tunnel and returns any still-unacknowledged bytes
     * so `DELETE /v1/sessions` or the offline queue can preserve them.
     */
    suspend fun disconnectForAuthReset(reportPending: Boolean): Long {
        val opId = operationCounter.incrementAndGet()
        val pendingDelta = stopTelemetryAndConsumePendingDelta(reportPending = reportPending)
        return tunnelMutex.withLock {
            var remainingDelta = 0L
            if (pendingDelta > 0L) {
                val flushed = withTimeoutOrNull(3_500L) {
                    flushQuotaDeltaWithRetries(pendingDelta, persistOfflineOnFailure = false)
                } ?: false
                if (!flushed) {
                    remainingDelta = pendingDelta
                }
            }
            withContext(ioDispatcher) { runCatching { client.disconnect() } }
            if (operationCounter.get() == opId) {
                uiState.update {
                    it.copy(
                        connectionPhase = DesktopConnectionPhase.IDLE,
                        failureReason = DesktopFailureReason.NONE,
                        telemetry = DesktopTelemetryState(),
                        warnSoon = false,
                    )
                }
            }
            remainingDelta
        }
    }

    /**
     * Graceful bounded teardown invoked on explicit Quit (off the UI thread).
     * Flushes pending free-tier quota bytes (queuing offline on failure) and stops the WireGuard tunnel cleanly.
     */
    suspend fun shutdownGracefully(timeoutMs: Long = 5_000L) {
        operationCounter.incrementAndGet()
        val pendingDelta = stopTelemetryAndConsumePendingDelta(reportPending = true)
        val completed = withTimeoutOrNull(timeoutMs) {
            tunnelMutex.withLock {
                if (pendingDelta > 0L) {
                    val flushed = withTimeoutOrNull(2_500L) {
                        flushQuotaDeltaWithRetries(pendingDelta, persistOfflineOnFailure = true)
                    } ?: false
                    if (!flushed) {
                        persistOfflinePendingDelta(pendingDelta)
                    }
                }
                withContext(ioDispatcher) { runCatching { client.disconnect() } }
            }
            true
        }
        if (completed != true && pendingDelta > 0L) {
            persistOfflinePendingDelta(pendingDelta)
        }
    }

    private fun teardownToTerminalState(
        targetPhase: DesktopConnectionPhase,
        failureReason: DesktopFailureReason,
        statusMessage: String,
        showQuotaModal: Boolean,
        reportPending: Boolean,
    ) {
        val opId = operationCounter.incrementAndGet()
        val pendingDelta = stopTelemetryAndConsumePendingDelta(reportPending = reportPending)
        uiState.update { it.copy(connectionPhase = DesktopConnectionPhase.STOPPING) }

        activeTransitionJob = scope.launch {
            tunnelMutex.withLock {
                if (pendingDelta > 0L) {
                    flushQuotaDeltaWithRetries(pendingDelta, persistOfflineOnFailure = true)
                }
                val stopped = withContext(ioDispatcher) { client.disconnect() }
                if (operationCounter.get() != opId) return@withLock

                if (
                    targetPhase == DesktopConnectionPhase.ERROR &&
                    failureReason == DesktopFailureReason.TUNNEL_START_FAILED &&
                    client.killSwitch
                ) {
                    withContext(ioDispatcher) { client.enterKillSwitchLockdown() }
                }

                val stillActive = !stopped && withContext(ioDispatcher) { client.isTunnelActive() == true }
                if (stillActive && targetPhase == DesktopConnectionPhase.IDLE) {
                    uiState.update {
                        it.copy(
                            connectionPhase = DesktopConnectionPhase.ACTIVE,
                            failureReason = DesktopFailureReason.TUNNEL_START_FAILED,
                            statusMessage = "Could not stop the VPN tunnel. Administrator privileges may be required.",
                        )
                    }
                    startTelemetryLoop(expectedOpId = opId)
                    return@withLock
                }

                uiState.update {
                    it.copy(
                        connectionPhase = targetPhase,
                        failureReason = failureReason,
                        statusMessage = statusMessage,
                        showQuotaExceededModal = showQuotaModal,
                        telemetry = DesktopTelemetryState(),
                        warnSoon = false,
                    )
                }
            }
        }
    }

    private fun startTelemetryLoop(expectedOpId: Long) {
        telemetryJob?.cancel()
        lastReportedTotalBytes = 0L
        telemetryJob = scope.launch {
            var prevRx = 0L
            var prevTx = 0L
            var prevSampleAtMs = 0L
            var hasBaseline = false
            var elapsedSec = 0L
            var ticksSinceReport = 0
            var consecutiveInactivePolls = 0
            val connectedAtMs = System.currentTimeMillis()
            var staleReconnectAttempts = 0

            while (
                isActive &&
                operationCounter.get() == expectedOpId &&
                uiState.value.connectionPhase == DesktopConnectionPhase.ACTIVE
            ) {
                delay(telemetryPollIntervalMs)
                if (operationCounter.get() != expectedOpId) break
                elapsedSec += 1L
                ticksSinceReport += 1

                val (totals, tunnelAlive, handshakeMs) = withContext(ioDispatcher) {
                    Triple(
                        client.trafficTotals(),
                        client.isTunnelActive(),
                        client.latestHandshakeEpochMillis(),
                    )
                }
                if (operationCounter.get() != expectedOpId) break

                val nowCheckMs = System.currentTimeMillis()
                if (
                    tunnelAlive == true &&
                    handshakeMs != null &&
                    (nowCheckMs - connectedAtMs) >= STALE_CONNECT_GRACE_MS &&
                    (nowCheckMs - handshakeMs) > STALE_HANDSHAKE_AFTER_MS &&
                    staleReconnectAttempts < MAX_STALE_RECONNECT_ATTEMPTS
                ) {
                    val activeServer = resolveEffectiveSelectedServer()
                    if (activeServer != null) {
                        staleReconnectAttempts += 1
                        connectToServer(activeServer, forceFreshToken = true)
                        break
                    }
                }

                if (tunnelAlive == false) {
                    consecutiveInactivePolls += 1
                    if (consecutiveInactivePolls >= EXTERNAL_DROP_STRIKE_THRESHOLD) {
                        teardownToTerminalState(
                            targetPhase = DesktopConnectionPhase.ERROR,
                            failureReason = DesktopFailureReason.TUNNEL_START_FAILED,
                            statusMessage = "VPN tunnel disconnected unexpectedly. Tap Connect to reconnect.",
                            showQuotaModal = false,
                            reportPending = true,
                        )
                        break
                    }
                } else {
                    consecutiveInactivePolls = 0
                }

                val sampleAtMs = System.currentTimeMillis()
                val rx = totals?.first ?: prevRx
                val tx = totals?.second ?: prevTx
                val deltaSec = if (hasBaseline && prevSampleAtMs > 0L) {
                    ((sampleAtMs - prevSampleAtMs) / 1000.0).coerceAtLeast(0.25)
                } else {
                    1.0
                }
                val downBps = if (hasBaseline) (rx - prevRx).coerceAtLeast(0L).toDouble() / deltaSec else 0.0
                val upBps = if (hasBaseline) (tx - prevTx).coerceAtLeast(0L).toDouble() / deltaSec else 0.0
                if (totals != null) {
                    prevRx = rx
                    prevTx = tx
                    prevSampleAtMs = sampleAtMs
                    hasBaseline = true
                }

                val nowMs = System.currentTimeMillis()
                val warnSoon = client.isWarnSoon(nowMs)
                val expMs = client.tokenExpiresAtMs
                val tokenExpired = expMs != null && expMs <= nowMs

                uiState.update { state ->
                    state.copy(
                        telemetry = DesktopTelemetryState(
                            rxBytes = rx,
                            txBytes = tx,
                            downloadBps = downBps,
                            uploadBps = upBps,
                            durationSec = elapsedSec,
                        ),
                        warnSoon = warnSoon,
                    )
                }

                if (tokenExpired) {
                    teardownToTerminalState(
                        targetPhase = DesktopConnectionPhase.ERROR,
                        failureReason = DesktopFailureReason.TOKEN_EXPIRED,
                        statusMessage = "Session window expired. Tap Connect to start a fresh tunnel.",
                        showQuotaModal = false,
                        reportPending = true,
                    )
                    break
                }

                // Periodically report real encrypted transfer delta to backend quota ledger
                if (uiState.value.plan != "paid") {
                    val currentTotal = rx + tx
                    val delta = (currentTotal - lastReportedTotalBytes).coerceAtLeast(0L)
                    if (delta > 0L && (ticksSinceReport >= QUOTA_REPORT_INTERVAL_TICKS || delta >= QUOTA_REPORT_THRESHOLD_BYTES)) {
                        ticksSinceReport = 0
                        val accountKey = client.settingsStore.currentAccountKey()
                        val queuedOffline = client.settingsStore.peekOfflinePendingQuotaBytes(accountKey)
                        val totalToReport = (delta + queuedOffline).coerceAtLeast(0L)
                        val updatedQuota = withContext(ioDispatcher) {
                            runCatching { client.reportQuotaUsage(totalToReport) }.getOrNull()
                        }
                        if (updatedQuota != null) {
                            // Advance baseline only after server confirms HTTP 200
                            lastReportedTotalBytes = currentTotal
                            if (queuedOffline > 0L) {
                                client.settingsStore.clearOfflinePendingQuotaBytes(accountKey)
                            }
                            uiState.update { it.copy(quota = updatedQuota.toDesktopQuota()) }
                            if (updatedQuota.exceeded) {
                                teardownToTerminalState(
                                    targetPhase = DesktopConnectionPhase.ERROR,
                                    failureReason = DesktopFailureReason.QUOTA_EXCEEDED,
                                    statusMessage = failureMessageFor(DesktopFailureReason.QUOTA_EXCEEDED),
                                    showQuotaModal = true,
                                    reportPending = false,
                                )
                                break
                            }
                        }
                    }
                }
            }
        }
    }

    private fun stopTelemetryAndConsumePendingDelta(reportPending: Boolean): Long {
        telemetryJob?.cancel()
        telemetryJob = null
        if (!reportPending || uiState.value.plan == "paid") return 0L
        val currentTotal = uiState.value.telemetry.rxBytes + uiState.value.telemetry.txBytes
        val delta = (currentTotal - lastReportedTotalBytes).coerceAtLeast(0L)
        if (delta > 0L) {
            lastReportedTotalBytes = currentTotal
        }
        return delta
    }

    private fun persistOfflinePendingDelta(delta: Long) {
        if (delta <= 0L) return
        val accountKey = client.settingsStore.currentAccountKey()
        client.settingsStore.addOfflinePendingQuotaBytes(accountKey, delta)
    }

    private suspend fun flushQuotaDeltaWithRetries(
        delta: Long,
        persistOfflineOnFailure: Boolean,
        maxAttempts: Int = 3,
    ): Boolean {
        val accountKey = client.settingsStore.currentAccountKey()
        val queuedOffline = client.settingsStore.peekOfflinePendingQuotaBytes(accountKey)
        val totalToReport = (delta.coerceAtLeast(0L) + queuedOffline).coerceAtLeast(0L)
        if (totalToReport <= 0L) return true
        val backoffMs = longArrayOf(0L, 400L, 900L)
        for (attempt in 0 until maxAttempts.coerceAtLeast(1)) {
            val waitMs = backoffMs.getOrElse(attempt) { 900L }
            if (waitMs > 0L) delay(waitMs)
            val updated = withContext(ioDispatcher) {
                runCatching { client.reportQuotaUsage(totalToReport) }.getOrNull()
            }
            if (updated != null) {
                if (queuedOffline > 0L) {
                    client.settingsStore.clearOfflinePendingQuotaBytes(accountKey)
                }
                uiState.update { it.copy(quota = updated.toDesktopQuota()) }
                return true
            }
        }
        if (persistOfflineOnFailure && delta > 0L) {
            persistOfflinePendingDelta(delta)
        }
        return false
    }

    private fun failureMessageFor(
        reason: DesktopFailureReason,
        attemptedProtocol: dev.shuriko.vpn.protocol.VpnProtocol? = null,
        errorDetail: String? = null,
    ): String = when (reason) {
        DesktopFailureReason.QUOTA_EXCEEDED ->
            "Monthly 2 GB free data limit reached. Upgrade to Shuriko Pro for unlimited traffic."
        DesktopFailureReason.SERVER_UNREACHABLE ->
            "Could not reach the VPN server. Try again or select another location."
        DesktopFailureReason.CONTROL_UNREACHABLE ->
            "Cannot reach the control server. Check your internet connection or firewall."
        DesktopFailureReason.TOKEN_EXPIRED ->
            "Connection token expired. Tap to request a fresh session."
        DesktopFailureReason.WIREGUARD_MISSING ->
            "WireGuard CLI tools were not found on this machine. Install wireguard-tools and retry."
        DesktopFailureReason.TUNNEL_START_FAILED -> {
            val protoName = when (attemptedProtocol) {
                dev.shuriko.vpn.protocol.VpnProtocol.VLESS -> "VLESS"
                dev.shuriko.vpn.protocol.VpnProtocol.HYSTERIA2 -> "Hysteria 2"
                dev.shuriko.vpn.protocol.VpnProtocol.WIREGUARD -> "WireGuard"
                null -> "VPN"
            }
            val cleanDetail = errorDetail?.trim()?.takeIf { it.isNotEmpty() }
            if (cleanDetail != null) {
                "$protoName could not start the VPN tunnel: $cleanDetail"
            } else {
                "$protoName could not start the VPN tunnel. Administrator privileges may be required."
            }
        }
        else -> "Could not start the VPN tunnel. Try again."
    }

    companion object {
        internal const val EXTERNAL_DROP_STRIKE_THRESHOLD = 3
        internal const val QUOTA_REPORT_INTERVAL_TICKS = 15
        internal const val QUOTA_REPORT_THRESHOLD_BYTES = 512L * 1024L
        internal const val STALE_CONNECT_GRACE_MS = 20_000L
        internal const val STALE_HANDSHAKE_AFTER_MS = 150_000L
        internal const val MAX_STALE_RECONNECT_ATTEMPTS = 3
    }
}
