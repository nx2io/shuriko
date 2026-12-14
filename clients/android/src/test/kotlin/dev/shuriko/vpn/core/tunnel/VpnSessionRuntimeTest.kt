package dev.shuriko.vpn.core.tunnel

import android.os.SystemClock
import dev.shuriko.vpn.connect.ConnectInput
import dev.shuriko.vpn.connect.ConnectStep
import dev.shuriko.vpn.connect.FREE_MONTHLY_QUOTA_BYTES
import dev.shuriko.vpn.connect.connectStep
import dev.shuriko.vpn.testutil.AndroidTestFixtures.createFakeApplication
import dev.shuriko.vpn.testutil.AndroidTestFixtures.sampleWgConfig
import dev.shuriko.vpn.testutil.AndroidTestFixtures.waitUntil
import dev.shuriko.vpn.testutil.RecordingAndroidWireGuardEngine
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class VpnSessionRuntimeTest {

    @AfterTest
    fun resetClock() {
        SystemClock.setTestElapsedRealtimeMs(10_000L)
    }

    private fun installRecordingEngine(runtime: VpnSessionRuntime): RecordingAndroidWireGuardEngine {
        val engine = RecordingAndroidWireGuardEngine()
        val tunnelField = VpnSessionRuntime::class.java.getDeclaredField("tunnel").apply { isAccessible = true }
        val tunnel = tunnelField.get(runtime) as WgTunnel
        val engineField = WgTunnel::class.java.getDeclaredField("engine").apply { isAccessible = true }
        engineField.set(tunnel, engine)
        return engine
    }

    @Test
    fun managesServerQuotaSnapshotDeltaReportsAndResetsCleanly() {
        val app = createFakeApplication()
        val runtime = VpnSessionRuntime(app)

        assertEquals(0L, runtime.telemetry.value.monthlyUsedBytes)
        assertEquals(FREE_MONTHLY_QUOTA_BYTES, runtime.telemetry.value.monthlyLimitBytes)
        assertFalse(runtime.telemetry.value.isQuotaExceeded)

        runtime.syncServerQuota("2026-04", usedBytes = 1_000L, limitBytes = 2_000L)
        assertEquals(1_000L, runtime.telemetry.value.monthlyUsedBytes)
        assertEquals(2_000L, runtime.telemetry.value.monthlyLimitBytes)
        assertFalse(runtime.telemetry.value.isQuotaExceeded)

        runtime.syncServerQuota("2026-04", usedBytes = 2_000L, limitBytes = 2_000L)
        assertTrue(runtime.telemetry.value.isQuotaExceeded)

        runtime.updatePlan("paid")
        assertFalse(runtime.telemetry.value.isQuotaExceeded)

        runtime.updatePlan("free")
        assertTrue(runtime.telemetry.value.isQuotaExceeded)

        runtime.onQuotaDeltaReported(
            acknowledgedDeltaBytes = 500L,
            month = "2026-04",
            usedBytes = 500L,
            limitBytes = 2_000L,
        )
        assertEquals(500L, runtime.telemetry.value.monthlyUsedBytes)
        assertFalse(runtime.telemetry.value.isQuotaExceeded)

        runtime.resetQuotaState()
        assertEquals(0L, runtime.telemetry.value.monthlyUsedBytes)
        assertFalse(runtime.telemetry.value.isQuotaExceeded)
    }

    @Test
    fun telemetryAccumulatesTrafficDeltasFlushesInFlightAndRollsBackOnReportFailure() {
        val app = createFakeApplication()
        val runtime = VpnSessionRuntime(app)
        val engine = installRecordingEngine(runtime)
        val flushedDeltas = CopyOnWriteArrayList<Long>()

        runtime.syncServerQuota("2026-04", usedBytes = 100_000L, limitBytes = 2_000_000L)
        runtime.onQuotaDeltaReady = { delta -> flushedDeltas += delta }

        SystemClock.setTestElapsedRealtimeMs(10_000L)
        engine.statsResult = WireGuardUapiParser.Stats(
            rxBytes = 0L,
            txBytes = 0L,
            latestHandshakeEpochMs = System.currentTimeMillis(),
        )
        runtime.connection.prepare {
            PreparedTunnel(sampleWgConfig(), System.currentTimeMillis() + 3_600_000L)
        }
        runtime.connection.permissionResult(true)
        waitUntil { runtime.connection.state.value.phase == ConnectionPhase.ACTIVE }
        waitUntil { engine.statsCalls.get() >= 1 }

        // Advance traffic above 512 KiB flush threshold so startTelemetryLoop() moves delta to in-flight
        SystemClock.setTestElapsedRealtimeMs(11_000L)
        engine.statsResult = WireGuardUapiParser.Stats(
            rxBytes = 600_000L,
            txBytes = 100_000L,
            latestHandshakeEpochMs = System.currentTimeMillis(),
        )
        waitUntil(timeoutMs = 5_000L) { flushedDeltas.isNotEmpty() }

        assertEquals(listOf(700_000L), flushedDeltas.toList())
        assertEquals(800_000L, runtime.telemetry.value.monthlyUsedBytes)
        assertEquals(600_000L, runtime.telemetry.value.rxTotalBytes)
        assertEquals(100_000L, runtime.telemetry.value.txTotalBytes)
        assertEquals(1L, runtime.telemetry.value.elapsedSeconds)

        // Simulate failed report: delta must roll back from in-flight to unreported and remain drainable
        runtime.onQuotaDeltaReportFailed(700_000L)
        assertEquals(800_000L, runtime.telemetry.value.monthlyUsedBytes)
        assertEquals(700_000L, runtime.consumePendingDeltaBytes())
        assertEquals(0L, runtime.consumePendingDeltaBytes())

        // Clean disconnect stops active telemetry loop
        runtime.connection.disconnect()
        waitUntil { runtime.connection.state.value.phase == ConnectionPhase.IDLE }
    }

    @Test
    fun telemetryCutoffCallbackFiresWhenMonthlyLimitExceededAndExpiryTearsDownTunnel() {
        val app = createFakeApplication()
        val runtime = VpnSessionRuntime(app)
        val engine = installRecordingEngine(runtime)
        var cutoffFired = false
        runtime.onQuotaCutoff = { cutoffFired = true }

        runtime.syncServerQuota("2026-04", usedBytes = 1_500_000L, limitBytes = 2_000_000L)
        engine.statsResult = WireGuardUapiParser.Stats(
            rxBytes = 0L,
            txBytes = 0L,
            latestHandshakeEpochMs = System.currentTimeMillis(),
        )

        runtime.connection.prepare {
            PreparedTunnel(sampleWgConfig(), System.currentTimeMillis() + 3_600_000L)
        }
        runtime.connection.permissionResult(true)
        waitUntil { runtime.connection.state.value.phase == ConnectionPhase.ACTIVE }
        waitUntil { engine.statsCalls.get() >= 1 }

        // Crossing 2,000,000 byte limit triggers cutoff and disconnects with QUOTA_EXCEEDED
        engine.statsResult = WireGuardUapiParser.Stats(
            rxBytes = 550_000L,
            txBytes = 0L,
            latestHandshakeEpochMs = System.currentTimeMillis(),
        )
        waitUntil(timeoutMs = 5_000L) { cutoffFired && runtime.connection.state.value.phase == ConnectionPhase.IDLE }

        assertTrue(cutoffFired)
        assertTrue(runtime.telemetry.value.isQuotaExceeded)
        assertEquals(ConnectionFailureReason.QUOTA_EXCEEDED, runtime.connection.state.value.failureReason)
        assertTrue(engine.events.contains("stopCompletely"))

        // Short-lived session expires automatically inside telemetry loop
        runtime.updatePlan("paid")
        runtime.resetQuotaState()
        engine.events.clear()
        val shortExpiryMs = System.currentTimeMillis() + 800L
        runtime.connection.prepare { PreparedTunnel(sampleWgConfig(), shortExpiryMs) }
        runtime.connection.permissionResult(true)
        waitUntil(timeoutMs = 5_000L) {
            runtime.connection.state.value.phase == ConnectionPhase.IDLE &&
                runtime.connection.state.value.message.contains("Session expired")
        }
        assertTrue(engine.events.contains("stopCompletely"))
    }

    @Test
    fun warnSoonLeadWindowAndServerLabelKillSwitchAndStaleBindingWork() {
        val now = 1_800_000_000_000L
        val fifteenMinMs = 15L * 60L * 1000L
        assertEquals(
            ConnectStep.WARN_SOON,
            connectStep(ConnectInput(plan = "free", tokenExpiresAtMs = now + fifteenMinMs, nowMs = now)),
        )
        assertEquals(
            ConnectStep.CONNECT,
            connectStep(ConnectInput(plan = "free", tokenExpiresAtMs = now + fifteenMinMs + 1L, nowMs = now)),
        )

        val app = createFakeApplication()
        val runtime = VpnSessionRuntime(app)

        runtime.setConnectedServerLabel("Tokyo, Japan")
        assertEquals("Tokyo, Japan", runtime.connectedServerLabel.value)
        runtime.setConnectedServerLabel("   ")
        assertEquals("Tokyo, Japan", runtime.connectedServerLabel.value)

        runtime.killSwitch = false
        runtime.lanBypass = false
        assertFalse(runtime.killSwitch)
        assertFalse(runtime.lanBypass)
        assertFalse(runtime.enterKillSwitchLockdown())
        assertFalse(runtime.isBlackholeLockdownActive())
        assertFalse(runtime.isSystemLockdownEnabled())

        var invoked = false
        runtime.bindTunnelStaleCallback { invoked = true }
        assertFalse(invoked)
        assertTrue(runtime.onTunnelStale != null)
    }
}
