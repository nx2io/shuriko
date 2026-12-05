package dev.shuriko.vpn.feature.home.ui

import androidx.compose.animation.core.FastOutSlowInEasing
import dev.shuriko.vpn.core.tunnel.ConnectionPhase

internal const val DISCONNECT_SPIN_MS = 750
internal const val LOGO_FAST_DEG_PER_SEC = 360f // 1 full rotation per 1.0 second
internal const val LOGO_SLOW_DEG_PER_SEC = 30f // 1 full rotation per 12.0 seconds
internal const val LOGO_SPEED_TRANSITION_MS = 750 // 0.75s smooth speed transition from fast to slow
internal const val LOGO_MIN_DISCONNECT_CCW_DEG = 260f // Minimum counter-clockwise rotation back to 0°

/**
 * Deterministic 4-state machine for the VPN shuriken logo animation:
 * - [DISCONNECTED]: Logo is gray (inactive color), rotation angle = 0°, no animation running.
 * - [CONNECTING]: Logo turns active color, rotates clockwise continuously at fast speed (360°/s).
 * - [CONNECTED]: Smoothly eases speed from fast (360°/s) to slow (30°/s) over 0.75s, then continues at slow speed.
 * - [DISCONNECTING]: Stops clockwise spin, rotates counter-clockwise at least 260° back to 0° with ease-out,
 *   then turns gray and transitions to [DISCONNECTED].
 */
enum class VpnLogoAnimationState {
    DISCONNECTED,
    CONNECTING,
    CONNECTED,
    DISCONNECTING,
}

internal fun initialLogoAnimationState(phase: ConnectionPhase): VpnLogoAnimationState = when (phase) {
    ConnectionPhase.ACTIVE -> VpnLogoAnimationState.CONNECTED
    ConnectionPhase.PERMISSION,
    ConnectionPhase.PREPARING,
    ConnectionPhase.STARTING,
    -> VpnLogoAnimationState.CONNECTING
    ConnectionPhase.IDLE,
    ConnectionPhase.STOPPING,
    ConnectionPhase.ERROR,
    -> VpnLogoAnimationState.DISCONNECTED
}

internal fun nextLogoAnimationState(
    current: VpnLogoAnimationState,
    phase: ConnectionPhase,
): VpnLogoAnimationState = when (phase) {
    ConnectionPhase.PERMISSION,
    ConnectionPhase.PREPARING,
    ConnectionPhase.STARTING,
    -> VpnLogoAnimationState.CONNECTING

    ConnectionPhase.ACTIVE -> VpnLogoAnimationState.CONNECTED

    ConnectionPhase.STOPPING,
    ConnectionPhase.IDLE,
    ConnectionPhase.ERROR,
    -> when (current) {
        VpnLogoAnimationState.CONNECTING,
        VpnLogoAnimationState.CONNECTED,
        VpnLogoAnimationState.DISCONNECTING,
        -> VpnLogoAnimationState.DISCONNECTING
        VpnLogoAnimationState.DISCONNECTED -> VpnLogoAnimationState.DISCONNECTED
    }
}

internal fun normalizeAngleDeg(angleDeg: Float): Float {
    val mod = angleDeg % 360f
    return when {
        mod < 0f -> mod + 360f
        mod == 0f -> 0f
        else -> mod
    }
}

/**
 * Computes the counter-clockwise angular distance (>= 260°) required to rotate from
 * [currentAngleDeg] back to 0° (base orientation) along the shortest path after at least 260°.
 */
internal fun computeDisconnectCounterClockwiseSweepDeg(currentAngleDeg: Float): Float {
    val normalized = normalizeAngleDeg(currentAngleDeg)
    val extraToReachZero = normalizeAngleDeg(normalized - LOGO_MIN_DISCONNECT_CCW_DEG)
    return LOGO_MIN_DISCONNECT_CCW_DEG + extraToReachZero
}

/**
 * Smoothly interpolates clockwise angular speed from [startSpeedDegPerSec] down to
 * [LOGO_SLOW_DEG_PER_SEC] (30°/s = 1 rotation per 12s) over [transitionDurationMs].
 */
internal fun interpolateConnectedSpeedDegPerSec(
    startSpeedDegPerSec: Float,
    elapsedMs: Long,
    transitionDurationMs: Int = LOGO_SPEED_TRANSITION_MS,
): Float {
    if (transitionDurationMs <= 0 || elapsedMs >= transitionDurationMs) {
        return LOGO_SLOW_DEG_PER_SEC
    }
    val fraction = (elapsedMs.toFloat() / transitionDurationMs.toFloat()).coerceIn(0f, 1f)
    val eased = FastOutSlowInEasing.transform(fraction)
    return startSpeedDegPerSec + (LOGO_SLOW_DEG_PER_SEC - startSpeedDegPerSec) * eased
}
