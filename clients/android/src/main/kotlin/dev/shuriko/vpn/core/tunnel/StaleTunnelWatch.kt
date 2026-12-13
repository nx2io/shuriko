package dev.shuriko.vpn.core.tunnel

internal const val HANDSHAKE_STALE_AFTER_MS = 150_000L
internal const val CONNECT_GRACE_MS = 20_000L
internal const val NETWORK_GRACE_MS = 15_000L
internal const val BOUNCE_WAIT_MS = 8_000L
internal const val MAX_STALE_RECOVERIES = 3

internal enum class StaleTunnelAction { NONE, BOUNCE, RECOVER }

/**
 * A live WireGuard peer handshakes about every two minutes. The exit node deletes the peer
 * after three minutes without one. 150 seconds is inside that window, and past a normal rekey.
 */
internal fun isHandshakeUnhealthy(
    nowEpochMs: Long,
    handshakeEpochMs: Long?,
    elapsedSinceConnectMs: Long,
    elapsedSinceNetworkRestoreMs: Long?,
): Boolean {
    if (elapsedSinceConnectMs < CONNECT_GRACE_MS) return false
    if (elapsedSinceNetworkRestoreMs != null && elapsedSinceNetworkRestoreMs < NETWORK_GRACE_MS) return false
    if (handshakeEpochMs == null || handshakeEpochMs <= 0L) return true
    return nowEpochMs - handshakeEpochMs > HANDSHAKE_STALE_AFTER_MS
}

/**
 * Decides when a tunnel that still looks up has actually stopped passing traffic.
 * One bounce of the current config, then at most [MAX_STALE_RECOVERIES] fresh sessions.
 */
internal class StaleTunnelWatch {
    private var bounceStartedAtElapsed: Long? = null
    private var handshakeAtBounce: Long? = null
    private var attempts = 0
    private var inFlight = false
    private var recoveryArmed = false
    private var pendingUiRecovery = false
    private var waitingForNetwork = false
    private var sawLossWhileWaiting = false
    private var retryReady = false

    fun onNetworkLost() {
        if (waitingForNetwork) sawLossWhileWaiting = true
    }

    fun onNetworkRestored() {
        if (waitingForNetwork && sawLossWhileWaiting) {
            waitingForNetwork = false
            sawLossWhileWaiting = false
            retryReady = true
        }
    }

    fun onPhaseChanged(phase: ConnectionPhase) {
        when (phase) {
            ConnectionPhase.ACTIVE -> {
                inFlight = false
                recoveryArmed = false
            }
            ConnectionPhase.ERROR -> {
                inFlight = false
                bounceStartedAtElapsed = null
                handshakeAtBounce = null
                if (pendingUiRecovery) {
                    recoveryArmed = false
                    return
                }
                if (recoveryArmed) {
                    recoveryArmed = false
                    waitingForNetwork = true
                    sawLossWhileWaiting = false
                    retryReady = false
                }
            }
            ConnectionPhase.IDLE -> reset()
            else -> {
                inFlight = false
                bounceStartedAtElapsed = null
                handshakeAtBounce = null
            }
        }
    }

    fun onActiveTick(
        nowEpochMs: Long,
        elapsedSinceConnectMs: Long,
        elapsedSinceNetworkRestoreMs: Long?,
        handshakeEpochMs: Long?,
        nowElapsedMs: Long,
        canBounce: Boolean,
    ): StaleTunnelAction {
        if (inFlight || waitingForNetwork) return StaleTunnelAction.NONE
        val inGrace = elapsedSinceConnectMs < CONNECT_GRACE_MS ||
            (elapsedSinceNetworkRestoreMs != null && elapsedSinceNetworkRestoreMs < NETWORK_GRACE_MS)
        if (
            !isHandshakeUnhealthy(
                nowEpochMs = nowEpochMs,
                handshakeEpochMs = handshakeEpochMs,
                elapsedSinceConnectMs = elapsedSinceConnectMs,
                elapsedSinceNetworkRestoreMs = elapsedSinceNetworkRestoreMs,
            )
        ) {
            if (!inGrace) reset()
            else {
                bounceStartedAtElapsed = null
                handshakeAtBounce = null
            }
            return StaleTunnelAction.NONE
        }
        if (attempts >= MAX_STALE_RECOVERIES) return StaleTunnelAction.NONE
        val bounceAt = bounceStartedAtElapsed
        if (bounceAt == null) {
            if (!canBounce) return armRecover()
            bounceStartedAtElapsed = nowElapsedMs
            handshakeAtBounce = handshakeEpochMs?.takeIf { it > 0L }
            return StaleTunnelAction.BOUNCE
        }
        if (nowElapsedMs - bounceAt < BOUNCE_WAIT_MS) return StaleTunnelAction.NONE
        val bouncedHandshake = handshakeAtBounce
        val refreshed = handshakeEpochMs != null && handshakeEpochMs > 0L &&
            (bouncedHandshake == null || handshakeEpochMs > bouncedHandshake)
        if (refreshed) {
            reset()
            return StaleTunnelAction.NONE
        }
        return armRecover()
    }

    fun consumeNetworkRetry(): Boolean {
        if (!retryReady || attempts >= MAX_STALE_RECOVERIES) return false
        retryReady = false
        attempts += 1
        inFlight = true
        recoveryArmed = true
        return true
    }

    fun claimPendingRecovery(): Boolean {
        if (!pendingUiRecovery || attempts > MAX_STALE_RECOVERIES) return false
        pendingUiRecovery = false
        inFlight = true
        recoveryArmed = true
        return true
    }

    fun noteCallbackMissing() {
        pendingUiRecovery = true
        inFlight = false
    }

    private fun armRecover(): StaleTunnelAction {
        if (attempts >= MAX_STALE_RECOVERIES) return StaleTunnelAction.NONE
        attempts += 1
        inFlight = true
        recoveryArmed = true
        bounceStartedAtElapsed = null
        handshakeAtBounce = null
        return StaleTunnelAction.RECOVER
    }

    private fun reset() {
        bounceStartedAtElapsed = null
        handshakeAtBounce = null
        attempts = 0
        inFlight = false
        recoveryArmed = false
        pendingUiRecovery = false
        waitingForNetwork = false
        sawLossWhileWaiting = false
        retryReady = false
    }
}
