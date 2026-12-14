package dev.shuriko.vpn.feature.servers.domain

import dev.shuriko.vpn.app.model.AppScreen
import dev.shuriko.vpn.app.model.AppUiState
import dev.shuriko.vpn.feature.servers.data.ServersRepository
import dev.shuriko.vpn.feature.servers.model.ServersListState
import dev.shuriko.vpn.feature.settings.data.SettingsRepository
import dev.shuriko.vpn.testutil.AndroidTestFixtures.createFakeContext
import dev.shuriko.vpn.testutil.AndroidTestFixtures.createPreferencesStore
import dev.shuriko.vpn.testutil.AndroidTestFixtures.fakeLocalizedString
import dev.shuriko.vpn.testutil.AndroidTestFixtures.sampleAndroidServerNode
import dev.shuriko.vpn.testutil.AndroidTestFixtures.waitUntil
import dev.shuriko.vpn.testutil.FakeControlApiServer
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import java.util.concurrent.atomic.AtomicInteger
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class ServersActionHandlerTest {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Unconfined)

    @AfterTest
    fun tearDown() = scope.cancel()

    @Test
    fun refreshServersPopulatesListPreservesCacheOnErrorAndHandlesManualVsAutoSelection() {
        val returnError = AtomicInteger(0)
        FakeControlApiServer { req ->
            if (req.path == "/v1/servers") {
                if (returnError.get() > 0) {
                    503 to """{"error":"down"}"""
                } else {
                    200 to """
                        {
                          "servers": [
                            {"id":"us-dal-01","label":"Dallas","region":"us-central","country":"US","endpoint":"127.0.0.1:1","publicKey":"pk1","load":30,"freeTier":true,"agentUrl":"http://127.0.0.1:1"},
                            {"id":"nl-ams-01","label":"Amsterdam","region":"eu-west","country":"NL","endpoint":"127.0.0.1:1","publicKey":"pk2","load":10,"freeTier":true,"agentUrl":"http://127.0.0.1:1"}
                          ]
                        }
                    """.trimIndent()
                }
            } else {
                404 to "{}"
            }
        }.use { server ->
            val ctx = createFakeContext()
            val prefs = createPreferencesStore(ctx)
            val api = server.createControlApi()
            val state = MutableStateFlow(AppUiState(screen = AppScreen.SERVERS))
            val labelUpdates = mutableListOf<String>()

            val handler = ServersActionHandler(
                scope = scope,
                uiState = state,
                serversRepository = ServersRepository(api),
                settingsRepository = SettingsRepository(ctx, prefs),
                localizedString = fakeLocalizedString(),
                on401Retry = { false },
                onServerLabelChanged = { labelUpdates += it.id },
                isTunnelActive = { false },
            )

            handler.refreshServers(showSkeleton = true)
            waitUntil { !state.value.isRefreshingServers && state.value.serversState is ServersListState.Success }
            assertTrue(state.value.serversState is ServersListState.Success)
            assertFalse(state.value.isRefreshingServers)
            assertEquals("nl-ams-01", state.value.selectedServer?.id)
            assertTrue(labelUpdates.contains("nl-ams-01"))

            // Manual server selection persists selection and switches to HOME
            val dallas = sampleAndroidServerNode(id = "us-dal-01", label = "Dallas")
            handler.selectServer(dallas, navigateHome = true)
            assertFalse(state.value.autoSelectServer)
            assertEquals("us-dal-01", state.value.selectedServer?.id)
            assertEquals(AppScreen.HOME, state.value.screen)
            assertEquals("us-dal-01", prefs.selectedServerId)

            // Quick select switches server without navigating
            state.value = state.value.copy(screen = AppScreen.SERVERS)
            handler.quickSelectServer("nl-ams-01")
            assertEquals(AppScreen.SERVERS, state.value.screen)
            assertEquals("nl-ams-01", state.value.selectedServer?.id)

            // Auto select restores autoSelectServer=true
            handler.selectAutoServer(navigateHome = true)
            assertTrue(state.value.autoSelectServer)
            assertEquals(AppScreen.HOME, state.value.screen)

            // Subsequent HTTP error preserves previously loaded cached server list
            returnError.set(1)
            handler.refreshServers(showSkeleton = false)
            waitUntil { !state.value.isRefreshingServers }
            assertTrue(state.value.serversState is ServersListState.Success)
        }
    }

    @Test
    fun refreshServersSurfacesErrorWhenNoCacheExistsAndEmptyWhenZeroServers() {
        val empty = AtomicInteger(0)
        FakeControlApiServer {
            if (empty.get() > 0) 200 to """{"servers":[]}""" else 500 to "{}"
        }.use { server ->
            val ctx = createFakeContext()
            val prefs = createPreferencesStore(ctx)
            val state = MutableStateFlow(AppUiState())
            val handler = ServersActionHandler(
                scope = scope,
                uiState = state,
                serversRepository = ServersRepository(server.createControlApi()),
                settingsRepository = SettingsRepository(ctx, prefs),
                localizedString = fakeLocalizedString(),
                on401Retry = { false },
                onServerLabelChanged = {},
            )

            handler.refreshServers(showSkeleton = true)
            waitUntil { !state.value.isRefreshingServers && state.value.serversState is ServersListState.Error }
            assertTrue(state.value.serversState is ServersListState.Error)

            empty.set(1)
            handler.refreshServers(showSkeleton = true)
            waitUntil { !state.value.isRefreshingServers && state.value.serversState == ServersListState.Empty }
            assertEquals(ServersListState.Empty, state.value.serversState)
        }
    }
}
