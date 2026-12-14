package dev.shuriko.vpn.protocol

import dev.shuriko.vpn.testutil.CoreTestFixtures
import dev.shuriko.vpn.token.BlindTokenTier
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class SessionResumeStateTest {
    private val now = CoreTestFixtures.DEFAULT_NOW_MS

    @Test
    fun canResumeOnEnforcesSameNodeSecretIdleWindowHardCapsAndMinRemaining() {
        val freeState = CoreTestFixtures.sampleSessionResumeState(
            nodeId = "de-fra-1",
            tier = BlindTokenTier.FREE_16M,
            nowMs = now,
            createdAtMs = now - 60_000L,
            lastActiveAtMs = now - 60_000L,
            expiresAtMs = now + 8L * 3600L * 1000L,
        )

        assertTrue(freeState.canResumeOn("de-fra-1", now))
        assertFalse(freeState.canResumeOn("us-nyc-1", now))
        assertFalse(freeState.copy(sessionSecret = "   ").canResumeOn("de-fra-1", now))

        // 30m idle window boundary
        val idleAtBoundary = freeState.lastActiveAtMs + SessionResumeState.DEFAULT_IDLE_RESUME_WINDOW_MS
        assertTrue(freeState.canResumeOn("de-fra-1", idleAtBoundary))
        assertFalse(freeState.canResumeOn("de-fra-1", idleAtBoundary + 1L))

        // 6h free hard cap
        val longFree = freeState.copy(lastActiveAtMs = now + 5L * 3600L * 1000L + 45L * 60L * 1000L)
        assertTrue(longFree.canResumeOn("de-fra-1", freeState.createdAtMs + SessionResumeState.FREE_HARD_CAP_MS - 1L))
        assertFalse(longFree.canResumeOn("de-fra-1", freeState.createdAtMs + SessionResumeState.FREE_HARD_CAP_MS))

        // 24h paid hard cap
        val paidState = freeState.copy(
            tier = BlindTokenTier.PAID,
            lastActiveAtMs = now + 22L * 3600L * 1000L + 45L * 60L * 1000L,
            expiresAtMs = now + 30L * 3600L * 1000L,
        )
        assertTrue(paidState.canResumeOn("de-fra-1", paidState.createdAtMs + 23L * 3600L * 1000L))
        assertFalse(paidState.canResumeOn("de-fra-1", paidState.createdAtMs + SessionResumeState.PAID_HARD_CAP_MS))

        // Remaining time <= minRemainingMs is rejected
        assertFalse(freeState.canResumeOn("de-fra-1", freeState.expiresAtMs - SessionResumeState.DEFAULT_MIN_REMAINING_MS))
    }

    @Test
    fun shouldUpgradeTo256mAndWithActivityWorkCorrectly() {
        val base = CoreTestFixtures.sampleSessionResumeState(
            tier = BlindTokenTier.FREE_16M,
            transferredBytes = SessionResumeState.FREE_16M_UPGRADE_THRESHOLD_BYTES - 1L,
        )
        assertFalse(base.shouldUpgradeTo256m())
        assertTrue(base.withActivity(now + 10_000L, VpnProtocol.HYSTERIA2, SessionResumeState.FREE_16M_UPGRADE_THRESHOLD_BYTES).shouldUpgradeTo256m())

        assertFalse(base.copy(tier = BlindTokenTier.FREE_256M, transferredBytes = 50_000_000L).shouldUpgradeTo256m())
        assertFalse(base.copy(tier = BlindTokenTier.PAID, transferredBytes = 50_000_000L).shouldUpgradeTo256m())

        val updated = base.withActivity(now + 5_000L, protocol = VpnProtocol.VLESS, transferredBytes = 9999L)
        assertEquals(VpnProtocol.VLESS, updated.activeProtocol)
        assertEquals(now + 5_000L, updated.lastActiveAtMs)
        assertEquals(9999L, updated.transferredBytes)
    }
}
