package dev.shuriko.vpn.desktop.feature.home.logic

import dev.shuriko.vpn.connect.KillSwitchMode
import dev.shuriko.vpn.connect.TargetOs
import dev.shuriko.vpn.desktop.app.model.DesktopAppUiState
import dev.shuriko.vpn.desktop.app.model.DesktopConnectionPhase
import dev.shuriko.vpn.desktop.app.model.DesktopFailureReason
import dev.shuriko.vpn.desktop.app.model.DesktopQuotaState
import dev.shuriko.vpn.desktop.core.storage.DesktopSettingsStore
import dev.shuriko.vpn.desktop.testutil.DesktopTestFixtures
import dev.shuriko.vpn.desktop.testutil.LocalFakeControlServer
import dev.shuriko.vpn.desktop.testutil.RecordingDesktopTunnelDriver
import dev.shuriko.vpn.desktop.testutil.RecordingKillSwitchDriver
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class DesktopConnectionCoordinatorTest {

    private data class TestRig(
        val coordinator: DesktopConnectionCoordinator,
        val uiState: MutableStateFlow<DesktopAppUiState>,
        val settingsStore: DesktopSettingsStore,
        val scope: CoroutineScope,
    )

    private fun startStubNodeAgent(): LocalFakeControlServer {
        return LocalFakeControlServer().apply {
            handle("/v1/session") {
                200 to """{"address":"10.8.0.2/32","dns":"10.8.0.1","serverPublicKey":"c2VydmVyUHVibGljS2V5MTIzNDU2Nzg5MDEyMzQ1Njc4OTA=","endpoint":"198.51.100.1:51820"}"""
            }
            start()
        }
    }

    private fun buildTestRig(
        agentUrl: String,
        driver: RecordingDesktopTunnelDriver,
        tokenExpiresAtMs: Long = System.currentTimeMillis() + 3_600_000L,
        pollIntervalMs: Long = 40L,
        disclosureAccepted: Boolean = true,
        killSwitchDriver: RecordingKillSwitchDriver = RecordingKillSwitchDriver(),
    ): TestRig {
        val settingsStore = DesktopTestFixtures.createSettingsStore(
            seedValidCachedToken = true,
            tokenExpiresAtMs = tokenExpiresAtMs,
        ).apply {
            vpnDisclosureAccepted = disclosureAccepted
            plan = "paid"
        }
        val client = DesktopTestFixtures.createTestVpnClient(
            apiBase = agentUrl,
            settingsStore = settingsStore,
            tunnelDriver = driver,
            killSwitchDriver = killSwitchDriver,
        )
        val node = DesktopTestFixtures.sampleNode(agentUrl = agentUrl)
        val uiState = MutableStateFlow(
            DesktopAppUiState(
                plan = "paid",
                servers = listOf(node),
                selectedServerId = node.id,
            ),
        )
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
        val coordinator = DesktopConnectionCoordinator(
            client = client,
            uiState = uiState,
            showDisconnectConfirmFlag = MutableStateFlow(false),
            scope = scope,
            ioDispatcher = Dispatchers.IO,
            resolveEffectiveSelectedServer = { node },
            telemetryPollIntervalMs = pollIntervalMs,
        )
        return TestRig(coordinator, uiState, settingsStore, scope)
    }

    @Test
    fun serverSwitchTearsDownExistingTunnelBeforeStartingNewNode() = runBlocking {
        startStubNodeAgent().use { srv ->
            val driver = RecordingDesktopTunnelDriver()
            val (coordinator, uiState, _, scope) = buildTestRig(srv.baseUrl, driver)
            try {
                val serverA = uiState.value.servers.first()
                val serverB = serverA.copy(id = "de-fra-1", region = "frankfurt", country = "DE")

                coordinator.connectToServer(serverA)
                DesktopTestFixtures.awaitCondition { uiState.value.connectionPhase == DesktopConnectionPhase.ACTIVE }

                coordinator.connectToServer(serverB)
                DesktopTestFixtures.awaitCondition {
                    uiState.value.selectedServerId == serverB.id &&
                        uiState.value.connectionPhase == DesktopConnectionPhase.ACTIVE &&
                        driver.events.count { it == "start" } == 2
                }

                assertEquals(listOf("start", "stop", "start"), driver.events.toList())
            } finally {
                scope.cancel()
            }
        }
    }

    @Test
    fun cancelMidConnectRollsBackJustStartedTunnelAndEndsIdle() = runBlocking {
        startStubNodeAgent().use { srv ->
            val driver = RecordingDesktopTunnelDriver().apply { startDelayMs = 150L }
            val (coordinator, uiState, _, scope) = buildTestRig(srv.baseUrl, driver)
            try {
                coordinator.quickConnect()
                delay(40L)
                coordinator.cancelConnect()

                DesktopTestFixtures.awaitCondition { uiState.value.connectionPhase == DesktopConnectionPhase.IDLE }
                assertFalse(driver.active)
                assertTrue(driver.events.contains("stop"))
            } finally {
                scope.cancel()
            }
        }
    }

    @Test
    fun failedDisconnectWhileInterfaceStaysActiveKeepsUiActiveWithError() = runBlocking {
        startStubNodeAgent().use { srv ->
            val driver = RecordingDesktopTunnelDriver()
            val (coordinator, uiState, _, scope) = buildTestRig(srv.baseUrl, driver)
            try {
                coordinator.quickConnect()
                DesktopTestFixtures.awaitCondition { uiState.value.connectionPhase == DesktopConnectionPhase.ACTIVE }

                driver.stopSucceeds = false
                coordinator.disconnect()

                DesktopTestFixtures.awaitCondition {
                    uiState.value.connectionPhase == DesktopConnectionPhase.ACTIVE &&
                        uiState.value.failureReason == DesktopFailureReason.TUNNEL_START_FAILED
                }
                assertTrue(driver.active)
            } finally {
                scope.cancel()
            }
        }
    }

    @Test
    fun externalTunnelDropTransitionsOutOfActiveAfterThreeFailedProbes() = runBlocking {
        startStubNodeAgent().use { srv ->
            val driver = RecordingDesktopTunnelDriver()
            val (coordinator, uiState, _, scope) = buildTestRig(srv.baseUrl, driver, pollIntervalMs = 25L)
            try {
                coordinator.quickConnect()
                DesktopTestFixtures.awaitCondition { uiState.value.connectionPhase == DesktopConnectionPhase.ACTIVE }

                // Simulate OS / sleep killing the WireGuard interface externally
                driver.active = false
                DesktopTestFixtures.awaitCondition { uiState.value.connectionPhase == DesktopConnectionPhase.ERROR }
                assertEquals(DesktopFailureReason.TUNNEL_START_FAILED, uiState.value.failureReason)
            } finally {
                scope.cancel()
            }
        }
    }

    @Test
    fun tokenExpiryPreservesTokenExpiredErrorStateAfterDisconnect() = runBlocking {
        startStubNodeAgent().use { srv ->
            val driver = RecordingDesktopTunnelDriver()
            val (coordinator, uiState, settingsStore, scope) = buildTestRig(
                agentUrl = srv.baseUrl,
                driver = driver,
                pollIntervalMs = 25L,
            )
            try {
                coordinator.quickConnect()
                DesktopTestFixtures.awaitCondition { uiState.value.connectionPhase == DesktopConnectionPhase.ACTIVE }

                // Expire the cached blind token while active
                val cached = settingsStore.readCachedBlindToken()!!
                settingsStore.saveCachedBlindToken(
                    prepared = cached.prepared,
                    signature = cached.signature,
                    info = cached.info,
                    wgPrivateKey = cached.wgPrivateKey,
                    expiresAtMs = System.currentTimeMillis() - 1_000L,
                )

                DesktopTestFixtures.awaitCondition { uiState.value.connectionPhase == DesktopConnectionPhase.ERROR }
                delay(80L) // ensure no async disconnect clobbers ERROR back to IDLE
                assertEquals(DesktopConnectionPhase.ERROR, uiState.value.connectionPhase)
                assertEquals(DesktopFailureReason.TOKEN_EXPIRED, uiState.value.failureReason)
                assertFalse(driver.active)
            } finally {
                scope.cancel()
            }
        }
    }

    @Test
    fun failedLiveReconfigureTransitionsToErrorAndStartupCleansOrphan() = runBlocking {
        startStubNodeAgent().use { srv ->
            val driver = RecordingDesktopTunnelDriver(initiallyActive = true)
            val (coordinator, uiState, _, scope) = buildTestRig(srv.baseUrl, driver)
            try {
                coordinator.reconcileStartupOrphan()
                DesktopTestFixtures.awaitCondition { !driver.active }
                assertTrue(driver.events.contains("cleanup"))

                coordinator.quickConnect()
                DesktopTestFixtures.awaitCondition { uiState.value.connectionPhase == DesktopConnectionPhase.ACTIVE }

                driver.reconfigureSucceeds = false
                coordinator.reconfigureActiveTunnel()
                DesktopTestFixtures.awaitCondition { uiState.value.connectionPhase == DesktopConnectionPhase.ERROR }
                assertEquals(DesktopFailureReason.TUNNEL_START_FAILED, uiState.value.failureReason)
            } finally {
                scope.cancel()
            }
        }
    }

    @Test
    fun startupBlockAndFailedReconnectKeepBlockedStateVisible() = runBlocking {
        startStubNodeAgent().use { srv ->
            val killSwitch = RecordingKillSwitchDriver(initialSystemBlockActive = true)
            val driver = RecordingDesktopTunnelDriver(initiallyActive = true)
            val (coordinator, uiState, _, scope) = buildTestRig(
                agentUrl = srv.baseUrl,
                driver = driver,
                killSwitchDriver = killSwitch,
            )
            try {
                coordinator.reconcileStartupOrphan()
                DesktopTestFixtures.awaitCondition { uiState.value.killSwitchBlocked }
                assertEquals(DesktopConnectionPhase.ERROR, uiState.value.connectionPhase)
                assertEquals("desktop_home_msg_kill_switch_blocking", uiState.value.statusMessage)
                assertEquals(KillSwitchMode.ARMED_BLACKHOLE, killSwitch.currentPolicy.mode)

                srv.close()
                coordinator.quickConnect()
                DesktopTestFixtures.awaitCondition {
                    uiState.value.connectionPhase == DesktopConnectionPhase.ERROR &&
                        killSwitch.appliedPolicies.any { it.mode == KillSwitchMode.ARMED_TOKEN_RECOVERY }
                }
                assertTrue(uiState.value.killSwitchBlocked)
                assertEquals(KillSwitchMode.ARMED_BLACKHOLE, killSwitch.currentPolicy.mode)
            } finally {
                scope.cancel()
            }
        }
    }

    @Test
    fun desktopTunnelConfigAvoidsWgQuickRoutingLoopAndPreservesNodeDns() = runBlocking {
        startStubNodeAgent().use { srv ->
            // Linux and macOS must emit 0.0.0.0/0 even with default lanBypass=true (omitting ::/0 for IPv4-only address)
            for (os in listOf(TargetOs.LINUX, TargetOs.MACOS)) {
                val driver = RecordingDesktopTunnelDriver(hostOs = os)
                val (coordinator, uiState, settingsStore, scope) = buildTestRig(srv.baseUrl, driver)
                try {
                    assertTrue(settingsStore.lanBypass, "Default localNetworkOption should have lanBypass enabled")
                    coordinator.quickConnect()
                    DesktopTestFixtures.awaitCondition { uiState.value.connectionPhase == DesktopConnectionPhase.ACTIVE }
                    val parsed = Json.parseToJsonElement(requireNotNull(driver.lastConfigText)).jsonObject
                    assertEquals("wireguard", parsed["protocol"]?.jsonPrimitive?.contentOrNull)
                    val wireGuard = parsed["wireguard"]!!.jsonObject
                    assertEquals(
                        listOf("0.0.0.0/0"),
                        wireGuard["allowed_ips"]!!.jsonArray.map { it.jsonPrimitive.contentOrNull },
                    )
                    assertEquals(listOf("10.8.0.1"), parsed["dns"]!!.jsonArray.map { it.jsonPrimitive.contentOrNull })
                } finally {
                    scope.cancel()
                }
            }

            // Windows uses split LAN bypass + explicit 10.8.0.1/32 for Node Unbound DNS
            val winDriver = RecordingDesktopTunnelDriver(hostOs = TargetOs.WINDOWS)
            val (winCoordinator, winUiState, _, winScope) = buildTestRig(srv.baseUrl, winDriver)
            try {
                winCoordinator.quickConnect()
                DesktopTestFixtures.awaitCondition { winUiState.value.connectionPhase == DesktopConnectionPhase.ACTIVE }
                val parsed = Json.parseToJsonElement(requireNotNull(winDriver.lastConfigText)).jsonObject
                val allowed = parsed["wireguard"]!!.jsonObject["allowed_ips"]!!.jsonArray
                    .map { it.jsonPrimitive.contentOrNull }
                assertTrue(allowed.contains("10.8.0.1/32"))
            } finally {
                winScope.cancel()
            }
        }
    }

    @Test
    fun enforcesDisclosurePromptQuotaExceededBlockAndPrimaryButtonActions() = runBlocking {
        startStubNodeAgent().use { srv ->
            val driver = RecordingDesktopTunnelDriver()
            val settingsStore = DesktopTestFixtures.createSettingsStore(seedValidCachedToken = true).apply {
                vpnDisclosureAccepted = false
                plan = "free"
            }
            val client = DesktopTestFixtures.createTestVpnClient(
                apiBase = srv.baseUrl,
                settingsStore = settingsStore,
                tunnelDriver = driver,
            )
            val node = DesktopTestFixtures.sampleNode(agentUrl = srv.baseUrl)
            val uiState = MutableStateFlow(
                DesktopAppUiState(
                    plan = "free",
                    quota = DesktopQuotaState(exceeded = true),
                    servers = listOf(node),
                    selectedServerId = node.id,
                ),
            )
            val confirmFlag = MutableStateFlow(false)
            val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
            val coordinator = DesktopConnectionCoordinator(
                client = client,
                uiState = uiState,
                showDisconnectConfirmFlag = confirmFlag,
                scope = scope,
                ioDispatcher = Dispatchers.IO,
                resolveEffectiveSelectedServer = { node },
            )
            try {
                // Free quota exceeded blocks connect and shows modal
                coordinator.handlePrimaryConnectClick()
                assertTrue(uiState.value.showQuotaExceededModal)
                assertEquals(DesktopFailureReason.QUOTA_EXCEEDED, uiState.value.failureReason)
                coordinator.dismissQuotaModal()
                assertFalse(uiState.value.showQuotaExceededModal)

                // Clear quota exceeded -> triggers VPN disclosure
                uiState.value = uiState.value.copy(
                    quota = DesktopQuotaState(exceeded = false),
                    connectionPhase = DesktopConnectionPhase.IDLE,
                )
                coordinator.quickConnect()
                assertTrue(uiState.value.showVpnDisclosure)

                coordinator.declineVpnDisclosure()
                assertFalse(uiState.value.showVpnDisclosure)
                assertFalse(settingsStore.vpnDisclosureAccepted)

                coordinator.quickConnect()
                coordinator.acceptVpnDisclosure()
                assertTrue(settingsStore.vpnDisclosureAccepted)
                DesktopTestFixtures.awaitCondition { uiState.value.connectionPhase == DesktopConnectionPhase.ACTIVE }

                // Clicking primary button while ACTIVE opens disconnect confirm dialog
                coordinator.handlePrimaryConnectClick()
                assertTrue(confirmFlag.value)
                coordinator.dismissDisconnectConfirm()
                assertFalse(confirmFlag.value)
                coordinator.handlePrimaryConnectClick()
                coordinator.confirmDisconnect()
                DesktopTestFixtures.awaitCondition { uiState.value.connectionPhase == DesktopConnectionPhase.IDLE }
            } finally {
                scope.cancel()
            }
        }
    }
}
