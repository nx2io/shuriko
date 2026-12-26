package dev.shuriko.vpn.core.tunnel

import dev.shuriko.vpn.testutil.AndroidTestFixtures.waitUntil
import dev.shuriko.vpn.testutil.RecordingTunnelDriver
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import java.util.concurrent.CountDownLatch
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.test.fail

class VpnConnectionControllerTest {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Unconfined)
    private val driver = RecordingTunnelDriver()
    private var time = 1000L
    private val connection = VpnConnectionController(driver, scope, Dispatchers.Unconfined) { time }

    @AfterTest
    fun close() = scope.cancel()

    @Test
    fun approvalResumesThePendingConnectionExactlyOnce() {
        connection.prepare { PreparedTunnel("private-config", 2000) }
        assertEquals(ConnectionPhase.PERMISSION, connection.state.value.phase)
        assertEquals(0, driver.starts)
        assertTrue(connection.claimPermissionRequest())
        assertFalse(connection.claimPermissionRequest())
        connection.permissionResult(true)
        assertEquals("private-config", driver.config)
        assertEquals(ConnectionPhase.ACTIVE, connection.state.value.phase)
        connection.permissionResult(true)
        assertEquals(1, driver.starts)
    }

    @Test
    fun deniedPermissionNeverStartsATunnelAndAllowsRetry() {
        connection.prepare { PreparedTunnel("config", 2000) }
        connection.claimPermissionRequest()
        connection.permissionResult(false)
        assertEquals(0, driver.starts)
        assertEquals(ConnectionPhase.IDLE, connection.state.value.phase)
        connection.prepare { PreparedTunnel("retry", 2000) }
        assertTrue(connection.claimPermissionRequest())
        connection.permissionResult(true)
        assertEquals("retry", driver.config)
    }

    @Test
    fun approvalAfterDisconnectDoesNotStartTheOldRequest() {
        connection.prepare { PreparedTunnel("config", 2000) }
        connection.claimPermissionRequest()
        connection.disconnect()
        connection.permissionResult(true)
        assertEquals(0, driver.starts)
        assertEquals(ConnectionPhase.IDLE, connection.state.value.phase)
    }

    @Test
    fun tokenExpiringDuringPermissionDialogCannotStart() {
        connection.prepare { PreparedTunnel("config", 2000) }
        connection.claimPermissionRequest()
        time = 2000
        connection.permissionResult(true)
        assertEquals(0, driver.starts)
        assertEquals(ConnectionPhase.ERROR, connection.state.value.phase)
    }

    @Test
    fun preparationDoesNotRunBeforePermission() {
        var built = false
        connection.prepare { built = true; PreparedTunnel("config", 2000) }
        assertEquals(ConnectionPhase.PERMISSION, connection.state.value.phase)
        assertFalse(built)
        assertTrue(connection.claimPermissionRequest())
        connection.permissionResult(true)
        assertTrue(built)
        assertEquals(ConnectionPhase.ACTIVE, connection.state.value.phase)
    }

    @Test
    fun preparationFailureAfterPermissionDoesNotExposeSecrets() {
        connection.prepare { throw IllegalStateException("private-key-and-token") }
        assertTrue(connection.claimPermissionRequest())
        connection.permissionResult(true)
        assertEquals(ConnectionPhase.ERROR, connection.state.value.phase)
        assertFalse(connection.state.value.message.contains("private-key-and-token"))
    }

    @Test
    fun aFailedWireGuardStartIsNeverReportedAsActive() {
        driver.canStart = false
        connection.prepare { PreparedTunnel("config", 2000) }
        connection.permissionResult(true)
        assertEquals(ConnectionPhase.ERROR, connection.state.value.phase)
        assertFalse(connection.state.value.message.contains("active"))
    }

    @Test
    fun doubleConnectDoesNotReplaceThePendingRequest() {
        connection.prepare { PreparedTunnel("first", 2000) }
        connection.prepare { fail("A second preparation should not run"); PreparedTunnel("second", 2000) }
        connection.permissionResult(true)
        assertEquals("first", driver.config)
        connection.prepare { fail("An active connection should not start again"); PreparedTunnel("third", 2000) }
        assertEquals(1, driver.starts)
    }

    @Test
    fun disconnectIsReportedOnlyAfterTheDriverStops() {
        connection.prepare { PreparedTunnel("config", 2000) }
        connection.permissionResult(true)
        driver.onStop = { assertEquals(ConnectionPhase.STOPPING, connection.state.value.phase) }
        connection.disconnect()
        assertEquals(1, driver.stops)
        assertEquals(ConnectionPhase.IDLE, connection.state.value.phase)
        assertEquals(2000L, connection.state.value.expiresAtMs)
    }

    @Test
    fun disconnectClosesTheNodeSessionOnceAfterTheTunnelStops() {
        var closes = 0
        connection.prepare {
            PreparedTunnel("config", 2000, closeSession = {
                closes++
                assertEquals(1, driver.stops)
                assertEquals(ConnectionPhase.STOPPING, connection.state.value.phase)
            })
        }
        connection.permissionResult(true)
        assertEquals(0, closes)
        connection.disconnect()
        assertEquals(1, closes)
        assertEquals(ConnectionPhase.IDLE, connection.state.value.phase)
        connection.disconnect()
        assertEquals(1, closes)
    }

    @Test
    fun aFailingSessionCloseStillReportsTheDisconnect() {
        connection.prepare { PreparedTunnel("config", 2000, closeSession = { error("node unreachable") }) }
        connection.permissionResult(true)
        connection.disconnect()
        assertEquals(ConnectionPhase.IDLE, connection.state.value.phase)
    }

    @Test
    fun aSlowSessionCloseDoesNotHoldTheDisconnect() {
        val release = CountDownLatch(1)
        val slow = VpnConnectionController(driver, scope, Dispatchers.IO) { time }
        slow.prepare { PreparedTunnel("config", 2000, closeSession = { release.await() }) }
        slow.permissionResult(true)
        waitUntil { slow.state.value.phase == ConnectionPhase.ACTIVE }
        slow.disconnect()
        waitUntil { slow.state.value.phase == ConnectionPhase.IDLE }
        assertEquals(1L, release.count)
        release.countDown()
    }

    @Test
    fun externalTunnelStopUpdatesTheDisplayedState() {
        connection.prepare { PreparedTunnel("config", 2000) }
        connection.permissionResult(true)
        connection.tunnelStopped()
        assertEquals(ConnectionPhase.IDLE, connection.state.value.phase)
        assertEquals(2000L, connection.state.value.expiresAtMs)
    }

    @Test
    fun reconfigureActiveUpdatesLiveTunnelWithoutDisconnecting() {
        connection.prepare { PreparedTunnel("initial-dns-config", 2000) }
        connection.permissionResult(true)
        assertEquals(ConnectionPhase.ACTIVE, connection.state.value.phase)
        assertEquals("initial-dns-config", driver.config)
        assertEquals(0, driver.reconfigures)

        connection.reconfigureActive("cloudflare-family-dns-config")
        assertEquals(ConnectionPhase.ACTIVE, connection.state.value.phase)
        assertEquals(1, driver.reconfigures)
        assertEquals("cloudflare-family-dns-config", driver.config)
    }

    @Test
    fun switchServerReplacesActiveTunnelWithoutSecondPermissionPrompt() {
        connection.prepare { PreparedTunnel("server-a-config", 2000) }
        connection.permissionResult(true)
        assertEquals(ConnectionPhase.ACTIVE, connection.state.value.phase)
        assertEquals("server-a-config", driver.config)
        assertEquals(1, driver.starts)
        assertEquals(0, driver.reconfigures)

        connection.switchServer { PreparedTunnel("server-b-config", 3000) }
        assertEquals(ConnectionPhase.ACTIVE, connection.state.value.phase)
        assertEquals("server-b-config", driver.config)
        assertEquals(3000L, connection.state.value.expiresAtMs)
        assertEquals(1, driver.reconfigures)
        assertFalse(connection.claimPermissionRequest())
    }

    @Test
    fun switchServerWhenIdleRequestsPermissionLikePrepare() {
        connection.switchServer { PreparedTunnel("server-b-config", 3000) }
        assertEquals(ConnectionPhase.PERMISSION, connection.state.value.phase)
        assertTrue(connection.claimPermissionRequest())
        connection.permissionResult(true)
        assertEquals(ConnectionPhase.ACTIVE, connection.state.value.phase)
        assertEquals("server-b-config", driver.config)
    }

    @Test
    fun activeSessionAutoDisconnectsWhenSessionWindowExpires() {
        val sixHoursMs = 6 * 60 * 60 * 1000L
        val expiresAt = time + sixHoursMs
        connection.prepare { PreparedTunnel("session-config", expiresAt) }
        connection.permissionResult(true)
        assertEquals(ConnectionPhase.ACTIVE, connection.state.value.phase)
        assertEquals(expiresAt, connection.state.value.expiresAtMs)

        time = expiresAt - 1
        assertFalse(connection.expireIfNeeded(time))
        assertEquals(ConnectionPhase.ACTIVE, connection.state.value.phase)
        assertEquals(0, driver.expiredStops)

        time = expiresAt
        assertTrue(connection.expireIfNeeded(time))
        assertEquals(1, driver.expiredStops)
        assertEquals(ConnectionPhase.IDLE, connection.state.value.phase)
        assertTrue(connection.state.value.message.contains("Session expired"))
    }

    @Test
    fun quotaExceededTearsDownActiveTunnelAndSetsQuotaReason() {
        connection.prepare { PreparedTunnel("free-tier-config", time + 60_000L) }
        connection.permissionResult(true)
        assertEquals(ConnectionPhase.ACTIVE, connection.state.value.phase)
        assertEquals(0, driver.expiredStops)

        connection.quotaExceeded()
        assertEquals(1, driver.expiredStops)
        assertEquals(ConnectionPhase.IDLE, connection.state.value.phase)
        assertEquals(ConnectionFailureReason.QUOTA_EXCEEDED, connection.state.value.failureReason)
        assertTrue(connection.state.value.message.contains("limit reached", ignoreCase = true))
    }

    @Test
    fun transientFirstStartFailureAutomaticallyRetriesAndConnects() {
        var attempts = 0
        val flakyDriver = object : TunnelDriver {
            override fun start(config: String): Boolean {
                attempts++
                return attempts >= 2
            }
            override fun stop() {}
        }
        val retryController = VpnConnectionController(flakyDriver, scope, Dispatchers.Unconfined) { time }
        retryController.prepare {
            retryController.updateProgress("Connecting to VPN server…", expiresAtMs = 3_601_000L)
            PreparedTunnel("free-tier-config", 3_601_000L)
        }
        assertTrue(retryController.claimPermissionRequest())
        retryController.permissionResult(true)
        assertEquals(2, attempts)
        assertEquals(ConnectionPhase.ACTIVE, retryController.state.value.phase)
        assertEquals(3_601_000L, retryController.state.value.expiresAtMs)
    }

    @Test
    fun failureAfterSessionTokenGrantedRetainsTokenWindowAndFailureDetails() {
        val grantedExpiry = 3_601_000L
        connection.prepare {
            connection.updateProgress("Connecting to VPN server…", expiresAtMs = grantedExpiry)
            throw ConnectionFailure(
                message = "VPN relay unreachable. Switch to another server and try again.",
                reason = ConnectionFailureReason.VPN_SERVER_UNREACHABLE,
                shortHint = "relay unreachable · try another location",
                troubleshootingGuide = "Select another exit node or verify your internet connection.",
            )
        }
        assertTrue(connection.claimPermissionRequest())
        connection.permissionResult(true)
        assertEquals(ConnectionPhase.ERROR, connection.state.value.phase)
        assertEquals(grantedExpiry, connection.state.value.expiresAtMs)
        assertEquals(ConnectionFailureReason.VPN_SERVER_UNREACHABLE, connection.state.value.failureReason)
        assertEquals("relay unreachable · try another location", connection.state.value.failureHint)
        assertEquals(
            "Select another exit node or verify your internet connection.",
            connection.state.value.troubleshootingGuide,
        )
    }

    @Test
    fun staleRecoveryReplacesTheActiveTunnelWithoutAskingForPermissionAgain() {
        connection.prepare { PreparedTunnel("old-config", 9_000) }
        connection.claimPermissionRequest()
        connection.permissionResult(true)
        assertEquals(ConnectionPhase.ACTIVE, connection.state.value.phase)

        connection.recoverFromStale { PreparedTunnel("fresh-config", 9_000) }

        assertEquals(ConnectionPhase.ACTIVE, connection.state.value.phase)
        assertEquals("fresh-config", driver.config)
        assertEquals(1, driver.reconfigures)
        assertEquals(1, driver.starts)
    }

    @Test
    fun staleRecoveryFailureStopsClaimingTheTunnelIsConnected() {
        connection.prepare { PreparedTunnel("old-config", 9_000) }
        connection.claimPermissionRequest()
        connection.permissionResult(true)

        connection.recoverFromStale { error("peer removed") }

        assertEquals(ConnectionPhase.ERROR, connection.state.value.phase)
        assertEquals(ConnectionFailureReason.TUNNEL_STALE, connection.state.value.failureReason)
        assertEquals(MSG_TUNNEL_STALE, connection.state.value.message)
    }

    @Test
    fun asleepDropStaysInErrorWhenTheTunnelInterfaceGoesDown() {
        connection.prepare { PreparedTunnel("old-config", 9_000) }
        connection.claimPermissionRequest()
        connection.permissionResult(true)

        connection.markAsleepDrop()
        connection.tunnelStopped()

        assertEquals(ConnectionPhase.ERROR, connection.state.value.phase)
        assertEquals(ConnectionFailureReason.TUNNEL_STALE, connection.state.value.failureReason)
        assertEquals(1, driver.unexpectedDrops)
    }

    @Test
    fun hapticFeedbackTriggersOnConnectingConnectedAndDisconnectedTransitions() {
        val triggered = mutableListOf<VpnHapticEvent>()
        val tracker = VpnHapticStateTracker(
            initialPhase = ConnectionPhase.IDLE,
            onHapticEvent = { triggered += it },
        )

        assertNull(tracker.onPhaseChanged(ConnectionPhase.IDLE))
        assertTrue(triggered.isEmpty())

        assertEquals(VpnHapticEvent.CONNECTING, tracker.onPhaseChanged(ConnectionPhase.PERMISSION))
        assertNull(tracker.onPhaseChanged(ConnectionPhase.PREPARING))
        assertNull(tracker.onPhaseChanged(ConnectionPhase.STARTING))
        assertEquals(listOf(VpnHapticEvent.CONNECTING), triggered)

        assertEquals(VpnHapticEvent.CONNECTED, tracker.onPhaseChanged(ConnectionPhase.ACTIVE))
        assertNull(tracker.onPhaseChanged(ConnectionPhase.ACTIVE))
        assertEquals(listOf(VpnHapticEvent.CONNECTING, VpnHapticEvent.CONNECTED), triggered)

        assertNull(tracker.onPhaseChanged(ConnectionPhase.STOPPING))
        assertEquals(VpnHapticEvent.DISCONNECTED, tracker.onPhaseChanged(ConnectionPhase.IDLE))
        assertNull(tracker.onPhaseChanged(ConnectionPhase.IDLE))
        assertEquals(
            listOf(
                VpnHapticEvent.CONNECTING,
                VpnHapticEvent.CONNECTED,
                VpnHapticEvent.DISCONNECTED,
            ),
            triggered,
        )
    }

    @Test
    fun hapticFeedbackTriggersDisconnectedOnConnectionFailureOrPermissionDenial() {
        val triggered = mutableListOf<VpnHapticEvent>()
        val tracker = VpnHapticStateTracker(
            initialPhase = ConnectionPhase.IDLE,
            onHapticEvent = { triggered += it },
        )

        assertEquals(VpnHapticEvent.CONNECTING, tracker.onPhaseChanged(ConnectionPhase.PERMISSION))
        assertEquals(VpnHapticEvent.DISCONNECTED, tracker.onPhaseChanged(ConnectionPhase.ERROR))
        assertEquals(
            listOf(VpnHapticEvent.CONNECTING, VpnHapticEvent.DISCONNECTED),
            triggered,
        )
    }
}
