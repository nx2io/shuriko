package dev.shuriko.vpn.core.tunnel

import android.app.Application
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.SystemClock
import com.wireguard.android.backend.Tunnel
import dev.shuriko.vpn.BuildConfig
import dev.shuriko.vpn.connect.FREE_MONTHLY_QUOTA_BYTES
import dev.shuriko.vpn.connect.DEFAULT_SESSION_SECONDS
import dev.shuriko.vpn.connect.StripeBillingParser
import dev.shuriko.vpn.core.network.AppCheckTokenProvider
import dev.shuriko.vpn.core.network.ControlApi
import dev.shuriko.vpn.core.platform.DeviceIdentityProvider
import dev.shuriko.vpn.core.storage.VpnPreferencesStore
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

private const val QUOTA_REPORT_FLUSH_THRESHOLD_BYTES = 512L * 1024L
private const val QUOTA_REPORT_FLUSH_INTERVAL_MS = 15_000L
private const val LEGACY_QUOTA_PREFS_NAME = "vpn_monthly_quota"

/**
 * Application-scoped VPN session runtime.
 *
 * Lives inside [dev.shuriko.vpn.VpnApplication] rather than a single Activity's ViewModel so
 * swiping the app away from Recents or closing [dev.shuriko.vpn.MainActivity] never cancels the
 * active WireGuard tunnel or resets the session timer.
 *
 * Monthly free-tier bandwidth quota is tracked exclusively on the server; this runtime keeps only
 * a volatile in-memory mirror (`serverBaseUsedBytes + inFlightDeltaBytes + unreportedDeltaBytes`)
 * that is replaced on every authoritative server snapshot and cleared on logout/account switch.
 */
class VpnSessionRuntime(private val application: Application) {
    private val appScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val tunnel = WgTunnel(application)
    private val quotaLock = Any()

    @Volatile
    private var currentPlan: String = "free"

    private var serverBaseUsedBytes: Long = 0L
    private var serverLimitBytes: Long = FREE_MONTHLY_QUOTA_BYTES
    private var inFlightDeltaBytes: Long = 0L
    private var unreportedDeltaBytes: Long = 0L
    private var lastFlushRealtimeMs: Long = 0L

    var onQuotaDeltaReady: ((Long) -> Unit)? = null
    var onQuotaCutoff: (() -> Unit)? = null
    var onTunnelStale: (() -> Unit)? = null

    @Volatile
    private var activeConfig: String? = null
    private val staleWatch = StaleTunnelWatch()
    private var networkRestoredAtElapsedMs: Long? = null
    private var lastNetworkAvailable = true

    val connection = VpnConnectionController(
        object : TunnelDriver {
            override fun start(config: String): Boolean {
                val started = tunnel.connect(config)
                if (started) activeConfig = config
                return started
            }
            override fun reconfigure(config: String): Boolean {
                val updated = tunnel.reconfigure(config)
                if (updated) activeConfig = config
                return updated
            }
            override fun stop() = tunnel.onPathDropped(userDisconnect = true, tokenExpired = false)
            override fun expireActive() = tunnel.onPathDropped(userDisconnect = false, tokenExpired = true)
            override fun onUnexpectedDrop() {
                if (tunnel.killSwitch) {
                    tunnel.enterKillSwitchLockdown()
                } else {
                    tunnel.onPathDropped(userDisconnect = true, tokenExpired = false)
                }
            }
        },
        appScope,
    )

    private val mutableTelemetry = MutableStateFlow(
        VpnTelemetryState(
            monthlyUsedBytes = 0L,
            monthlyLimitBytes = FREE_MONTHLY_QUOTA_BYTES,
            isQuotaExceeded = false,
        ),
    )
    val telemetry: StateFlow<VpnTelemetryState> = mutableTelemetry.asStateFlow()

    private val mutableConnectedServerLabel = MutableStateFlow("")
    val connectedServerLabel: StateFlow<String> = mutableConnectedServerLabel.asStateFlow()

    private val mutableNetworkAvailable = MutableStateFlow(true)
    val networkAvailable: StateFlow<Boolean> = mutableNetworkAvailable.asStateFlow()

    private var connectedAtRealtimeMs: Long? = null
    private var telemetryJob: Job? = null
    private val hapticEngine = AndroidVpnHapticEngine(application)
    private val hapticTracker = VpnHapticStateTracker(
        initialPhase = connection.state.value.phase,
        onHapticEvent = hapticEngine::trigger,
    )

    var killSwitch: Boolean
        get() = tunnel.killSwitch
        set(value) { tunnel.killSwitch = value }

    var lanBypass: Boolean
        get() = tunnel.lanBypass
        set(value) { tunnel.lanBypass = value }

    fun enterKillSwitchLockdown(): Boolean = tunnel.enterKillSwitchLockdown()

    fun isBlackholeLockdownActive(): Boolean = tunnel.isBlackholeLockdownActive()

    fun isSystemLockdownEnabled(): Boolean = tunnel.isSystemLockdownEnabled()

    private fun currentQuotaSnapshotLocked(): Pair<Long, Long> {
        val displayedUsed = (serverBaseUsedBytes + inFlightDeltaBytes + unreportedDeltaBytes).coerceAtLeast(0L)
        return displayedUsed to serverLimitBytes.coerceAtLeast(1L)
    }

    fun setConnectedServerLabel(label: String) {
        if (label.isNotBlank()) {
            mutableConnectedServerLabel.value = label
        }
    }

    fun updatePlan(plan: String) {
        currentPlan = if (plan == "paid") "paid" else "free"
        val (used, limit) = synchronized(quotaLock) {
            if (currentPlan == "paid") {
                unreportedDeltaBytes = 0L
                inFlightDeltaBytes = 0L
            }
            currentQuotaSnapshotLocked()
        }
        mutableTelemetry.value = mutableTelemetry.value.copy(
            monthlyUsedBytes = used,
            monthlyLimitBytes = limit,
            isQuotaExceeded = currentPlan != "paid" && used >= limit,
        )
    }

    /**
     * Applies a passive authoritative quota snapshot from the server (e.g. login or
     * `/v1/billing/status`) without wiping deltas that are currently in flight.
     */
    fun syncServerQuota(month: String, usedBytes: Long, limitBytes: Long?) {
        val (displayedUsed, effectiveLimit) = synchronized(quotaLock) {
            serverBaseUsedBytes = usedBytes.coerceAtLeast(0L)
            if (limitBytes != null && limitBytes > 0L) {
                serverLimitBytes = limitBytes
            }
            currentQuotaSnapshotLocked()
        }
        mutableTelemetry.value = mutableTelemetry.value.copy(
            monthlyUsedBytes = displayedUsed,
            monthlyLimitBytes = effectiveLimit,
            isQuotaExceeded = currentPlan != "paid" && displayedUsed >= effectiveLimit,
        )
    }

    /**
     * Commits a confirmed `/v1/quota/report` acknowledgment, decrementing only the acknowledged
     * in-flight delta while updating the authoritative server baseline.
     */
    fun onQuotaDeltaReported(
        acknowledgedDeltaBytes: Long,
        month: String,
        usedBytes: Long,
        limitBytes: Long?,
    ) {
        val (displayedUsed, effectiveLimit) = synchronized(quotaLock) {
            serverBaseUsedBytes = usedBytes.coerceAtLeast(0L)
            inFlightDeltaBytes = (inFlightDeltaBytes - acknowledgedDeltaBytes.coerceAtLeast(0L)).coerceAtLeast(0L)
            if (limitBytes != null && limitBytes > 0L) {
                serverLimitBytes = limitBytes
            }
            currentQuotaSnapshotLocked()
        }
        mutableTelemetry.value = mutableTelemetry.value.copy(
            monthlyUsedBytes = displayedUsed,
            monthlyLimitBytes = effectiveLimit,
            isQuotaExceeded = currentPlan != "paid" && displayedUsed >= effectiveLimit,
        )
    }

    /**
     * Re-queues an unreported delta if a background `/v1/quota/report` request fails due to a
     * transient network error so bytes are never lost before the next flush.
     */
    fun onQuotaDeltaReportFailed(deltaBytes: Long) {
        if (deltaBytes <= 0L) return
        val (displayedUsed, effectiveLimit) = synchronized(quotaLock) {
            val restored = minOf(deltaBytes, inFlightDeltaBytes)
            inFlightDeltaBytes = (inFlightDeltaBytes - restored).coerceAtLeast(0L)
            unreportedDeltaBytes += restored
            currentQuotaSnapshotLocked()
        }
        mutableTelemetry.value = mutableTelemetry.value.copy(
            monthlyUsedBytes = displayedUsed,
            monthlyLimitBytes = effectiveLimit,
            isQuotaExceeded = currentPlan != "paid" && displayedUsed >= effectiveLimit,
        )
    }

    /**
     * Atomically drains any unacknowledged transfer bytes so logout or account deletion can flush
     * them to the server synchronously before revoking the session.
     */
    fun consumePendingDeltaBytes(): Long = synchronized(quotaLock) {
        val pending = (unreportedDeltaBytes + inFlightDeltaBytes).coerceAtLeast(0L)
        unreportedDeltaBytes = 0L
        inFlightDeltaBytes = 0L
        pending
    }

    /**
     * Clears the volatile in-memory quota mirror on logout or account switch so previous account
     * counters never bleed into another account.
     */
    fun resetQuotaState() {
        val limit = synchronized(quotaLock) {
            serverBaseUsedBytes = 0L
            inFlightDeltaBytes = 0L
            unreportedDeltaBytes = 0L
            lastFlushRealtimeMs = 0L
            serverLimitBytes
        }
        mutableTelemetry.value = VpnTelemetryState(
            monthlyUsedBytes = 0L,
            monthlyLimitBytes = limit,
            isQuotaExceeded = false,
        )
    }

    fun trafficTotals(): Pair<Long, Long>? = tunnel.trafficTotals()

    private fun flushPendingDeltaIfAny(persistOfflineOnFailure: Boolean = false) {
        val pending = synchronized(quotaLock) {
            if (unreportedDeltaBytes <= 0L) {
                0L
            } else {
                val chunk = unreportedDeltaBytes
                unreportedDeltaBytes = 0L
                inFlightDeltaBytes += chunk
                lastFlushRealtimeMs = SystemClock.elapsedRealtime()
                chunk
            }
        }
        if (pending <= 0L) return
        val callback = onQuotaDeltaReady
        if (callback != null && !persistOfflineOnFailure) {
            callback.invoke(pending)
        } else {
            reportDeltaInBackground(pending, persistOfflineOnFailure)
        }
    }

    private fun reportDeltaInBackground(deltaBytes: Long, persistOfflineOnFailure: Boolean) {
        appScope.launch(Dispatchers.IO) {
            val prefs = VpnPreferencesStore(application)
            val token = prefs.sessionToken
            val accountKey = prefs.sessionAccountKey
                ?: if (prefs.isGuest) VpnPreferencesStore.GUEST_ACCOUNT_KEY else null
            if (token.isNullOrBlank()) {
                if (persistOfflineOnFailure && accountKey != null) {
                    synchronized(quotaLock) {
                        inFlightDeltaBytes = (inFlightDeltaBytes - deltaBytes).coerceAtLeast(0L)
                    }
                    prefs.addOfflinePendingQuotaBytes(accountKey, deltaBytes)
                } else {
                    onQuotaDeltaReportFailed(deltaBytes)
                }
                return@launch
            }
            val bgApi = ControlApi(BuildConfig.API_BASE).apply {
                session = token
                deviceId = DeviceIdentityProvider.hashedDeviceId(application)
            }
            val quota = runCatching {
                AppCheckTokenProvider.refresh(bgApi, forceRefresh = bgApi.appCheck.isNullOrBlank())
                val body = buildJsonObject { put("deltaBytes", deltaBytes) }.toString()
                var response = bgApi.post("/v1/quota/report", body)
                if (response.status == 401 && response.body.contains("app_check_required")) {
                    AppCheckTokenProvider.refresh(bgApi, forceRefresh = true)
                    response = bgApi.post("/v1/quota/report", body)
                }
                if (response.status == 200) {
                    StripeBillingParser.parseQuotaSnapshot(response.body)
                } else {
                    null
                }
            }.getOrNull()

            if (quota != null) {
                onQuotaDeltaReported(deltaBytes, quota.month, quota.usedBytes, quota.limitBytes)
                if (quota.exceeded && currentPlan != "paid") {
                    connection.quotaExceeded()
                    ShurikoVpnMonitorService.notifyQuotaExceeded(application)
                    onQuotaCutoff?.invoke()
                }
            } else if (persistOfflineOnFailure && accountKey != null) {
                synchronized(quotaLock) {
                    inFlightDeltaBytes = (inFlightDeltaBytes - deltaBytes).coerceAtLeast(0L)
                }
                prefs.addOfflinePendingQuotaBytes(accountKey, deltaBytes)
            } else {
                onQuotaDeltaReportFailed(deltaBytes)
            }
        }
    }

    init {
        runCatching {
            application.getSharedPreferences(LEGACY_QUOTA_PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .clear()
                .apply()
        }
        registerNetworkCallback()
        tunnel.onStateChanged = { state ->
            if (state == Tunnel.State.DOWN) {
                appScope.launch { connection.tunnelStopped() }
            }
        }

        appScope.launch {
            connection.state.collectLatest { state ->
                staleWatch.onPhaseChanged(state.phase)
                hapticTracker.onPhaseChanged(state.phase)
                when (state.phase) {
                    ConnectionPhase.ACTIVE -> {
                        if (connectedAtRealtimeMs == null) {
                            connectedAtRealtimeMs = SystemClock.elapsedRealtime()
                        }
                        synchronized(quotaLock) {
                            if (lastFlushRealtimeMs == 0L) {
                                lastFlushRealtimeMs = SystemClock.elapsedRealtime()
                            }
                        }
                        ShurikoVpnMonitorService.start(application)
                        startTelemetryLoop()
                    }

                    ConnectionPhase.STARTING -> {
                        ShurikoVpnMonitorService.start(application)
                    }

                    else -> {
                        telemetryJob?.cancel()
                        telemetryJob = null
                        connectedAtRealtimeMs = null
                        if (currentPlan != "paid") {
                            flushPendingDeltaIfAny(persistOfflineOnFailure = true)
                        } else {
                            synchronized(quotaLock) {
                                unreportedDeltaBytes = 0L
                                inFlightDeltaBytes = 0L
                            }
                        }
                        val (monthlyBytes, limitBytes) = synchronized(quotaLock) {
                            currentQuotaSnapshotLocked()
                        }
                        mutableTelemetry.value = VpnTelemetryState(
                            monthlyUsedBytes = monthlyBytes,
                            monthlyLimitBytes = limitBytes,
                            isQuotaExceeded = currentPlan != "paid" && monthlyBytes >= limitBytes,
                        )
                        if (state.phase == ConnectionPhase.IDLE || state.phase == ConnectionPhase.ERROR) {
                            ShurikoVpnMonitorService.stop(application)
                        }
                    }
                }
            }
        }
    }

    private fun registerNetworkCallback() {
        runCatching {
            val cm = application.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
                ?: return
            cm.registerDefaultNetworkCallback(
                object : ConnectivityManager.NetworkCallback() {
                    override fun onAvailable(network: Network) {
                        updateNetworkAvailable(true)
                    }

                    override fun onCapabilitiesChanged(network: Network, caps: NetworkCapabilities) {
                        updateNetworkAvailable(caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET))
                    }

                    override fun onLost(network: Network) {
                        val active = cm.activeNetwork
                        val caps = active?.let { cm.getNetworkCapabilities(it) }
                        updateNetworkAvailable(caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true)
                    }
                },
            )
        }
    }

    private fun appendSpeedSample(history: List<Float>, sampleMbps: Float): List<Float> {
        val sanitized = sampleMbps.coerceAtLeast(0f)
        val trimmed = if (history.size >= SPEED_HISTORY_SECONDS) {
            history.drop(history.size - SPEED_HISTORY_SECONDS + 1)
        } else {
            List(SPEED_HISTORY_SECONDS - 1 - history.size) { 0f } + history
        }
        return trimmed + sanitized
    }

    private fun startTelemetryLoop() {
        if (telemetryJob?.isActive == true) return
        telemetryJob = appScope.launch {
            var previousTotals = trafficTotals()
            while (isActive && connection.state.value.phase == ConnectionPhase.ACTIVE) {
                pollTunnelHealth()
                if (connection.state.value.phase != ConnectionPhase.ACTIVE) break
                if (connection.expireIfNeeded(System.currentTimeMillis())) {
                    ShurikoVpnMonitorService.notifySessionExpired(application, mutableConnectedServerLabel.value)
                    break
                }
                val nowRealtime = SystemClock.elapsedRealtime()
                val startMs = connectedAtRealtimeMs ?: nowRealtime
                val elapsedSec = ((nowRealtime - startMs) / 1000L).coerceAtLeast(0L)
                val expiresAtMs = connection.state.value.expiresAtMs
                val remainingSec = if (expiresAtMs != null) {
                    ((expiresAtMs - System.currentTimeMillis()) / 1000L).coerceAtLeast(0L)
                } else {
                    (DEFAULT_SESSION_SECONDS - elapsedSec).coerceAtLeast(0L)
                }
                val currentTotals = trafficTotals()
                val prev = previousTotals
                val currentState = mutableTelemetry.value
                if (currentTotals != null) {
                    val rxDelta = if (prev != null) (currentTotals.first - prev.first).coerceAtLeast(0L) else 0L
                    val txDelta = if (prev != null) (currentTotals.second - prev.second).coerceAtLeast(0L) else 0L
                    val totalDelta = rxDelta + txDelta
                    var shouldFlush = false
                    val (monthlyBytes, limitBytes) = synchronized(quotaLock) {
                        if (currentPlan != "paid" && totalDelta > 0L) {
                            unreportedDeltaBytes += totalDelta
                        }
                        val elapsedSinceFlush = nowRealtime - lastFlushRealtimeMs
                        shouldFlush = currentPlan != "paid" && unreportedDeltaBytes > 0L && (
                            unreportedDeltaBytes >= QUOTA_REPORT_FLUSH_THRESHOLD_BYTES ||
                                elapsedSinceFlush >= QUOTA_REPORT_FLUSH_INTERVAL_MS
                            )
                        currentQuotaSnapshotLocked()
                    }
                    if (shouldFlush) {
                        flushPendingDeltaIfAny()
                    }
                    val quotaExceeded = currentPlan != "paid" && monthlyBytes >= limitBytes

                    val down = (rxDelta * 8.0) / 1_000_000.0
                    val up = (txDelta * 8.0) / 1_000_000.0

                    mutableTelemetry.value = VpnTelemetryState(
                        elapsedSeconds = elapsedSec,
                        remainingSeconds = remainingSec,
                        downMbps = down,
                        upMbps = up,
                        rxTotalBytes = currentTotals.first,
                        txTotalBytes = currentTotals.second,
                        monthlyUsedBytes = monthlyBytes,
                        monthlyLimitBytes = limitBytes,
                        isQuotaExceeded = quotaExceeded,
                        downHistoryMbps = appendSpeedSample(currentState.downHistoryMbps, down.toFloat()),
                        upHistoryMbps = appendSpeedSample(currentState.upHistoryMbps, up.toFloat()),
                    )

                    if (quotaExceeded) {
                        flushPendingDeltaIfAny(persistOfflineOnFailure = true)
                        connection.quotaExceeded()
                        ShurikoVpnMonitorService.notifyQuotaExceeded(application)
                        onQuotaCutoff?.invoke()
                        break
                    }
                } else {
                    val (monthlyBytes, limitBytes) = synchronized(quotaLock) {
                        currentQuotaSnapshotLocked()
                    }
                    val quotaExceeded = currentPlan != "paid" && monthlyBytes >= limitBytes
                    mutableTelemetry.value = currentState.copy(
                        elapsedSeconds = elapsedSec,
                        remainingSeconds = remainingSec,
                        downMbps = 0.0,
                        upMbps = 0.0,
                        monthlyUsedBytes = monthlyBytes,
                        monthlyLimitBytes = limitBytes,
                        isQuotaExceeded = quotaExceeded,
                        downHistoryMbps = appendSpeedSample(currentState.downHistoryMbps, 0f),
                        upHistoryMbps = appendSpeedSample(currentState.upHistoryMbps, 0f),
                    )
                    if (quotaExceeded) {
                        flushPendingDeltaIfAny(persistOfflineOnFailure = true)
                        connection.quotaExceeded()
                        ShurikoVpnMonitorService.notifyQuotaExceeded(application)
                        onQuotaCutoff?.invoke()
                        break
                    }
                }
                previousTotals = currentTotals
                delay(1000L)
            }
        }
    }

    fun bindTunnelStaleCallback(callback: (() -> Unit)?) {
        onTunnelStale = callback
        if (callback != null && staleWatch.claimPendingRecovery()) {
            callback()
        }
    }

    private fun updateNetworkAvailable(available: Boolean) {
        val restored = available && !lastNetworkAvailable
        if (!available) staleWatch.onNetworkLost()
        lastNetworkAvailable = available
        mutableNetworkAvailable.value = available
        if (!restored) return
        networkRestoredAtElapsedMs = SystemClock.elapsedRealtime()
        staleWatch.onNetworkRestored()
        appScope.launch { pollTunnelHealth() }
    }

    private fun pollTunnelHealth() {
        val phase = connection.state.value.phase
        if (phase == ConnectionPhase.ERROR) {
            if (staleWatch.consumeNetworkRetry()) dispatchStaleRecovery()
            return
        }
        if (phase != ConnectionPhase.ACTIVE) return
        val connectedAt = connectedAtRealtimeMs ?: return
        val nowElapsed = SystemClock.elapsedRealtime()
        val sinceNetwork = networkRestoredAtElapsedMs?.let { (nowElapsed - it).coerceAtLeast(0L) }
        when (
            staleWatch.onActiveTick(
                nowEpochMs = System.currentTimeMillis(),
                elapsedSinceConnectMs = (nowElapsed - connectedAt).coerceAtLeast(0L),
                elapsedSinceNetworkRestoreMs = sinceNetwork,
                handshakeEpochMs = tunnel.latestHandshakeEpochMillis(),
                nowElapsedMs = nowElapsed,
                canBounce = activeConfig != null,
            )
        ) {
            StaleTunnelAction.NONE -> Unit
            StaleTunnelAction.BOUNCE -> {
                val config = activeConfig ?: return
                appScope.launch(Dispatchers.IO) {
                    runCatching { tunnel.reconfigure(config) }
                }
            }
            StaleTunnelAction.RECOVER -> dispatchStaleRecovery()
        }
    }

    private fun dispatchStaleRecovery() {
        val callback = onTunnelStale
        if (callback == null) {
            staleWatch.noteCallbackMissing()
            connection.markAsleepDrop()
        } else {
            callback()
        }
    }
}
