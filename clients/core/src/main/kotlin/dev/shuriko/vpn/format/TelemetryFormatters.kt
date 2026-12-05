package dev.shuriko.vpn.format

import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.Locale

private const val BYTES_PER_GIB = 1024.0 * 1024.0 * 1024.0
private const val BYTES_PER_MIB = 1024.0 * 1024.0

fun formatDurationHms(totalSeconds: Long): String {
    val safe = totalSeconds.coerceAtLeast(0L)
    val hours = safe / 3600
    val minutes = (safe % 3600) / 60
    val seconds = safe % 60
    return String.format(Locale.US, "%02d:%02d:%02d", hours, minutes, seconds)
}

fun formatBytesCompact(bytes: Long): String {
    if (bytes < 1024L) return "$bytes B"
    val kb = bytes / 1024.0
    if (kb < 1024.0) return String.format(Locale.US, "%.1f KB", kb)
    val mb = kb / 1024.0
    if (mb < 1024.0) return String.format(Locale.US, "%.1f MB", mb)
    val gb = mb / 1024.0
    return String.format(Locale.US, "%.2f GB", gb)
}

fun formatQuotaBytes(bytes: Long): String {
    val safe = bytes.coerceAtLeast(0L)
    val gib = safe / BYTES_PER_GIB
    return if (gib >= 0.1) {
        String.format(Locale.US, "%.2f GB", gib)
    } else {
        val mib = safe / BYTES_PER_MIB
        String.format(Locale.US, "%.0f MB", mib)
    }
}

fun formatQuotaLimitGb(limitBytes: Long): String {
    val safe = limitBytes.coerceAtLeast(1L)
    val gib = safe / BYTES_PER_GIB
    return if (gib % 1.0 == 0.0) {
        String.format(Locale.US, "%.0f GB", gib)
    } else {
        String.format(Locale.US, "%.1f GB", gib)
    }
}

fun formatUtcResetDate(resetsAtMs: Long?): String {
    val instant = if (resetsAtMs != null && resetsAtMs > 0L) {
        Instant.ofEpochMilli(resetsAtMs)
    } else {
        val now = Instant.now().atZone(ZoneOffset.UTC)
        now.withDayOfMonth(1).plusMonths(1).toInstant()
    }
    return DateTimeFormatter.ofPattern("MMM d, yyyy 'UTC'", Locale.US)
        .withZone(ZoneOffset.UTC)
        .format(instant)
}
