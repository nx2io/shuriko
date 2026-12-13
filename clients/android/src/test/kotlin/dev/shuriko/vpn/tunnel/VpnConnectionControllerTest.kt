package dev.shuriko.vpn.core.tunnel

import dev.shuriko.vpn.feature.home.ui.LOGO_FAST_DEG_PER_SEC
import dev.shuriko.vpn.feature.home.ui.LOGO_MIN_DISCONNECT_CCW_DEG
import dev.shuriko.vpn.feature.home.ui.LOGO_SLOW_DEG_PER_SEC
import dev.shuriko.vpn.feature.home.ui.LOGO_SPEED_TRANSITION_MS
import dev.shuriko.vpn.feature.home.ui.VpnLogoAnimationState
import dev.shuriko.vpn.feature.home.ui.computeDisconnectCounterClockwiseSweepDeg
import dev.shuriko.vpn.feature.home.ui.initialLogoAnimationState
import dev.shuriko.vpn.feature.home.ui.interpolateConnectedSpeedDegPerSec
import dev.shuriko.vpn.feature.home.ui.nextLogoAnimationState
import dev.shuriko.vpn.feature.home.ui.normalizeAngleDeg
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.test.fail

class VpnConnectionControllerTest {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Unconfined)
    private val driver = FakeDriver()
    private var time = 1000L
    private val connection = VpnConnectionController(driver, scope, Dispatchers.Unconfined) { time }

    @AfterTest fun close() = scope.cancel()

    @Test fun approvalResumesThePendingConnectionExactlyOnce() {
        connection.prepare { PreparedTunnel("private-config", 2000) }
        assertEquals(ConnectionPhase.PERMISSION, connection.state.value.phase)
        assertEquals(0, driver.starts)
        assertTrue(connection.claimPermissionRequest())
        // A recreated Activity must not launch a second dialog.
        assertFalse(connection.claimPermissionRequest())
        connection.permissionResult(true)
        assertEquals("private-config", driver.config)
        assertEquals(ConnectionPhase.ACTIVE, connection.state.value.phase)
        connection.permissionResult(true)
        assertEquals(1, driver.starts)
    }

    @Test fun deniedPermissionNeverStartsATunnelAndAllowsRetry() {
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

    @Test fun approvalAfterDisconnectDoesNotStartTheOldRequest() {
        connection.prepare { PreparedTunnel("config", 2000) }
        connection.claimPermissionRequest()
        connection.disconnect()
        connection.permissionResult(true)
        assertEquals(0, driver.starts)
        assertEquals(ConnectionPhase.IDLE, connection.state.value.phase)
    }

    @Test fun tokenExpiringDuringPermissionDialogCannotStart() {
        connection.prepare { PreparedTunnel("config", 2000) }
        connection.claimPermissionRequest()
        time = 2000
        connection.permissionResult(true)
        assertEquals(0, driver.starts)
        assertEquals(ConnectionPhase.ERROR, connection.state.value.phase)
    }

    @Test fun preparationDoesNotRunBeforePermission() {
        var built = false
        connection.prepare { built = true; PreparedTunnel("config", 2000) }
        assertEquals(ConnectionPhase.PERMISSION, connection.state.value.phase)
        assertFalse(built)
        assertTrue(connection.claimPermissionRequest())
        connection.permissionResult(true)
        assertTrue(built)
        assertEquals(ConnectionPhase.ACTIVE, connection.state.value.phase)
    }

    @Test fun preparationFailureAfterPermissionDoesNotExposeSecrets() {
        connection.prepare { throw IllegalStateException("private-key-and-token") }
        assertTrue(connection.claimPermissionRequest())
        connection.permissionResult(true)
        assertEquals(ConnectionPhase.ERROR, connection.state.value.phase)
        assertFalse(connection.state.value.message.contains("private-key-and-token"))
    }

    @Test fun aFailedWireGuardStartIsNeverReportedAsActive() {
        driver.canStart = false
        connection.prepare { PreparedTunnel("config", 2000) }
        connection.permissionResult(true)
        assertEquals(ConnectionPhase.ERROR, connection.state.value.phase)
        assertFalse(connection.state.value.message.contains("active"))
    }

    @Test fun doubleConnectDoesNotReplaceThePendingRequest() {
        connection.prepare { PreparedTunnel("first", 2000) }
        connection.prepare { fail("A second preparation should not run"); PreparedTunnel("second", 2000) }
        connection.permissionResult(true)
        assertEquals("first", driver.config)
        connection.prepare { fail("An active connection should not start again"); PreparedTunnel("third", 2000) }
        assertEquals(1, driver.starts)
    }

    @Test fun disconnectIsReportedOnlyAfterTheDriverStops() {
        connection.prepare { PreparedTunnel("config", 2000) }
        connection.permissionResult(true)
        driver.onStop = { assertEquals(ConnectionPhase.STOPPING, connection.state.value.phase) }
        connection.disconnect()
        assertEquals(1, driver.stops)
        assertEquals(ConnectionPhase.IDLE, connection.state.value.phase)
        assertEquals(2000L, connection.state.value.expiresAtMs)
    }

    @Test fun externalTunnelStopUpdatesTheDisplayedState() {
        connection.prepare { PreparedTunnel("config", 2000) }
        connection.permissionResult(true)
        connection.tunnelStopped()
        assertEquals(ConnectionPhase.IDLE, connection.state.value.phase)
        assertEquals(2000L, connection.state.value.expiresAtMs)
    }

    @Test fun wireGuardConfigSupportsSplitTunnelingAndDnsOverrides() {
        val includedConfig = wireGuardConfig(
            privateKey = "priv-key",
            address = "10.66.0.2/32",
            dns = dev.shuriko.vpn.feature.settings.model.DnsServerOption.CLOUDFLARE_SHIELD.dnsValue,
            peerPublicKey = "peer-pub",
            endpoint = "1.2.3.4:51820",
            allowedIps = LAN_BYPASS_ALLOWED_IPS,
            includedApplications = setOf("org.mozilla.firefox", "com.brave.browser"),
        )
        assertTrue(includedConfig.contains("DNS = 1.1.1.2, 1.0.0.2, 2606:4700:4700::1112, 2606:4700:4700::1002"))
        assertTrue(includedConfig.contains("IncludedApplications = org.mozilla.firefox, com.brave.browser"))
        assertFalse(includedConfig.contains("ExcludedApplications"))
        assertFalse(includedConfig.contains("192.168.0.0/16"))

        val familyConfig = wireGuardConfig(
            privateKey = "priv-key",
            address = "10.66.0.2/32",
            dns = dev.shuriko.vpn.feature.settings.model.DnsServerOption.CLOUDFLARE_FAMILY.dnsValue,
            peerPublicKey = "peer-pub",
            endpoint = "1.2.3.4:51820",
            excludedApplications = setOf("com.spotify.music"),
        )
        assertTrue(familyConfig.contains("DNS = 1.1.1.3, 1.0.0.3, 2606:4700:4700::1113, 2606:4700:4700::1003"))
        assertTrue(familyConfig.contains("ExcludedApplications = com.spotify.music"))
        assertFalse(familyConfig.contains("IncludedApplications"))
        assertEquals(
            dev.shuriko.vpn.feature.settings.model.VpnProtocolOption.AUTOMATIC,
            dev.shuriko.vpn.feature.settings.model.VpnProtocolOption.fromKey("stealth"),
        )
        assertEquals(
            dev.shuriko.vpn.feature.settings.model.DnsServerOption.NODE_UNBOUND,
            dev.shuriko.vpn.feature.settings.model.DnsServerOption.fromKey(null),
        )
        assertEquals("", dev.shuriko.vpn.feature.settings.model.DnsServerOption.NODE_UNBOUND.dnsValue)
    }

    @Test fun reconfigureActiveUpdatesLiveTunnelWithoutDisconnecting() {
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

    @Test fun switchServerReplacesActiveTunnelWithoutSecondPermissionPrompt() {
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

    @Test fun switchServerWhenIdleRequestsPermissionLikePrepare() {
        connection.switchServer { PreparedTunnel("server-b-config", 3000) }
        assertEquals(ConnectionPhase.PERMISSION, connection.state.value.phase)
        assertTrue(connection.claimPermissionRequest())
        connection.permissionResult(true)
        assertEquals(ConnectionPhase.ACTIVE, connection.state.value.phase)
        assertEquals("server-b-config", driver.config)
    }

    @Test fun wireGuardSessionClientRefusesInsecureHttpAgentUrlWhenHttpsRequired() {
        assertEquals(
            "https://node.example.com:3001",
            dev.shuriko.vpn.core.network.WireGuardSessionClient.validateAgentUrl(
                "https://node.example.com:3001/",
                requireHttps = true,
            ),
        )
        assertEquals(
            "http://10.0.2.2:3001",
            dev.shuriko.vpn.core.network.WireGuardSessionClient.validateAgentUrl(
                "http://10.0.2.2:3001/",
                requireHttps = false,
            ),
        )
        try {
            dev.shuriko.vpn.core.network.WireGuardSessionClient.validateAgentUrl(
                "http://node.example.com:3001",
                requireHttps = true,
            )
            fail("Expected ConnectionFailure for non-HTTPS agentUrl")
        } catch (err: ConnectionFailure) {
            assertEquals(ConnectionFailureReason.VPN_SERVER_UNREACHABLE, err.reason)
            assertTrue(err.message?.contains("insecure", ignoreCase = true) == true)
        }
    }

    @Test fun hapticFeedbackTriggersOnConnectingConnectedAndDisconnectedTransitions() {
        val triggered = mutableListOf<VpnHapticEvent>()
        val tracker = VpnHapticStateTracker(
            initialPhase = ConnectionPhase.IDLE,
            onHapticEvent = { triggered += it },
        )

        // Initial IDLE state must not emit a spurious vibration
        assertNull(tracker.onPhaseChanged(ConnectionPhase.IDLE))
        assertTrue(triggered.isEmpty())

        // Transitioning into connecting (PERMISSION -> PREPARING -> STARTING) fires CONNECTING once
        assertEquals(VpnHapticEvent.CONNECTING, tracker.onPhaseChanged(ConnectionPhase.PERMISSION))
        assertNull(tracker.onPhaseChanged(ConnectionPhase.PREPARING))
        assertNull(tracker.onPhaseChanged(ConnectionPhase.STARTING))
        assertEquals(listOf(VpnHapticEvent.CONNECTING), triggered)

        // Transitioning into ACTIVE fires CONNECTED
        assertEquals(VpnHapticEvent.CONNECTED, tracker.onPhaseChanged(ConnectionPhase.ACTIVE))
        assertNull(tracker.onPhaseChanged(ConnectionPhase.ACTIVE))
        assertEquals(listOf(VpnHapticEvent.CONNECTING, VpnHapticEvent.CONNECTED), triggered)

        // Teardown through STOPPING -> IDLE fires DISCONNECTED once when IDLE is reached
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

    @Test fun hapticFeedbackTriggersDisconnectedOnConnectionFailureOrPermissionDenial() {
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

    @Test fun activeSessionAutoDisconnectsWhenSessionWindowExpires() {
        val sixHoursMs = 6 * 60 * 60 * 1000L
        val expiresAt = time + sixHoursMs
        connection.prepare { PreparedTunnel("session-config", expiresAt) }
        connection.permissionResult(true)
        assertEquals(ConnectionPhase.ACTIVE, connection.state.value.phase)
        assertEquals(expiresAt, connection.state.value.expiresAtMs)

        // 1 millisecond before 6-hour window ends: remains active
        time = expiresAt - 1
        assertFalse(connection.expireIfNeeded(time))
        assertEquals(ConnectionPhase.ACTIVE, connection.state.value.phase)
        assertEquals(0, driver.expiredStops)

        // Exactly at 6-hour expiration: tears down active tunnel via expireActive() and returns to IDLE
        time = expiresAt
        assertTrue(connection.expireIfNeeded(time))
        assertEquals(1, driver.expiredStops)
        assertEquals(ConnectionPhase.IDLE, connection.state.value.phase)
        assertTrue(connection.state.value.message.contains("Session expired"))
    }

    @Test fun logoAnimationStateMachineTransitionsThroughAllFourStatesAndEdgeCases() {
        // 1. Default state is DISCONNECTED
        var state = initialLogoAnimationState(ConnectionPhase.IDLE)
        assertEquals(VpnLogoAnimationState.DISCONNECTED, state)

        // 2. Tap Connect -> enters CONNECTING across PERMISSION, PREPARING, STARTING
        state = nextLogoAnimationState(state, ConnectionPhase.PERMISSION)
        assertEquals(VpnLogoAnimationState.CONNECTING, state)
        state = nextLogoAnimationState(state, ConnectionPhase.PREPARING)
        assertEquals(VpnLogoAnimationState.CONNECTING, state)
        state = nextLogoAnimationState(state, ConnectionPhase.STARTING)
        assertEquals(VpnLogoAnimationState.CONNECTING, state)

        // 3. Connection confirmed -> enters CONNECTED
        state = nextLogoAnimationState(state, ConnectionPhase.ACTIVE)
        assertEquals(VpnLogoAnimationState.CONNECTED, state)

        // 4. Tap Disconnect -> enters DISCONNECTING (and stays DISCONNECTING until 0° unwind finishes)
        state = nextLogoAnimationState(state, ConnectionPhase.STOPPING)
        assertEquals(VpnLogoAnimationState.DISCONNECTING, state)
        state = nextLogoAnimationState(state, ConnectionPhase.IDLE)
        assertEquals(VpnLogoAnimationState.DISCONNECTING, state)

        // When counter-clockwise unwind reaches 0°, state becomes DISCONNECTED
        state = VpnLogoAnimationState.DISCONNECTED
        assertEquals(VpnLogoAnimationState.DISCONNECTED, nextLogoAnimationState(state, ConnectionPhase.IDLE))

        // 5. Edge case: User taps disconnect while CONNECTING -> goes straight to DISCONNECTING
        state = nextLogoAnimationState(state, ConnectionPhase.PREPARING)
        assertEquals(VpnLogoAnimationState.CONNECTING, state)
        state = nextLogoAnimationState(state, ConnectionPhase.STOPPING)
        assertEquals(VpnLogoAnimationState.DISCONNECTING, state)
        state = VpnLogoAnimationState.DISCONNECTED

        // 6. Edge case: Connection fails or times out while CONNECTING -> goes to DISCONNECTING
        state = nextLogoAnimationState(state, ConnectionPhase.STARTING)
        assertEquals(VpnLogoAnimationState.CONNECTING, state)
        state = nextLogoAnimationState(state, ConnectionPhase.ERROR)
        assertEquals(VpnLogoAnimationState.DISCONNECTING, state)
    }

    @Test fun disconnectCounterClockwiseSweepRotatesAtLeast260DegreesAndLandsAtZero() {
        // Angle >= 260°: rotates directly counter-clockwise back to 0° (sweep == angle)
        val sweep300 = computeDisconnectCounterClockwiseSweepDeg(300f)
        assertEquals(300f, sweep300, 0.001f)
        assertTrue(sweep300 >= LOGO_MIN_DISCONNECT_CCW_DEG)
        assertEquals(0f, normalizeAngleDeg(300f - sweep300), 0.001f)

        val sweep260 = computeDisconnectCounterClockwiseSweepDeg(260f)
        assertEquals(260f, sweep260, 0.001f)
        assertEquals(0f, normalizeAngleDeg(260f - sweep260), 0.001f)

        // Angle < 260°: rotates 260° plus the remaining distance needed to reach 0° (angle + 360°)
        val sweep100 = computeDisconnectCounterClockwiseSweepDeg(100f)
        assertEquals(460f, sweep100, 0.001f)
        assertTrue(sweep100 >= LOGO_MIN_DISCONNECT_CCW_DEG)
        assertEquals(0f, normalizeAngleDeg(100f - sweep100), 0.001f)

        val sweep0 = computeDisconnectCounterClockwiseSweepDeg(0f)
        assertEquals(360f, sweep0, 0.001f)
        assertTrue(sweep0 >= LOGO_MIN_DISCONNECT_CCW_DEG)
        assertEquals(0f, normalizeAngleDeg(0f - sweep0), 0.001f)
    }

    @Test fun connectedSpeedSmoothlyEasesFromFastToSlowOverTransitionWindow() {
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

    @Test fun quotaExceededTearsDownActiveTunnelAndSetsQuotaReason() {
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

    @Test fun transientFirstStartFailureAutomaticallyRetriesAndConnects() {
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

    @Test fun failureAfterSessionTokenGrantedRetainsTokenWindowAndFailureDetails() {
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

    @Test fun connectHintAndStatusSlotsProvideUnclippedHeightForBodySmallTypography() {
        val dimens = dev.shuriko.vpn.core.ui.theme.ShurikoDimens()
        assertTrue(dimens.connectHintMinHeight.value >= 24f)
        assertTrue(dimens.statusMessageMinHeight.value >= 24f)
        assertTrue(dimens.dialViewportAllowance.value >= 280f)
    }

    @Test fun appLanguageSupportsAllElevenLanguagesRtlAndMultiScriptTypography() {
        val languages = dev.shuriko.vpn.core.ui.theme.AppLanguage.entries
        assertEquals(12, languages.size) // SYSTEM + 11 languages

        // Round-trip key parsing for all 11 languages + SYSTEM
        for (lang in languages) {
            assertEquals(lang, dev.shuriko.vpn.core.ui.theme.AppLanguage.fromKey(lang.storageKey))
        }
        assertEquals(
            dev.shuriko.vpn.core.ui.theme.AppLanguage.SYSTEM,
            dev.shuriko.vpn.core.ui.theme.AppLanguage.fromKey("unknown"),
        )

        // RTL detection for Arabic (ar) and Persian/Parsee (fa)
        assertTrue(dev.shuriko.vpn.core.ui.theme.AppLanguage.AR.isRtl())
        assertTrue(dev.shuriko.vpn.core.ui.theme.AppLanguage.FA.isRtl())
        assertFalse(dev.shuriko.vpn.core.ui.theme.AppLanguage.EN.isRtl())
        assertFalse(dev.shuriko.vpn.core.ui.theme.AppLanguage.PT.isRtl())
        assertFalse(dev.shuriko.vpn.core.ui.theme.AppLanguage.ES.isRtl())
        assertFalse(dev.shuriko.vpn.core.ui.theme.AppLanguage.FR.isRtl())
        assertFalse(dev.shuriko.vpn.core.ui.theme.AppLanguage.ZH_CN.isRtl())
        assertFalse(dev.shuriko.vpn.core.ui.theme.AppLanguage.RU.isRtl())
        assertFalse(dev.shuriko.vpn.core.ui.theme.AppLanguage.JA.isRtl())
        assertFalse(dev.shuriko.vpn.core.ui.theme.AppLanguage.KO.isRtl())
        assertFalse(dev.shuriko.vpn.core.ui.theme.AppLanguage.HI.isRtl())

        // Script-specific font families for all 11 languages
        assertEquals(
            dev.shuriko.vpn.core.ui.theme.NotoSansFontFamily,
            dev.shuriko.vpn.core.ui.theme.uiFontFamilyForLanguage("ru"),
        )
        assertEquals(
            dev.shuriko.vpn.core.ui.theme.NotoSansArabicFontFamily,
            dev.shuriko.vpn.core.ui.theme.uiFontFamilyForLanguage("ar"),
        )
        assertEquals(
            dev.shuriko.vpn.core.ui.theme.VazirmatnFontFamily,
            dev.shuriko.vpn.core.ui.theme.uiFontFamilyForLanguage("fa"),
        )
        assertEquals(
            dev.shuriko.vpn.core.ui.theme.NotoSansDevanagariFontFamily,
            dev.shuriko.vpn.core.ui.theme.uiFontFamilyForLanguage("hi"),
        )
        assertEquals(
            dev.shuriko.vpn.core.ui.theme.NotoSansScFontFamily,
            dev.shuriko.vpn.core.ui.theme.uiFontFamilyForLanguage("zh"),
        )
        assertEquals(
            dev.shuriko.vpn.core.ui.theme.NotoSansScFontFamily,
            dev.shuriko.vpn.core.ui.theme.uiFontFamilyForLanguage("zh-CN"),
        )
        assertEquals(
            dev.shuriko.vpn.core.ui.theme.NotoSansJpFontFamily,
            dev.shuriko.vpn.core.ui.theme.uiFontFamilyForLanguage("ja"),
        )
        assertEquals(
            dev.shuriko.vpn.core.ui.theme.NotoSansKrFontFamily,
            dev.shuriko.vpn.core.ui.theme.uiFontFamilyForLanguage("ko"),
        )
        assertEquals(
            dev.shuriko.vpn.core.ui.theme.PlusJakartaSansFontFamily,
            dev.shuriko.vpn.core.ui.theme.uiFontFamilyForLanguage("en"),
        )
        assertEquals(
            dev.shuriko.vpn.core.ui.theme.PlusJakartaSansFontFamily,
            dev.shuriko.vpn.core.ui.theme.uiFontFamilyForLanguage("fr"),
        )
        assertEquals(
            dev.shuriko.vpn.core.ui.theme.PlusJakartaSansFontFamily,
            dev.shuriko.vpn.core.ui.theme.uiFontFamilyForLanguage("pt"),
        )
        assertEquals(
            dev.shuriko.vpn.core.ui.theme.PlusJakartaSansFontFamily,
            dev.shuriko.vpn.core.ui.theme.uiFontFamilyForLanguage("es"),
        )

        // Verify typography resolves script-dedicated bundled font family for display and body
        val arTypo = dev.shuriko.vpn.core.ui.theme.shurikoTypographyForLanguage("ar")
        assertEquals(dev.shuriko.vpn.core.ui.theme.NotoSansArabicFontFamily, arTypo.displayLarge.fontFamily)
        assertEquals(dev.shuriko.vpn.core.ui.theme.NotoSansArabicFontFamily, arTypo.bodyLarge.fontFamily)

        val faTypo = dev.shuriko.vpn.core.ui.theme.shurikoTypographyForLanguage("fa")
        assertEquals(dev.shuriko.vpn.core.ui.theme.VazirmatnFontFamily, faTypo.displayLarge.fontFamily)
        assertEquals(dev.shuriko.vpn.core.ui.theme.VazirmatnFontFamily, faTypo.bodyLarge.fontFamily)

        val jaTypo = dev.shuriko.vpn.core.ui.theme.shurikoTypographyForLanguage("ja")
        assertEquals(dev.shuriko.vpn.core.ui.theme.NotoSansJpFontFamily, jaTypo.displayLarge.fontFamily)
        assertEquals(dev.shuriko.vpn.core.ui.theme.NotoSansJpFontFamily, jaTypo.bodyLarge.fontFamily)

        val zhTypo = dev.shuriko.vpn.core.ui.theme.shurikoTypographyForLanguage("zh-CN")
        assertEquals(dev.shuriko.vpn.core.ui.theme.NotoSansScFontFamily, zhTypo.displayLarge.fontFamily)
        assertEquals(dev.shuriko.vpn.core.ui.theme.NotoSansScFontFamily, zhTypo.bodyLarge.fontFamily)

        val koTypo = dev.shuriko.vpn.core.ui.theme.shurikoTypographyForLanguage("ko")
        assertEquals(dev.shuriko.vpn.core.ui.theme.NotoSansKrFontFamily, koTypo.displayLarge.fontFamily)
        assertEquals(dev.shuriko.vpn.core.ui.theme.NotoSansKrFontFamily, koTypo.bodyLarge.fontFamily)
    }

    @Test fun staleRecoveryReplacesTheActiveTunnelWithoutAskingForPermissionAgain() {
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

    @Test fun staleRecoveryFailureStopsClaimingTheTunnelIsConnected() {
        connection.prepare { PreparedTunnel("old-config", 9_000) }
        connection.claimPermissionRequest()
        connection.permissionResult(true)

        connection.recoverFromStale { error("peer removed") }

        assertEquals(ConnectionPhase.ERROR, connection.state.value.phase)
        assertEquals(ConnectionFailureReason.TUNNEL_STALE, connection.state.value.failureReason)
        assertEquals(MSG_TUNNEL_STALE, connection.state.value.message)
    }

    @Test fun asleepDropStaysInErrorWhenTheTunnelInterfaceGoesDown() {
        connection.prepare { PreparedTunnel("old-config", 9_000) }
        connection.claimPermissionRequest()
        connection.permissionResult(true)

        connection.markAsleepDrop()
        connection.tunnelStopped()

        assertEquals(ConnectionPhase.ERROR, connection.state.value.phase)
        assertEquals(ConnectionFailureReason.TUNNEL_STALE, connection.state.value.failureReason)
        assertEquals(1, driver.stops)
    }

    private class FakeDriver : TunnelDriver {
        var starts = 0
        var reconfigures = 0
        var stops = 0
        var expiredStops = 0
        var config: String? = null
        var canStart = true
        var onStop: () -> Unit = {}
        override fun start(config: String): Boolean {
            starts++
            this.config = config
            return canStart
        }
        override fun reconfigure(config: String): Boolean {
            reconfigures++
            this.config = config
            return canStart
        }
        override fun stop() { onStop(); stops++ }
        override fun expireActive() { onStop(); expiredStops++ }
    }
}
