package dev.shuriko.vpn.core.tunnel

import dev.shuriko.vpn.protocol.VpnProtocol

enum class ConnectionPhase { IDLE, PREPARING, PERMISSION, STARTING, ACTIVE, STOPPING, ERROR }

enum class ConnectionFailureReason {
    NONE,
    QUOTA_EXCEEDED,
    CONTROL_SERVER_UNREACHABLE,
    VPN_SERVER_UNREACHABLE,
    TOKEN_EXPIRED,
    TUNNEL_START_FAILED,
    TUNNEL_STALE,
    UNKNOWN,
}

const val MSG_RECONNECTING = "Reconnecting VPN…"
const val MSG_TUNNEL_STALE = "VPN dropped while the phone was asleep. Tap to reconnect."

data class ConnectionState(
    val phase: ConnectionPhase = ConnectionPhase.IDLE,
    val message: String = "VPN disconnected",
    val expiresAtMs: Long? = null,
    val failureReason: ConnectionFailureReason = ConnectionFailureReason.NONE,
    val failureHint: String? = null,
    val troubleshootingGuide: String? = null,
    val activeProtocol: VpnProtocol? = null,
) {
    val busy: Boolean
        get() = phase in listOf(
            ConnectionPhase.PREPARING,
            ConnectionPhase.PERMISSION,
            ConnectionPhase.STARTING,
            ConnectionPhase.STOPPING,
        )
}

// Kept in memory only and cleared when the connection is abandoned.
data class PreparedTunnel(
    val config: String,
    val expiresAtMs: Long,
    val protocol: VpnProtocol = VpnProtocol.WIREGUARD,
    /** Asks the exit node to remove this session. Blocking and best effort. */
    val closeSession: (() -> Unit)? = null,
)

class ConnectionFailure(
    message: String,
    val reason: ConnectionFailureReason = ConnectionFailureReason.UNKNOWN,
    val shortHint: String? = null,
    val troubleshootingGuide: String? = null,
) : Exception(message)

interface TunnelDriver {
    fun start(config: String): Boolean
    fun reconfigure(config: String): Boolean = start(config)
    fun stop()
    fun expireActive() = stop()
    /**
     * Called when the tunnel drops unexpectedly (e.g., sleep/asleep drop or failed reconnect)
     * while the user did not request disconnect. Implementations with an active kill switch
     * engage blackhole lockdown instead of tearing down the VPN interface.
     */
    fun onUnexpectedDrop() = stop()
}
