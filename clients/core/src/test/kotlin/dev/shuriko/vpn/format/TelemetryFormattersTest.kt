package dev.shuriko.vpn.format

import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class TelemetryFormattersTest {

    @Test
    fun formatDurationHmsHandlesZeroNegativeAndMultiHourDurations() {
        assertEquals("00:00:00", formatDurationHms(-5L))
        assertEquals("00:00:00", formatDurationHms(0L))
        assertEquals("00:01:05", formatDurationHms(65L))
        assertEquals("01:01:01", formatDurationHms(3661L))
        assertEquals("100:00:00", formatDurationHms(360_000L))
    }

    @Test
    fun formatBytesCompactFormatsAcrossBytesKilobytesMegabytesAndGigabytes() {
        assertEquals("0 B", formatBytesCompact(0L))
        assertEquals("1023 B", formatBytesCompact(1023L))
        assertEquals("1.0 KB", formatBytesCompact(1024L))
        assertEquals("1.5 MB", formatBytesCompact((1.5 * 1024 * 1024).toLong()))
        assertEquals("2.50 GB", formatBytesCompact((2.5 * 1024 * 1024 * 1024).toLong()))
    }

    @Test
    fun formatQuotaBytesSwitchesAtOneTenthGibibyteBoundary() {
        assertEquals("0 MB", formatQuotaBytes(-100L))
        assertEquals("0 MB", formatQuotaBytes(0L))
        assertEquals("50 MB", formatQuotaBytes(50L * 1024L * 1024L))
        assertEquals("0.10 GB", formatQuotaBytes((0.10 * 1024 * 1024 * 1024).toLong() + 1024L))
        assertEquals("1.50 GB", formatQuotaBytes((1.5 * 1024 * 1024 * 1024).toLong()))
    }

    @Test
    fun formatQuotaLimitGbFormatsWholeAndFractionalGigabytes() {
        assertEquals("2 GB", formatQuotaLimitGb(2L * 1024L * 1024L * 1024L))
        assertEquals("1.5 GB", formatQuotaLimitGb((1.5 * 1024 * 1024 * 1024).toLong()))
        assertEquals("0.0 GB", formatQuotaLimitGb(0L))
    }

    @Test
    fun formatUtcResetDateFormatsExplicitTimestampAndNextMonthFallback() {
        // 2026-11-01T00:00:00Z = 1793491200000L
        assertEquals("Nov 1, 2026 UTC", formatUtcResetDate(1793491200000L))

        val expectedNextMonth = Instant.now().atZone(ZoneOffset.UTC)
            .withDayOfMonth(1).plusMonths(1).toInstant()
            .let {
                DateTimeFormatter.ofPattern("MMM d, yyyy 'UTC'", Locale.US)
                    .withZone(ZoneOffset.UTC)
                    .format(it)
            }
        assertEquals(expectedNextMonth, formatUtcResetDate(null))
        assertEquals(expectedNextMonth, formatUtcResetDate(0L))
        assertTrue(formatUtcResetDate(1793491200000L).endsWith("UTC"))
    }
}
