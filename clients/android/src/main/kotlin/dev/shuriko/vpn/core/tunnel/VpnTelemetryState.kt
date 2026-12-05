package dev.shuriko.vpn.core.tunnel

import androidx.compose.runtime.Immutable
import dev.shuriko.vpn.connect.FREE_MONTHLY_QUOTA_BYTES

const val SPEED_HISTORY_SECONDS = 60
const val SIX_HOURS_SECONDS = 6L * 60L * 60L

@Immutable
data class VpnTelemetryState(
    val elapsedSeconds: Long = 0L,
    val remainingSeconds: Long = 0L,
    val downMbps: Double = 0.0,
    val upMbps: Double = 0.0,
    val rxTotalBytes: Long = 0L,
    val txTotalBytes: Long = 0L,
    val monthlyUsedBytes: Long = 0L,
    val monthlyLimitBytes: Long = FREE_MONTHLY_QUOTA_BYTES,
    val isQuotaExceeded: Boolean = false,
    val downHistoryMbps: List<Float> = List(SPEED_HISTORY_SECONDS) { 0f },
    val upHistoryMbps: List<Float> = List(SPEED_HISTORY_SECONDS) { 0f },
)
