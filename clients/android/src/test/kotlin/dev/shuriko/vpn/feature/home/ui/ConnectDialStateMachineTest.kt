package dev.shuriko.vpn.feature.home.ui

import dev.shuriko.vpn.core.tunnel.ConnectionPhase
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class ConnectDialStateMachineTest {

    @Test
    fun logoAnimationStateMachineTransitionsThroughAllFourStatesAndEdgeCases() {
        var state = initialLogoAnimationState(ConnectionPhase.IDLE)
        assertEquals(VpnLogoAnimationState.DISCONNECTED, state)

        state = nextLogoAnimationState(state, ConnectionPhase.PERMISSION)
        assertEquals(VpnLogoAnimationState.CONNECTING, state)
        state = nextLogoAnimationState(state, ConnectionPhase.PREPARING)
        assertEquals(VpnLogoAnimationState.CONNECTING, state)
        state = nextLogoAnimationState(state, ConnectionPhase.STARTING)
        assertEquals(VpnLogoAnimationState.CONNECTING, state)

        state = nextLogoAnimationState(state, ConnectionPhase.ACTIVE)
        assertEquals(VpnLogoAnimationState.CONNECTED, state)

        state = nextLogoAnimationState(state, ConnectionPhase.STOPPING)
        assertEquals(VpnLogoAnimationState.DISCONNECTING, state)
        state = nextLogoAnimationState(state, ConnectionPhase.IDLE)
        assertEquals(VpnLogoAnimationState.DISCONNECTING, state)

        state = VpnLogoAnimationState.DISCONNECTED
        assertEquals(VpnLogoAnimationState.DISCONNECTED, nextLogoAnimationState(state, ConnectionPhase.IDLE))

        state = nextLogoAnimationState(state, ConnectionPhase.PREPARING)
        assertEquals(VpnLogoAnimationState.CONNECTING, state)
        state = nextLogoAnimationState(state, ConnectionPhase.STOPPING)
        assertEquals(VpnLogoAnimationState.DISCONNECTING, state)
        state = VpnLogoAnimationState.DISCONNECTED

        state = nextLogoAnimationState(state, ConnectionPhase.STARTING)
        assertEquals(VpnLogoAnimationState.CONNECTING, state)
        state = nextLogoAnimationState(state, ConnectionPhase.ERROR)
        assertEquals(VpnLogoAnimationState.DISCONNECTING, state)
    }

    @Test
    fun disconnectCounterClockwiseSweepRotatesAtLeast260DegreesAndLandsAtZero() {
        val sweep300 = computeDisconnectCounterClockwiseSweepDeg(300f)
        assertEquals(300f, sweep300, 0.001f)
        assertTrue(sweep300 >= LOGO_MIN_DISCONNECT_CCW_DEG)
        assertEquals(0f, normalizeAngleDeg(300f - sweep300), 0.001f)

        val sweep260 = computeDisconnectCounterClockwiseSweepDeg(260f)
        assertEquals(260f, sweep260, 0.001f)
        assertEquals(0f, normalizeAngleDeg(260f - sweep260), 0.001f)

        val sweep100 = computeDisconnectCounterClockwiseSweepDeg(100f)
        assertEquals(460f, sweep100, 0.001f)
        assertTrue(sweep100 >= LOGO_MIN_DISCONNECT_CCW_DEG)
        assertEquals(0f, normalizeAngleDeg(100f - sweep100), 0.001f)

        val sweep0 = computeDisconnectCounterClockwiseSweepDeg(0f)
        assertEquals(360f, sweep0, 0.001f)
        assertTrue(sweep0 >= LOGO_MIN_DISCONNECT_CCW_DEG)
        assertEquals(0f, normalizeAngleDeg(0f - sweep0), 0.001f)
    }

    @Test
    fun connectedSpeedSmoothlyEasesFromFastToSlowOverTransitionWindow() {
        assertEquals(360f, LOGO_FAST_DEG_PER_SEC, 0.001f)
        assertEquals(30f, LOGO_SLOW_DEG_PER_SEC, 0.001f)

        val atStart = interpolateConnectedSpeedDegPerSec(LOGO_FAST_DEG_PER_SEC, elapsedMs = 0L)
        val atMid = interpolateConnectedSpeedDegPerSec(
            LOGO_FAST_DEG_PER_SEC,
            elapsedMs = (LOGO_SPEED_TRANSITION_MS / 2).toLong(),
        )
        val atEnd = interpolateConnectedSpeedDegPerSec(
            LOGO_FAST_DEG_PER_SEC,
            elapsedMs = LOGO_SPEED_TRANSITION_MS.toLong(),
        )
        val afterEnd = interpolateConnectedSpeedDegPerSec(
            LOGO_FAST_DEG_PER_SEC,
            elapsedMs = (LOGO_SPEED_TRANSITION_MS + 5000).toLong(),
        )

        assertEquals(LOGO_FAST_DEG_PER_SEC, atStart, 0.001f)
        assertTrue(atMid < LOGO_FAST_DEG_PER_SEC && atMid > LOGO_SLOW_DEG_PER_SEC)
        assertEquals(LOGO_SLOW_DEG_PER_SEC, atEnd, 0.001f)
        assertEquals(LOGO_SLOW_DEG_PER_SEC, afterEnd, 0.001f)
    }

    @Test
    fun normalizeAngleAndInitialStateCoverNegativeAnglesAndActivePhase() {
        assertEquals(270f, normalizeAngleDeg(-90f), 0.001f)
        assertEquals(0f, normalizeAngleDeg(720f), 0.001f)
        assertEquals(VpnLogoAnimationState.CONNECTED, initialLogoAnimationState(ConnectionPhase.ACTIVE))
        assertEquals(VpnLogoAnimationState.CONNECTING, initialLogoAnimationState(ConnectionPhase.PREPARING))
        assertEquals(VpnLogoAnimationState.DISCONNECTED, initialLogoAnimationState(ConnectionPhase.ERROR))
        assertEquals(
            LOGO_SLOW_DEG_PER_SEC,
            interpolateConnectedSpeedDegPerSec(LOGO_FAST_DEG_PER_SEC, elapsedMs = 0L, transitionDurationMs = 0),
            0.001f,
        )
    }
}
