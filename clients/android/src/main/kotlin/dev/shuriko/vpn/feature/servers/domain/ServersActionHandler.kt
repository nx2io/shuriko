package dev.shuriko.vpn.feature.servers.domain

import dev.shuriko.vpn.R
import dev.shuriko.vpn.app.model.AppScreen
import dev.shuriko.vpn.app.model.AppUiState
import dev.shuriko.vpn.feature.servers.data.FetchServersResult
import dev.shuriko.vpn.feature.servers.data.ServersRepository
import dev.shuriko.vpn.feature.servers.model.ServerNode
import dev.shuriko.vpn.feature.servers.model.ServersListState
import dev.shuriko.vpn.feature.settings.data.SettingsRepository
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * Coordinates server list loading, ping probes, optimal node selection, and manual selection.
 */
class ServersActionHandler(
    private val scope: CoroutineScope,
    private val uiState: MutableStateFlow<AppUiState>,
    private val serversRepository: ServersRepository,
    private val settingsRepository: SettingsRepository,
    private val localizedString: (Int, Array<out Any>) -> String,
    private val on401Retry: () -> Boolean,
    private val onServerLabelChanged: (ServerNode) -> Unit,
    private val isTunnelActive: () -> Boolean = { false },
) {
    private fun str(resId: Int, vararg args: Any): String = localizedString(resId, args)

    fun refreshServers(showSkeleton: Boolean = false) {
        val hadSuccess = uiState.value.serversState is ServersListState.Success
        uiState.update {
            it.copy(
                serversState = if (showSkeleton || !hadSuccess) ServersListState.Loading else it.serversState,
                isRefreshingServers = true,
            )
        }

        scope.launch {
            val existing = (uiState.value.serversState as? ServersListState.Success)?.servers.orEmpty()
            when (val result = serversRepository.fetchServers(existing, on401Retry)) {
                is FetchServersResult.Error -> {
                    val errorText = when (result.httpStatus) {
                        0, null -> str(R.string.auth_error_server_unreachable)
                        401 -> str(R.string.auth_error_session_expired)
                        else -> "${str(R.string.auth_error_connection_failed)} (HTTP ${result.httpStatus})"
                    }
                    uiState.update { state ->
                        val cached = (state.serversState as? ServersListState.Success)?.servers
                        state.copy(
                            isRefreshingServers = false,
                            serversState = if (!cached.isNullOrEmpty()) {
                                ServersListState.Success(cached)
                            } else {
                                ServersListState.Error(errorText)
                            },
                        )
                    }
                }

                is FetchServersResult.Success -> {
                    val parsedNodes = result.servers
                    if (parsedNodes.isEmpty()) {
                        uiState.update {
                            it.copy(
                                isRefreshingServers = false,
                                serversState = ServersListState.Empty,
                            )
                        }
                        return@launch
                    }

                    val currentState = uiState.value
                    val currentSelectedId = currentState.selectedServer?.id ?: settingsRepository.savedSelectedServerId
                    val optimal = serversRepository.resolveOptimalServer(parsedNodes, currentState.plan)
                        ?: parsedNodes.first()
                    val chosen = if (currentState.autoSelectServer) {
                        optimal
                    } else {
                        parsedNodes.firstOrNull { it.id == currentSelectedId } ?: optimal
                    }

                    uiState.update {
                        it.copy(
                            isRefreshingServers = false,
                            serversState = ServersListState.Success(parsedNodes),
                            selectedServer = chosen,
                        )
                    }
                    if (!isTunnelActive()) {
                        onServerLabelChanged(chosen)
                    }
                    measureAllServerPings(parsedNodes)
                }
            }
        }
    }

    fun measureAllServerPings(servers: List<ServerNode>) {
        if (servers.isEmpty()) return
        scope.launch {
            val measured = serversRepository.measureAllPings(servers)
            uiState.update { state ->
                val updatedNodes = (state.serversState as? ServersListState.Success)?.servers?.map { node ->
                    val nextPing = measured[node.id]
                    if (nextPing != null) node.copy(pingMs = nextPing) else node
                }
                if (updatedNodes.isNullOrEmpty()) return@update state
                val nextSelected = if (state.autoSelectServer) {
                    serversRepository.resolveOptimalServer(updatedNodes, state.plan) ?: state.selectedServer
                } else {
                    val selId = state.selectedServer?.id
                    updatedNodes.firstOrNull { it.id == selId } ?: state.selectedServer
                }
                if (nextSelected != null && !isTunnelActive()) {
                    onServerLabelChanged(nextSelected)
                }
                state.copy(
                    serversState = ServersListState.Success(updatedNodes),
                    selectedServer = nextSelected,
                )
            }
        }
    }

    fun selectAutoServer(navigateHome: Boolean) {
        settingsRepository.saveAutoSelectServer()
        val current = uiState.value
        val currentServers = (current.serversState as? ServersListState.Success)?.servers.orEmpty()
        val optimal = serversRepository.resolveOptimalServer(currentServers, current.plan)
            ?: current.selectedServer
        uiState.update {
            it.copy(
                autoSelectServer = true,
                selectedServer = optimal,
                screen = if (navigateHome) AppScreen.HOME else it.screen,
                statusBanner = null,
            )
        }
        if (optimal != null && !isTunnelActive()) {
            onServerLabelChanged(optimal)
        }
        if (currentServers.isNotEmpty()) {
            measureAllServerPings(currentServers)
        }
    }

    fun selectServer(server: ServerNode, navigateHome: Boolean) {
        settingsRepository.saveManualServerSelection(server.id)
        uiState.update {
            it.copy(
                autoSelectServer = false,
                selectedServer = server,
                screen = if (navigateHome) AppScreen.HOME else it.screen,
                statusBanner = null,
            )
        }
        if (!isTunnelActive()) {
            onServerLabelChanged(server)
        }
        measureServerPing(server)
    }

    fun quickSelectServer(serverId: String) {
        val target = uiState.value.allServers.firstOrNull { it.id == serverId } ?: return
        selectServer(target, navigateHome = false)
    }

    private fun measureServerPing(server: ServerNode) {
        scope.launch {
            val ping = serversRepository.measureServerPing(server) ?: return@launch
            uiState.update { state ->
                val updatedList = (state.serversState as? ServersListState.Success)?.servers?.map { node ->
                    if (node.id == server.id) node.copy(pingMs = ping) else node
                }
                val nextSelected = if (state.autoSelectServer && !updatedList.isNullOrEmpty()) {
                    serversRepository.resolveOptimalServer(updatedList, state.plan) ?: state.selectedServer
                } else if (state.selectedServer?.id == server.id) {
                    state.selectedServer.copy(pingMs = ping)
                } else {
                    state.selectedServer
                }
                state.copy(
                    selectedServer = nextSelected,
                    serversState = if (updatedList != null) ServersListState.Success(updatedList) else state.serversState,
                )
            }
        }
    }
}
