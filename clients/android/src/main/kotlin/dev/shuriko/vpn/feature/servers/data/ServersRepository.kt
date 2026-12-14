package dev.shuriko.vpn.feature.servers.data

import dev.shuriko.vpn.connect.selectOptimalServer
import dev.shuriko.vpn.core.network.ControlApi
import dev.shuriko.vpn.core.network.PingProbe
import dev.shuriko.vpn.feature.servers.model.ServerNode
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.withContext
import dev.shuriko.vpn.core.json.optString
import dev.shuriko.vpn.core.json.parseJsonObject
import dev.shuriko.vpn.core.json.reqJsonArray
import kotlinx.serialization.json.jsonObject
import java.util.Locale

sealed interface FetchServersResult {
    data class Success(val servers: List<ServerNode>) : FetchServersResult
    data class Error(val httpStatus: Int?) : FetchServersResult
}

/**
 * Fetches server inventory from the Control API, runs concurrent ICMP/TCP ping probes,
 * and resolves the optimal auto-selected node.
 */
class ServersRepository(
    private val api: ControlApi,
) {
    suspend fun fetchServers(
        existingServers: List<ServerNode>,
        on401Retry: () -> Boolean,
    ): FetchServersResult = withContext(Dispatchers.IO) {
        val response = runCatching {
            val first = api.get("/v1/servers?includeMultiProtocol=true")
            if (first.status == 401 && on401Retry()) {
                api.get("/v1/servers?includeMultiProtocol=true")
            } else {
                first
            }
        }.getOrNull()

        if (response == null || response.status != 200) {
            return@withContext FetchServersResult.Error(response?.status)
        }

        val parsedNodes = runCatching {
            val list = parseJsonObject(response.body).reqJsonArray("servers")
            val existingById = existingServers.associateBy { it.id }
            list.map { element ->
                val obj = element.jsonObject
                val id = obj.optString("id")
                ServerNode.fromJson(obj, existingById[id]?.pingMs)
            }
        }.getOrDefault(emptyList())

        FetchServersResult.Success(parsedNodes)
    }

    suspend fun measureAllPings(servers: List<ServerNode>): Map<String, Int?> =
        withContext(Dispatchers.IO) {
            servers.map { node ->
                async {
                    val host = node.endpoint.substringBeforeLast(':').trim('[', ']')
                    val ping = PingProbe.pingEndpoint(node.agentUrl, host)
                    node.id to (ping ?: node.pingMs)
                }
            }.awaitAll().toMap()
        }

    suspend fun measureServerPing(server: ServerNode): Int? {
        val host = server.endpoint.substringBeforeLast(':').trim('[', ']')
        return PingProbe.pingEndpoint(server.agentUrl, host)
    }

    fun resolveOptimalServer(servers: List<ServerNode>, plan: String): ServerNode? =
        selectOptimalServer(servers.map { it.toAutoCandidate() }, plan)

    fun formatServerLabel(
        server: ServerNode,
        locale: Locale,
        localRelayLabel: String,
    ): String {
        val countryDisplay = server.localizedCountryName(
            locale = locale,
            localRelayLabel = localRelayLabel,
        )
        return if (
            server.regionLabel.equals(countryDisplay, ignoreCase = true) ||
            server.regionLabel.equals(server.countryName, ignoreCase = true)
        ) {
            countryDisplay
        } else {
            "${server.regionLabel}, $countryDisplay"
        }
    }
}
