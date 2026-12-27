package dev.shuriko.vpn.connect

import dev.shuriko.vpn.protocol.ProtocolPreference
import dev.shuriko.vpn.protocol.SessionResumeState
import dev.shuriko.vpn.protocol.VpnProtocol
import dev.shuriko.vpn.testutil.CoreTestFixtures
import dev.shuriko.vpn.token.BlindTokenTier
import dev.shuriko.vpn.token.SpareTokenPool
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class ConnectPolicyTest {
    private val now = CoreTestFixtures.DEFAULT_NOW_MS

    @Test
    fun defaultSessionWindowIsSixHoursAndFreeMonthlyQuotaIsFiveGigabytes() {
        assertEquals(21_600L, DEFAULT_SESSION_SECONDS)
        assertEquals(5L * 1024L * 1024L * 1024L, FREE_MONTHLY_QUOTA_BYTES)
    }

    @Test
    fun freeUserWithoutATokenRefreshesDirectly() {
        assertEquals(ConnectStep.REFRESH_FREE, connectStep(ConnectInput("free", null, now)))
    }

    @Test
    fun freeUserWithExpiredOrZeroRemainingTokenRefreshesDirectly() {
        assertEquals(ConnectStep.REFRESH_FREE, connectStep(ConnectInput("free", now, now)))
        assertEquals(ConnectStep.REFRESH_FREE, connectStep(ConnectInput("free", now - 1L, now)))
    }

    @Test
    fun freeUserWithExceededQuotaIsBlockedWithUpgradePrompt() {
        assertEquals(
            ConnectStep.QUOTA_EXCEEDED,
            connectStep(ConnectInput("free", now + 2 * 60 * 60 * 1000, now, quotaExceeded = true)),
        )
        // Quota exceeded takes precedence over WARN_SOON on free tier
        assertEquals(
            ConnectStep.QUOTA_EXCEEDED,
            connectStep(ConnectInput("free", now + 5 * 60 * 1000, now, quotaExceeded = true)),
        )
    }

    @Test
    fun freeUserInsideTheWindowConnectsDirectly() {
        val step = connectStep(ConnectInput("free", now + 2 * 60 * 60 * 1000, now))
        assertEquals(ConnectStep.CONNECT, step)
    }

    @Test
    fun freeUserIsWarnedFifteenMinutesBeforeExpiry() {
        val step = connectStep(ConnectInput("free", now + 10 * 60 * 1000, now))
        assertEquals(ConnectStep.WARN_SOON, step)
        // Exact boundary (remaining == warnMs) also warns
        assertEquals(ConnectStep.WARN_SOON, connectStep(ConnectInput("free", now + 15 * 60 * 1000, now)))
        // Just above warnMs connects
        assertEquals(ConnectStep.CONNECT, connectStep(ConnectInput("free", now + 15 * 60 * 1000 + 1, now)))
    }

    @Test
    fun paidUserRefreshesDirectlyWhenTokenMissingOrExpiring() {
        assertEquals(ConnectStep.REFRESH_PAID, connectStep(ConnectInput("paid", null, now)))
        assertEquals(ConnectStep.CONNECT, connectStep(ConnectInput("paid", now + 2 * 60 * 60 * 1000, now)))
        assertEquals(ConnectStep.REFRESH_PAID, connectStep(ConnectInput("paid", now + 10 * 60 * 1000, now)))
        // Paid ignores quotaExceeded flag
        assertEquals(
            ConnectStep.CONNECT,
            connectStep(ConnectInput("paid", now + 2 * 60 * 60 * 1000, now, quotaExceeded = true)),
        )
    }

    @Test
    fun killSwitchHoldsTheTunnelUntilTheUserOrTheTokenEndsIt() {
        assertFalse(shouldTearDown(userDisconnect = false, tokenExpired = false, killSwitch = true))
        assertTrue(shouldTearDown(userDisconnect = true, tokenExpired = false, killSwitch = true))
        assertTrue(shouldTearDown(userDisconnect = false, tokenExpired = true, killSwitch = true))
        assertTrue(shouldTearDown(userDisconnect = false, tokenExpired = false, killSwitch = false))
    }

    @Test
    fun autoServerSelectionPrioritizesLoadOverLatencyAndUsesLatencyForCloseLoads() {
        val lowLoadCandidate = AutoServerCandidate(
            server = "us-dal-01",
            id = "us-dal-01",
            load = 15,
            pingMs = 60,
            freeTier = true,
        )
        val highLoadLowPingCandidate = AutoServerCandidate(
            server = "de-fra-01",
            id = "de-fra-01",
            load = 50,
            pingMs = 15,
            freeTier = true,
        )

        val lowLoadScore = computeServerAutoScore(lowLoadCandidate.load, lowLoadCandidate.pingMs)
        val highLoadScore = computeServerAutoScore(highLoadLowPingCandidate.load, highLoadLowPingCandidate.pingMs)
        assertTrue(lowLoadScore < highLoadScore, "Expected lower load node to have a better (lower) score")

        val chosen = selectOptimalServer(listOf(highLoadLowPingCandidate, lowLoadCandidate), plan = "free")
        assertEquals("us-dal-01", chosen)

        // When loads are equal (20%), lower latency wins
        val fastPingSameLoad = AutoServerCandidate(
            server = "us-nyc-01",
            id = "us-nyc-01",
            load = 20,
            pingMs = 25,
            freeTier = true,
        )
        val slowPingSameLoad = AutoServerCandidate(
            server = "us-lax-01",
            id = "us-lax-01",
            load = 20,
            pingMs = 140,
            freeTier = true,
        )
        assertEquals(
            "us-nyc-01",
            selectOptimalServer(listOf(slowPingSameLoad, fastPingSameLoad), plan = "free"),
        )

        // Free tier filters out Pro-only servers when free-tier nodes exist
        val proUltraLowLoad = AutoServerCandidate(
            server = "ch-zrh-pro",
            id = "ch-zrh-pro",
            load = 2,
            pingMs = 10,
            freeTier = false,
        )
        assertEquals(
            "us-nyc-01",
            selectOptimalServer(listOf(proUltraLowLoad, fastPingSameLoad), plan = "free"),
        )
        assertEquals(
            "ch-zrh-pro",
            selectOptimalServer(listOf(proUltraLowLoad, fastPingSameLoad), plan = "paid"),
        )
    }

    @Test
    fun selectOptimalServerHandlesEmptyAndUnmeasuredLatencyAndProFallback() {
        assertNull(selectOptimalServer<String>(emptyList(), plan = "free"))

        // If only paid nodes exist, free user still falls back to them rather than null
        val paidOnly = AutoServerCandidate("ch-1", "ch-1", load = 20, pingMs = null, freeTier = false)
        assertEquals("ch-1", selectOptimalServer(listOf(paidOnly), plan = "free"))

        // Clamping: negative load/ping and >ceiling ping clamp cleanly
        assertEquals(computeServerAutoScore(0, 0), computeServerAutoScore(-10, -5))
        assertEquals(computeServerAutoScore(100, 300), computeServerAutoScore(150, 999))
    }

    @Test
    fun sameNodeFallbackAndReconnectResumeWithoutBurningExtraBlindTokens() {
        val expSec = (now / 1000L) + 6 * 3600L
        val pool = SpareTokenPool(listOf(CoreTestFixtures.makeV2Token("spare-1", BlindTokenTier.FREE_16M, expSec)))
        val activeSession = CoreTestFixtures.sampleSessionResumeState(
            nodeId = "eu-frankfurt-1",
            tier = BlindTokenTier.FREE_16M,
            nowMs = now,
            expiresAtMs = expSec * 1000L,
        )

        // Same node within 30m idle & 6h cap: MUST resume without spending the spare token
        val resumePlan = planSessionAction(
            targetNodeId = "eu-frankfurt-1",
            plan = "free",
            preference = ProtocolPreference.AUTO,
            healthyProtocols = setOf(VpnProtocol.WIREGUARD, VpnProtocol.HYSTERIA2, VpnProtocol.VLESS),
            cachedFastest = VpnProtocol.HYSTERIA2,
            resumeState = activeSession,
            sparePool = pool,
            nowMs = now,
        )
        assertEquals(SessionActionKind.RESUME_SAME_NODE, resumePlan.kind)
        assertNull(resumePlan.spareToken)
        assertEquals(1, pool.size(now))

        // After 31 minutes idle on same node: resume expires and spends 1 spare token
        val idleExpiredPlan = planSessionAction(
            targetNodeId = "eu-frankfurt-1",
            plan = "free",
            preference = ProtocolPreference.AUTO,
            healthyProtocols = setOf(VpnProtocol.WIREGUARD, VpnProtocol.VLESS),
            cachedFastest = null,
            resumeState = activeSession,
            sparePool = pool,
            nowMs = now + 31L * 60L * 1000L,
        )
        assertEquals(SessionActionKind.OPEN_WITH_SPARE_TOKEN, idleExpiredPlan.kind)
        assertEquals("spare-1", idleExpiredPlan.spareToken?.prepared)
        assertEquals(0, pool.size(now))

        // With no valid spares left: triggers MINT_FRESH_TOKEN recovery
        val emptyPoolPlan = planSessionAction(
            targetNodeId = "us-nyc-1",
            plan = "free",
            preference = ProtocolPreference.AUTO,
            healthyProtocols = setOf(VpnProtocol.VLESS),
            cachedFastest = null,
            resumeState = activeSession,
            sparePool = pool,
            nowMs = now,
        )
        assertEquals(SessionActionKind.MINT_FRESH_TOKEN, emptyPoolPlan.kind)
    }

    @Test
    fun planSessionActionUpgradesFree16mAt75PercentThresholdInsteadOfResuming() {
        val expSec = (now / 1000L) + 3600L
        val token256 = CoreTestFixtures.makeV2Token("spare-256", BlindTokenTier.FREE_256M, expSec)
        val token16 = CoreTestFixtures.makeV2Token("spare-16", BlindTokenTier.FREE_16M, expSec)
        val pool = SpareTokenPool(listOf(token16, token256))

        val highUsageResume = CoreTestFixtures.sampleSessionResumeState(
            nodeId = "eu-frankfurt-1",
            tier = BlindTokenTier.FREE_16M,
            nowMs = now,
            expiresAtMs = expSec * 1000L,
            transferredBytes = SessionResumeState.FREE_16M_UPGRADE_THRESHOLD_BYTES,
        )

        val plan = planSessionAction(
            targetNodeId = "eu-frankfurt-1",
            plan = "free",
            preference = ProtocolPreference.AUTO,
            healthyProtocols = setOf(VpnProtocol.WIREGUARD),
            cachedFastest = null,
            resumeState = highUsageResume,
            sparePool = pool,
            nowMs = now,
        )
        assertEquals(SessionActionKind.OPEN_WITH_SPARE_TOKEN, plan.kind)
        assertEquals(BlindTokenTier.FREE_256M, plan.preferredTier)
        assertEquals("spare-256", plan.spareToken?.prepared)
    }
}
