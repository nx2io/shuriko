package dev.shuriko.vpn.tunnel

import dev.shuriko.vpn.connect.ConnectStep
import dev.shuriko.vpn.core.tunnel.BOUNCE_WAIT_MS
import dev.shuriko.vpn.core.tunnel.CONNECT_GRACE_MS
import dev.shuriko.vpn.core.tunnel.ConnectionPhase
import dev.shuriko.vpn.core.tunnel.HANDSHAKE_STALE_AFTER_MS
import dev.shuriko.vpn.core.tunnel.MAX_STALE_RECOVERIES
import dev.shuriko.vpn.core.tunnel.StaleTunnelAction
import dev.shuriko.vpn.core.tunnel.StaleTunnelWatch
import dev.shuriko.vpn.core.tunnel.isHandshakeUnhealthy
import dev.shuriko.vpn.feature.home.domain.stepForcingFreshToken
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class StaleTunnelWatchTest {
    @Test fun freshHandshakeIsHealthy() {
        val now = 1_000_000L
        assertFalse(
            isHandshakeUnhealthy(
                nowEpochMs = now,
                handshakeEpochMs = now - 10_000L,
                elapsedSinceConnectMs = 60_000L,
                elapsedSinceNetworkRestoreMs = null,
            ),
        )
    }

    @Test fun missingHandshakeAfterConnectGraceIsUnhealthy() {
        assertTrue(
            isHandshakeUnhealthy(
                nowEpochMs = 1_000_000L,
                handshakeEpochMs = null,
                elapsedSinceConnectMs = CONNECT_GRACE_MS,
                elapsedSinceNetworkRestoreMs = null,
            ),
        )
    }

    @Test fun handshakeOlderThanIdleWindowIsUnhealthy() {
        val now = 2_000_000L
        assertTrue(
            isHandshakeUnhealthy(
                nowEpochMs = now,
                handshakeEpochMs = now - HANDSHAKE_STALE_AFTER_MS - 1L,
                elapsedSinceConnectMs = 60_000L,
                elapsedSinceNetworkRestoreMs = null,
            ),
        )
    }

    @Test fun missingHandshakeInsideConnectGraceIsHealthy() {
        assertFalse(
            isHandshakeUnhealthy(
                nowEpochMs = 1_000_000L,
                handshakeEpochMs = null,
                elapsedSinceConnectMs = CONNECT_GRACE_MS - 1L,
                elapsedSinceNetworkRestoreMs = null,
            ),
        )
    }

    @Test fun missingHandshakeInsideNetworkGraceIsHealthy() {
        assertFalse(
            isHandshakeUnhealthy(
                nowEpochMs = 1_000_000L,
                handshakeEpochMs = null,
                elapsedSinceConnectMs = 60_000L,
                elapsedSinceNetworkRestoreMs = 1_000L,
            ),
        )
    }

    @Test fun staleTunnelBouncesOnceThenRecoversWhenHandshakeDoesNotRefresh() {
        val watch = StaleTunnelWatch()
        val now = 5_000_000L
        val staleHandshake = now - HANDSHAKE_STALE_AFTER_MS - 5_000L
        assertEquals(StaleTunnelAction.BOUNCE, tick(watch, now, staleHandshake, elapsed = 40_000L))
        assertEquals(StaleTunnelAction.NONE, tick(watch, now, staleHandshake, elapsed = 40_000L + BOUNCE_WAIT_MS - 1L))
        assertEquals(StaleTunnelAction.RECOVER, tick(watch, now, staleHandshake, elapsed = 40_000L + BOUNCE_WAIT_MS))
        assertEquals(StaleTunnelAction.NONE, tick(watch, now, staleHandshake, elapsed = 40_000L + BOUNCE_WAIT_MS + 1_000L))
    }

    @Test fun refreshedHandshakeAfterBounceDoesNotOpenANewSession() {
        val watch = StaleTunnelWatch()
        val now = 5_000_000L
        val staleHandshake = now - HANDSHAKE_STALE_AFTER_MS - 5_000L
        assertEquals(StaleTunnelAction.BOUNCE, tick(watch, now, staleHandshake, elapsed = 40_000L))
        assertEquals(
            StaleTunnelAction.NONE,
            tick(watch, now, handshakeEpochMs = now, elapsed = 40_000L + BOUNCE_WAIT_MS),
        )
        assertEquals(StaleTunnelAction.BOUNCE, tick(watch, now + 1_000L, staleHandshake, elapsed = 200_000L))
    }

    @Test fun threeFailedRecoveriesStopUntilTheUserConnectsAgain() {
        val watch = StaleTunnelWatch()
        assertEquals(StaleTunnelAction.RECOVER, tick(watch, 9_000_000L, handshakeEpochMs = 1L, elapsed = 40_000L, canBounce = false))
        repeat(MAX_STALE_RECOVERIES - 1) {
            watch.onPhaseChanged(ConnectionPhase.ERROR)
            assertEquals(StaleTunnelAction.NONE, tick(watch, 9_000_000L, handshakeEpochMs = 1L, elapsed = 80_000L, canBounce = false))
            watch.onNetworkLost()
            watch.onNetworkRestored()
            assertTrue(watch.consumeNetworkRetry())
        }
        watch.onPhaseChanged(ConnectionPhase.ERROR)
        watch.onNetworkLost()
        watch.onNetworkRestored()
        assertFalse(watch.consumeNetworkRetry())
        assertEquals(StaleTunnelAction.NONE, tick(watch, 9_000_000L, handshakeEpochMs = 1L, elapsed = 120_000L, canBounce = false))
    }

    @Test fun failedRecoveryRetriesOnceNetworkReturns() {
        val watch = StaleTunnelWatch()
        assertEquals(StaleTunnelAction.RECOVER, tick(watch, 9_000_000L, handshakeEpochMs = null, elapsed = 40_000L, canBounce = false))
        watch.onPhaseChanged(ConnectionPhase.ERROR)
        assertFalse(watch.consumeNetworkRetry())
        watch.onNetworkLost()
        watch.onNetworkRestored()
        assertTrue(watch.consumeNetworkRetry())
        assertFalse(watch.consumeNetworkRetry())
    }

    @Test fun missingCallbackHoldsRecoveryUntilTheScreenBinds() {
        val watch = StaleTunnelWatch()
        assertEquals(StaleTunnelAction.RECOVER, tick(watch, 9_000_000L, handshakeEpochMs = null, elapsed = 40_000L, canBounce = false))
        watch.noteCallbackMissing()
        watch.onPhaseChanged(ConnectionPhase.ERROR)
        assertTrue(watch.claimPendingRecovery())
        assertFalse(watch.claimPendingRecovery())
    }

    @Test fun freshTokenStepReplacesAHeldConnectToken() {
        assertEquals(
            ConnectStep.REFRESH_FREE,
            stepForcingFreshToken(ConnectStep.CONNECT, forceFreshToken = true, plan = "free"),
        )
        assertEquals(
            ConnectStep.REFRESH_PAID,
            stepForcingFreshToken(ConnectStep.CONNECT, forceFreshToken = true, plan = "paid"),
        )
        assertEquals(
            ConnectStep.CONNECT,
            stepForcingFreshToken(ConnectStep.CONNECT, forceFreshToken = false, plan = "free"),
        )
        assertEquals(
            ConnectStep.QUOTA_EXCEEDED,
            stepForcingFreshToken(ConnectStep.QUOTA_EXCEEDED, forceFreshToken = true, plan = "free"),
        )
    }

    private fun tick(
        watch: StaleTunnelWatch,
        now: Long,
        handshakeEpochMs: Long?,
        elapsed: Long,
        canBounce: Boolean = true,
    ): StaleTunnelAction = watch.onActiveTick(
        nowEpochMs = now,
        elapsedSinceConnectMs = 60_000L,
        elapsedSinceNetworkRestoreMs = null,
        handshakeEpochMs = handshakeEpochMs,
        nowElapsedMs = elapsed,
        canBounce = canBounce,
    )
}
