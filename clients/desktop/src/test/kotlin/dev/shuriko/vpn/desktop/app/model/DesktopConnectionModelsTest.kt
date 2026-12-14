package dev.shuriko.vpn.desktop.app.model

import dev.shuriko.vpn.connect.FREE_MONTHLY_QUOTA_BYTES
import dev.shuriko.vpn.connect.QuotaSnapshot
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DesktopConnectionModelsTest {

    @Test
    fun usageRatioHandlesZeroNegativeAndClampsAtOne() {
        assertEquals(0f, DesktopQuotaState(usedBytes = 500L, limitBytes = 0L).usageRatio)
        assertEquals(0f, DesktopQuotaState(usedBytes = 500L, limitBytes = -10L).usageRatio)
        assertEquals(0.5f, DesktopQuotaState(usedBytes = 512L, limitBytes = 1024L).usageRatio, 0.0001f)
        assertEquals(1f, DesktopQuotaState(usedBytes = 2048L, limitBytes = 1024L).usageRatio)
    }

    @Test
    fun quotaSnapshotConvertsToDesktopQuotaWithDefaults() {
        val unlimited = QuotaSnapshot(
            month = "2026-10",
            usedBytes = 1234L,
            limitBytes = null,
            remainingBytes = null,
            resetsAtMs = 0L,
            exceeded = false,
        ).toDesktopQuota()
        assertEquals(1234L, unlimited.usedBytes)
        assertEquals(FREE_MONTHLY_QUOTA_BYTES, unlimited.limitBytes)
        assertNull(unlimited.resetsAtMs)
        assertFalse(unlimited.exceeded)

        val capped = QuotaSnapshot(
            month = "2026-10",
            usedBytes = FREE_MONTHLY_QUOTA_BYTES,
            limitBytes = FREE_MONTHLY_QUOTA_BYTES,
            remainingBytes = 0L,
            resetsAtMs = 1_800_000_000_000L,
            exceeded = true,
        ).toDesktopQuota()
        assertEquals(1_800_000_000_000L, capped.resetsAtMs)
        assertTrue(capped.exceeded)
    }
}
