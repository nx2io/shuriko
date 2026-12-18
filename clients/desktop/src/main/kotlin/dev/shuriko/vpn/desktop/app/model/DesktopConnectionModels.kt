package dev.shuriko.vpn.desktop.app.model

import dev.shuriko.vpn.connect.FREE_MONTHLY_QUOTA_BYTES
import dev.shuriko.vpn.connect.QuotaSnapshot
import dev.shuriko.vpn.protocol.VpnProtocol

enum class DesktopConnectionPhase {
    IDLE,
    PREPARING,
    STARTING,
    ACTIVE,
    STOPPING,
    ERROR,
}

enum class DesktopFailureReason {
    NONE,
    QUOTA_EXCEEDED,
    SERVER_UNREACHABLE,
    CONTROL_UNREACHABLE,
    TOKEN_EXPIRED,
    TUNNEL_START_FAILED,
    WIREGUARD_MISSING,
    GENERIC,
}

data class DesktopConnectResult(
    val connected: Boolean,
    val failureReason: DesktopFailureReason = DesktopFailureReason.NONE,
    val quotaExceeded: Boolean = false,
    val attemptedProtocol: VpnProtocol? = null,
    val errorDetail: String? = null,
)

data class DesktopTelemetryState(
    val rxBytes: Long = 0L,
    val txBytes: Long = 0L,
    val downloadBps: Double = 0.0,
    val uploadBps: Double = 0.0,
    val durationSec: Long = 0L,
)

data class DesktopQuotaState(
    val usedBytes: Long = 0L,
    val limitBytes: Long = FREE_MONTHLY_QUOTA_BYTES,
    val resetsAtMs: Long? = null,
    val exceeded: Boolean = false,
) {
    val usageRatio: Float
        get() = if (limitBytes <= 0L) 0f else (usedBytes.toFloat() / limitBytes.toFloat()).coerceIn(0f, 1f)
}

fun QuotaSnapshot.toDesktopQuota(): DesktopQuotaState = DesktopQuotaState(
    usedBytes = usedBytes,
    limitBytes = limitBytes ?: FREE_MONTHLY_QUOTA_BYTES,
    resetsAtMs = resetsAtMs.takeIf { it > 0L },
    exceeded = exceeded,
)
