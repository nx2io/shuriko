package dev.shuriko.vpn.desktop.feature.servers.logic

import dev.shuriko.vpn.connect.AutoServerCandidate
import dev.shuriko.vpn.connect.selectOptimalServer
import dev.shuriko.vpn.desktop.app.model.DesktopAppUiState
import dev.shuriko.vpn.desktop.app.model.DesktopConnectionPhase
import dev.shuriko.vpn.desktop.app.model.DesktopServerFilter
import dev.shuriko.vpn.desktop.app.model.DesktopServerNode
import dev.shuriko.vpn.desktop.app.model.DesktopServersListState
import dev.shuriko.vpn.desktop.core.DesktopVpnClient
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Coordinates VPN exit server discovery, background latency probes, optimal node selection,
 * search/filter state, and map node focus.
 */
class DesktopServersCoordinator(
    private val client: DesktopVpnClient,
    private val uiState: MutableStateFlow<DesktopAppUiState>,
    private val scope: CoroutineScope,
    private val ioDispatcher: CoroutineDispatcher,
    private val onConnectToServer: (DesktopServerNode) -> Unit,
) {
    fun optimalServer(state: DesktopAppUiState = uiState.value): DesktopServerNode? {
        return selectOptimalServer(
            candidates = state.servers.map {
                AutoServerCandidate(
                    server = it,
                    id = it.id,
                    load = it.load,
                    pingMs = it.pingMs,
                    freeTier = it.freeTier,
                )
            },
            plan = state.plan,
        )
    }

    fun effectiveSelectedServer(state: DesktopAppUiState = uiState.value): DesktopServerNode? {
        if (state.servers.isEmpty()) return null
        if (state.autoSelectServer) return optimalServer(state) ?: state.servers.firstOrNull()
        return state.servers.firstOrNull { it.id == state.selectedServerId }
            ?: optimalServer(state)
            ?: state.servers.firstOrNull()
    }

    fun setServerSheetVisible(visible: Boolean) {
        uiState.update { it.copy(showServerSheet = visible) }
    }

    fun setServerSearchQuery(query: String) {
        uiState.update { it.copy(serverSearchQuery = query) }
    }

    fun setServerFilter(filter: DesktopServerFilter) {
        uiState.update { it.copy(serverFilter = filter) }
    }

    fun focusMapServer(server: DesktopServerNode?) {
        uiState.update { it.copy(focusedMapServerId = server?.id) }
    }

    fun selectAutoServer() {
        client.autoSelectServer = true
        val optimal = optimalServer()
        if (optimal != null) {
            client.selectedServerId = optimal.id
        }
        uiState.update {
            it.copy(
                autoSelectServer = true,
                selectedServerId = optimal?.id ?: it.selectedServerId,
                focusedMapServerId = optimal?.id,
            )
        }
    }

    fun selectServer(server: DesktopServerNode, connectImmediatelyIfActive: Boolean = true) {
        client.autoSelectServer = false
        client.selectedServerId = server.id
        val wasConnected = uiState.value.connectionPhase == DesktopConnectionPhase.ACTIVE
        uiState.update {
            it.copy(
                autoSelectServer = false,
                selectedServerId = server.id,
                focusedMapServerId = server.id,
            )
        }
        if (wasConnected && connectImmediatelyIfActive) {
            onConnectToServer(server)
        }
    }

    fun refreshServers() {
        uiState.update { state ->
            if (state.servers.isEmpty()) state.copy(serversState = DesktopServersListState.Loading) else state
        }
        scope.launch {
            val existingPings = uiState.value.servers.associate { it.id to it.pingMs }
            val result = withContext(ioDispatcher) { client.fetchServersResult(existingPings) }
            if (result.status != 200) {
                uiState.update { state ->
                    if (state.servers.isEmpty()) {
                        state.copy(serversState = DesktopServersListState.Error(result.errorMessage ?: "auth_error_connection_failed"))
                    } else {
                        state
                    }
                }
                return@launch
            }
            if (result.servers.isEmpty()) {
                uiState.update { it.copy(servers = emptyList(), serversState = DesktopServersListState.Empty) }
                return@launch
            }

            uiState.update { state ->
                val resolvedId = state.selectedServerId?.takeIf { id -> result.servers.any { it.id == id } }
                    ?: result.servers.first().id
                client.selectedServerId = resolvedId
                state.copy(
                    servers = result.servers,
                    serversState = DesktopServersListState.Success(result.servers),
                    selectedServerId = resolvedId,
                )
            }

            // Measure live pings in background
            result.servers.forEach { node ->
                scope.launch(ioDispatcher) {
                    val ping = client.measureServerPing(node)
                    if (ping != null) {
                        uiState.update { state ->
                            val updated = state.servers.map { if (it.id == node.id) it.copy(pingMs = ping) else it }
                            state.copy(
                                servers = updated,
                                serversState = DesktopServersListState.Success(updated),
                            )
                        }
                    }
                }
            }
        }
    }
}
