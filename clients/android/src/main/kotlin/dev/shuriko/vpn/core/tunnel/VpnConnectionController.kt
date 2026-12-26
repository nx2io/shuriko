package dev.shuriko.vpn.core.tunnel

import dev.shuriko.vpn.protocol.VpnProtocol
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

private const val SESSION_CLOSE_WAIT_MS = 2_000L

class VpnConnectionController(
    private val driver: TunnelDriver,
    private val scope: CoroutineScope,
    private val worker: CoroutineDispatcher = Dispatchers.IO,
    private val now: () -> Long = System::currentTimeMillis,
) {
    private val mutableState = MutableStateFlow(ConnectionState())
    val state = mutableState.asStateFlow()
    private val tunnelLock = Mutex()
    private var operation: Job? = null
    private var pendingBuild: (() -> PreparedTunnel)? = null
    private var permissionRequested = false
    private var generation = 0
    private var closeSession: (() -> Unit)? = null

    /**
     * Updates the live progress message (and optional granted token expiration timestamp)
     * while the connection is in [ConnectionPhase.PREPARING] or [ConnectionPhase.STARTING].
     */
    fun updateProgress(message: String, expiresAtMs: Long? = state.value.expiresAtMs) {
        val current = state.value
        if (current.phase == ConnectionPhase.PREPARING || current.phase == ConnectionPhase.STARTING) {
            mutableState.value = current.copy(
                message = message,
                expiresAtMs = expiresAtMs ?: current.expiresAtMs,
            )
        }
    }

    /**
     * Starts a connection request. The VPN permission dialog is requested first; the token and
     * tunnel are only prepared once the user has allowed the VPN, so a tap on Connect always
     * reaches the system consent prompt even when the server is unreachable.
     */
    fun prepare(build: () -> PreparedTunnel) {
        if (state.value.busy || state.value.phase == ConnectionPhase.ACTIVE || permissionRequested) return
        ++generation
        pendingBuild = build
        mutableState.value = ConnectionState(
            phase = ConnectionPhase.PERMISSION,
            message = "Waiting for VPN permission…",
            expiresAtMs = state.value.expiresAtMs?.takeIf { it > now() },
        )
    }

    /**
     * Switches an already-ACTIVE tunnel to a newly selected exit node without re-prompting
     * for Android VPN permission. If the tunnel is not currently active, delegates to [prepare].
     */
    fun switchServer(build: () -> PreparedTunnel) {
        if (state.value.phase != ConnectionPhase.ACTIVE) {
            prepare(build)
            return
        }
        val request = ++generation
        operation?.cancel()
        pendingBuild = null
        permissionRequested = false
        val retainedExpiresAt = state.value.expiresAtMs?.takeIf { it > now() }
        mutableState.value = ConnectionState(
            phase = ConnectionPhase.PREPARING,
            message = "Switching VPN server…",
            expiresAtMs = retainedExpiresAt,
        )
        operation = scope.launch {
            try {
                val prepared = withContext(worker) { build() }
                if (request != generation) return@launch
                closeSession = prepared.closeSession
                if (prepared.expiresAtMs <= now()) {
                    throw ConnectionFailure(
                        message = "Connection token expired. Tap to request a fresh session.",
                        reason = ConnectionFailureReason.TOKEN_EXPIRED,
                        shortHint = "session token expired · tap to retry",
                    )
                }
                mutableState.value = ConnectionState(
                    phase = ConnectionPhase.STARTING,
                    message = "Connecting to new server…",
                    expiresAtMs = prepared.expiresAtMs,
                )
                tunnelLock.withLock {
                    withContext(worker) {
                        var switched = driver.reconfigure(prepared.config)
                        if (!switched) {
                            switched = driver.start(prepared.config)
                        }
                        if (!switched) {
                            val label = protocolDisplayName(prepared.protocol)
                            throw ConnectionFailure(
                                message = "$label could not switch to the selected server. Tap to retry.",
                                reason = ConnectionFailureReason.TUNNEL_START_FAILED,
                                shortHint = "server switch failed · tap to retry",
                            )
                        }
                    }
                }
                if (request == generation) {
                    mutableState.value = ConnectionState(
                        phase = ConnectionPhase.ACTIVE,
                        message = "VPN tunnel active",
                        expiresAtMs = prepared.expiresAtMs,
                        activeProtocol = prepared.protocol,
                    )
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                if (request == generation) {
                    fail(error, "Could not switch VPN servers. Try again.")
                }
            }
        }
    }

    // Prevents a second permission dialog after Activity recreation.
    fun claimPermissionRequest(): Boolean {
        if (state.value.phase != ConnectionPhase.PERMISSION || pendingBuild == null || permissionRequested) return false
        permissionRequested = true
        return true
    }

    fun permissionResult(granted: Boolean) {
        permissionRequested = false
        val build = pendingBuild ?: return
        pendingBuild = null
        val retainedExpiresAt = state.value.expiresAtMs?.takeIf { it > now() }
        if (!granted) {
            mutableState.value = ConnectionState(
                phase = ConnectionPhase.IDLE,
                message = "VPN permission denied. Tap Connect to try again.",
                expiresAtMs = retainedExpiresAt,
            )
            return
        }
        val request = generation
        mutableState.value = ConnectionState(
            phase = ConnectionPhase.PREPARING,
            message = "Preparing VPN connection…",
            expiresAtMs = retainedExpiresAt,
        )
        operation = scope.launch {
            try {
                val prepared = withContext(worker) { build() }
                if (request != generation) return@launch
                closeSession = prepared.closeSession
                if (prepared.expiresAtMs <= now()) {
                    throw ConnectionFailure(
                        message = "Connection token expired. Tap to request a fresh session.",
                        reason = ConnectionFailureReason.TOKEN_EXPIRED,
                        shortHint = "session token expired · tap to retry",
                    )
                }
                mutableState.value = ConnectionState(
                    phase = ConnectionPhase.STARTING,
                    message = "Starting VPN tunnel…",
                    expiresAtMs = prepared.expiresAtMs,
                )
                tunnelLock.withLock {
                    withContext(worker) {
                        var started = driver.start(prepared.config)
                        if (!started) {
                            started = driver.start(prepared.config)
                        }
                        if (!started) {
                            val label = protocolDisplayName(prepared.protocol)
                            throw ConnectionFailure(
                                message = "$label could not start the VPN tunnel. Tap to retry.",
                                reason = ConnectionFailureReason.TUNNEL_START_FAILED,
                                shortHint = "tunnel start failed · tap to retry",
                            )
                        }
                    }
                }
                if (request == generation) {
                    mutableState.value = ConnectionState(
                        phase = ConnectionPhase.ACTIVE,
                        message = "VPN tunnel active",
                        expiresAtMs = prepared.expiresAtMs,
                        activeProtocol = prepared.protocol,
                    )
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                if (request == generation) {
                    val fallback = if (state.value.phase == ConnectionPhase.STARTING) {
                        "Could not start the VPN tunnel. Try again."
                    } else {
                        "Could not prepare the connection. Check the server and try again."
                    }
                    fail(error, fallback)
                }
            }
        }
    }

    /**
     * Hot-reloads the WireGuard configuration (e.g., updated DNS servers, Local Network, or Split Tunneling)
     * while the tunnel is ACTIVE, keeping the session active and flushing the system DNS cache.
     */
    fun reconfigureActive(config: String) {
        if (state.value.phase != ConnectionPhase.ACTIVE) return
        val request = generation
        scope.launch {
            try {
                tunnelLock.withLock {
                    if (request != generation || state.value.phase != ConnectionPhase.ACTIVE) return@withLock
                    withContext(worker) {
                        driver.reconfigure(config)
                    }
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                // Keep existing state if hot reload fails
            }
        }
    }

    /**
     * Automatically tears down the active tunnel when the session token window reaches
     * its expiration timestamp, returning true if expiration triggered a disconnect.
     */
    fun expireIfNeeded(nowMs: Long = now()): Boolean {
        val current = state.value
        if (current.phase != ConnectionPhase.ACTIVE) return false
        val expiresAtMs = current.expiresAtMs ?: return false
        if (nowMs < expiresAtMs) return false
        ++generation
        operation?.cancel()
        pendingBuild = null
        permissionRequested = false
        mutableState.value = ConnectionState(ConnectionPhase.STOPPING, "Session expired. Disconnecting VPN…")
        operation = scope.launch {
            try {
                tunnelLock.withLock { withContext(worker) { driver.expireActive() } }
                mutableState.value = ConnectionState(
                    phase = ConnectionPhase.IDLE,
                    message = "Session expired. Tap Connect to start a fresh session.",
                )
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                fail(error, "Session expired, but could not stop the VPN tunnel.")
            }
        }
        return true
    }

    /**
     * Cleanly tears down an active free-tier tunnel the moment the monthly 5 GB hard cap is hit.
     */
    fun quotaExceeded() {
        val current = state.value
        if (current.phase != ConnectionPhase.ACTIVE && current.phase != ConnectionPhase.STARTING) {
            mutableState.value = ConnectionState(
                phase = ConnectionPhase.IDLE,
                message = "Monthly free data limit reached. Upgrade to Shuriko Pro for unlimited data.",
                failureReason = ConnectionFailureReason.QUOTA_EXCEEDED,
            )
            return
        }
        ++generation
        operation?.cancel()
        pendingBuild = null
        permissionRequested = false
        mutableState.value = ConnectionState(
            phase = ConnectionPhase.STOPPING,
            message = "Monthly free data limit reached. Disconnecting VPN…",
            failureReason = ConnectionFailureReason.QUOTA_EXCEEDED,
        )
        operation = scope.launch {
            try {
                tunnelLock.withLock { withContext(worker) { driver.expireActive() } }
                mutableState.value = ConnectionState(
                    phase = ConnectionPhase.IDLE,
                    message = "Monthly free data limit reached. Upgrade to Shuriko Pro for unlimited data.",
                    failureReason = ConnectionFailureReason.QUOTA_EXCEEDED,
                )
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                fail(error, "Monthly free data limit reached, but could not stop the VPN tunnel.")
            }
        }
    }

    fun disconnect() {
        val currentExpiresAt = state.value.expiresAtMs
        ++generation
        operation?.cancel()
        pendingBuild = null
        permissionRequested = false
        mutableState.value = ConnectionState(
            phase = ConnectionPhase.STOPPING,
            message = "Disconnecting VPN…",
            expiresAtMs = currentExpiresAt,
        )
        operation = scope.launch {
            try {
                tunnelLock.withLock { withContext(worker) { driver.stop() } }
                closeSessionOnNode()
                mutableState.value = ConnectionState(
                    phase = ConnectionPhase.IDLE,
                    message = "VPN disconnected",
                    expiresAtMs = currentExpiresAt?.takeIf { it > now() },
                )
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                fail(error, "Could not stop the VPN tunnel. Try Disconnect again.")
            }
        }
    }

    /**
     * Runs after the tunnel is down. The request keeps running in [scope] if the node is slow,
     * so an unreachable node cannot hold the UI in [ConnectionPhase.STOPPING].
     */
    private suspend fun closeSessionOnNode() {
        val close = closeSession ?: return
        closeSession = null
        val closing = scope.launch(worker) { runCatching(close) }
        withTimeoutOrNull(SESSION_CLOSE_WAIT_MS) { closing.join() }
    }

    /**
     * Rebuilds an already-permitted tunnel after the exit node has dropped the peer.
     * Skips the VPN permission dialog. Failure leaves [ConnectionPhase.ERROR] so the UI
     * does not keep reporting Connected.
     */
    fun recoverFromStale(build: () -> PreparedTunnel) {
        val phase = state.value.phase
        if (phase != ConnectionPhase.ACTIVE && phase != ConnectionPhase.ERROR) return
        if (state.value.busy) return
        val request = ++generation
        operation?.cancel()
        pendingBuild = null
        permissionRequested = false
        val retainedExpiresAt = state.value.expiresAtMs?.takeIf { it > now() }
        mutableState.value = ConnectionState(
            phase = ConnectionPhase.PREPARING,
            message = MSG_RECONNECTING,
            expiresAtMs = retainedExpiresAt,
        )
        operation = scope.launch {
            try {
                val prepared = withContext(worker) { build() }
                if (request != generation) return@launch
                closeSession = prepared.closeSession
                if (prepared.expiresAtMs <= now()) {
                    throw ConnectionFailure(
                        message = "Connection token expired. Tap to request a fresh session.",
                        reason = ConnectionFailureReason.TOKEN_EXPIRED,
                        shortHint = "session token expired · tap to retry",
                    )
                }
                mutableState.value = ConnectionState(
                    phase = ConnectionPhase.STARTING,
                    message = "Starting VPN tunnel…",
                    expiresAtMs = prepared.expiresAtMs,
                )
                tunnelLock.withLock {
                    withContext(worker) {
                        var started = driver.reconfigure(prepared.config)
                        if (!started) started = driver.start(prepared.config)
                        if (!started) {
                            throw ConnectionFailure(
                                message = MSG_TUNNEL_STALE,
                                reason = ConnectionFailureReason.TUNNEL_STALE,
                                shortHint = "connection dropped · tap to reconnect",
                            )
                        }
                    }
                }
                if (request == generation) {
                    mutableState.value = ConnectionState(
                        phase = ConnectionPhase.ACTIVE,
                        message = "VPN tunnel active",
                        expiresAtMs = prepared.expiresAtMs,
                        activeProtocol = prepared.protocol,
                    )
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                if (request == generation) {
                    fail(error, MSG_TUNNEL_STALE)
                }
            }
        }
    }

    /**
     * The interface is still up, but the peer is gone and nobody can redeem a new session yet.
     * Drops the blackholed tunnel and reports the disconnect.
     */
    fun markAsleepDrop() {
        if (state.value.phase != ConnectionPhase.ACTIVE) return
        ++generation
        operation?.cancel()
        pendingBuild = null
        permissionRequested = false
        val retainedExpiresAt = state.value.expiresAtMs?.takeIf { it > now() }
        mutableState.value = ConnectionState(
            phase = ConnectionPhase.ERROR,
            message = MSG_TUNNEL_STALE,
            expiresAtMs = retainedExpiresAt,
            failureReason = ConnectionFailureReason.TUNNEL_STALE,
            failureHint = "connection dropped · tap to reconnect",
        )
        scope.launch {
            try {
                tunnelLock.withLock { withContext(worker) { driver.onUnexpectedDrop() } }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                // The UI is already in ERROR. A failed stop must not flip it back to Connected.
            }
        }
    }

    fun tunnelStopped() {
        if (state.value.phase == ConnectionPhase.ACTIVE) {
            val currentExpiresAt = state.value.expiresAtMs?.takeIf { it > now() }
            mutableState.value = ConnectionState(
                phase = ConnectionPhase.IDLE,
                message = "VPN tunnel stopped",
                expiresAtMs = currentExpiresAt,
            )
        }
    }

    private fun fail(error: Exception, fallback: String) {
        pendingBuild = null
        val retainedExpiresAt = state.value.expiresAtMs?.takeIf { it > now() }
        val failure = error as? ConnectionFailure
        val staleFallback = failure == null && fallback == MSG_TUNNEL_STALE
        mutableState.value = ConnectionState(
            phase = ConnectionPhase.ERROR,
            message = failure?.message?.takeIf { it.isNotBlank() } ?: fallback,
            expiresAtMs = retainedExpiresAt,
            failureReason = failure?.reason ?: if (staleFallback) {
                ConnectionFailureReason.TUNNEL_STALE
            } else {
                ConnectionFailureReason.UNKNOWN
            },
            failureHint = failure?.shortHint ?: if (staleFallback) "connection dropped · tap to reconnect" else null,
            troubleshootingGuide = failure?.troubleshootingGuide,
        )
    }

    private fun protocolDisplayName(protocol: VpnProtocol): String = when (protocol) {
        VpnProtocol.WIREGUARD -> "WireGuard"
        VpnProtocol.VLESS -> "VLESS + REALITY"
        VpnProtocol.HYSTERIA2 -> "Hysteria 2"
    }
}
