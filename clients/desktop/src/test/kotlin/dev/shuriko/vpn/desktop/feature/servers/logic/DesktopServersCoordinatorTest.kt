package dev.shuriko.vpn.desktop.feature.servers.logic

import dev.shuriko.vpn.desktop.app.model.DesktopAppUiState
import dev.shuriko.vpn.desktop.app.model.DesktopConnectionPhase
import dev.shuriko.vpn.desktop.app.model.DesktopServerFilter
import dev.shuriko.vpn.desktop.app.model.DesktopServerNode
import dev.shuriko.vpn.desktop.app.model.DesktopServersListState
import dev.shuriko.vpn.desktop.testutil.DesktopTestFixtures
import dev.shuriko.vpn.desktop.testutil.FakeDesktopNetworkProbe
import dev.shuriko.vpn.desktop.testutil.LocalFakeControlServer
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.runBlocking
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class DesktopServersCoordinatorTest {

    @Test
    fun refreshesServersMeasuresPingsAndHandlesEmptyAndErrorStates() = runBlocking {
        var mode = "ok"
        LocalFakeControlServer().use { srv ->
            srv.handle("/v1/servers") {
                when (mode) {
                    "ok" -> 200 to """
                        {
                          "servers": [
                            {"id":"de-1","region":"frankfurt","country":"DE","endpoint":"203.0.113.10:51820","publicKey":"k1","load":12,"freeTier":true,"agentUrl":"https://de1.example"},
                            {"id":"ch-pro","region":"zurich","country":"CH","endpoint":"203.0.113.11:51820","publicKey":"k2","load":5,"freeTier":false,"agentUrl":"https://ch1.example"}
                          ]
                        }
                    """.trimIndent()
                    "empty" -> 200 to """{"servers":[]}"""
                    else -> 500 to """{"error":"server_error"}"""
                }
            }
            srv.start()

            val probe = FakeDesktopNetworkProbe(
                mutableMapOf(
                    "203.0.113.10:51820" to 35,
                    "203.0.113.11:51820" to 18,
                ),
            )
            val settings = DesktopTestFixtures.createSettingsStore()
            val client = DesktopTestFixtures.createTestVpnClient(
                apiBase = srv.baseUrl,
                settingsStore = settings,
                networkProbe = probe,
            )
            val uiState = MutableStateFlow(DesktopAppUiState(plan = "free"))
            val connectedNodes = CopyOnWriteArrayList<DesktopServerNode>()
            val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
            val coordinator = DesktopServersCoordinator(
                client = client,
                uiState = uiState,
                scope = scope,
                ioDispatcher = Dispatchers.IO,
                onConnectToServer = { connectedNodes += it },
            )

            try {
                // Error when servers empty -> Error state
                mode = "err"
                coordinator.refreshServers()
                DesktopTestFixtures.awaitCondition { uiState.value.serversState is DesktopServersListState.Error }

                // Success -> populates servers and background pings
                mode = "ok"
                coordinator.refreshServers()
                DesktopTestFixtures.awaitCondition {
                    uiState.value.servers.size == 2 && uiState.value.servers.all { it.pingMs != null }
                }
                assertEquals("de-1", coordinator.optimalServer()?.id)
                assertEquals("de-1", coordinator.effectiveSelectedServer()?.id)

                // Manual selection while ACTIVE triggers reconnect
                uiState.value = uiState.value.copy(connectionPhase = DesktopConnectionPhase.ACTIVE)
                val proNode = uiState.value.servers.first { it.id == "ch-pro" }
                coordinator.selectServer(proNode, connectImmediatelyIfActive = true)
                assertFalse(uiState.value.autoSelectServer)
                assertEquals("ch-pro", uiState.value.selectedServerId)
                assertEquals(listOf("ch-pro"), connectedNodes.map { it.id })

                // Select auto restores optimal server selection
                coordinator.selectAutoServer()
                assertTrue(uiState.value.autoSelectServer)
                assertEquals("de-1", uiState.value.selectedServerId)

                // UI filters & sheet state
                coordinator.setServerSheetVisible(true)
                coordinator.setServerSearchQuery("frankfurt")
                coordinator.setServerFilter(DesktopServerFilter.LOW_LOAD)
                coordinator.focusMapServer(proNode)
                assertTrue(uiState.value.showServerSheet)
                assertEquals("frankfurt", uiState.value.serverSearchQuery)
                assertEquals(DesktopServerFilter.LOW_LOAD, uiState.value.serverFilter)
                assertEquals("ch-pro", uiState.value.focusedMapServerId)

                // Empty response -> Empty state
                mode = "empty"
                coordinator.refreshServers()
                DesktopTestFixtures.awaitCondition { uiState.value.serversState is DesktopServersListState.Empty }
            } finally {
                scope.cancel()
            }
        }
    }
}
