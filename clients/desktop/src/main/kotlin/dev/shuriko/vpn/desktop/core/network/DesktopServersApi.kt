package dev.shuriko.vpn.desktop.core.network

import dev.shuriko.vpn.desktop.app.model.DesktopServerNode
import dev.shuriko.vpn.desktop.app.model.DesktopServersFetchResult
import dev.shuriko.vpn.desktop.core.platform.DesktopNetworkProbe

/**
 * Exit-node directory client and latency prober.
 */
class DesktopServersApi(
    private val http: DesktopHttpClient,
    private val networkProbe: DesktopNetworkProbe,
) {
    fun fetchServersResult(existingPingById: Map<String, Int?> = emptyMap()): DesktopServersFetchResult {
        val res = http.get("/v1/servers")
        if (res.status != 200) {
            val errKey = when (res.status) {
                0 -> "auth_error_server_unreachable"
                401 -> "auth_error_session_expired"
                else -> "auth_error_connection_failed"
            }
            return DesktopServersFetchResult(status = res.status, servers = emptyList(), errorMessage = errKey)
        }
        val parsed = parseServerNodes(res.body).map { node ->
            val existingPing = existingPingById[node.id]
            if (existingPing != null && node.pingMs == null) node.copy(pingMs = existingPing) else node
        }
        return DesktopServersFetchResult(status = 200, servers = parsed)
    }

    fun measureServerPing(server: DesktopServerNode): Int? =
        networkProbe.measureLatencyMs(endpoint = server.endpoint, agentUrl = server.agentUrl)

    companion object {
        private val objectBlockRegex = Regex("""\{[^{}]*"id"\s*:\s*"[^"]+"[^{}]*\}""")

        fun parseServerNodes(json: String): List<DesktopServerNode> {
            return objectBlockRegex.findAll(json).mapNotNull { match ->
                val block = match.value
                val id = Regex(""""id"\s*:\s*"([^"]+)"""").find(block)?.groupValues?.get(1) ?: return@mapNotNull null
                val label = Regex(""""label"\s*:\s*"([^"]*)"""").find(block)?.groupValues?.get(1).orEmpty()
                val region = Regex(""""region"\s*:\s*"([^"]*)"""").find(block)?.groupValues?.get(1).orEmpty()
                val country = Regex(""""country"\s*:\s*"([^"]*)"""").find(block)?.groupValues?.get(1) ?: "ZZ"
                val endpoint = Regex(""""endpoint"\s*:\s*"([^"]*)"""").find(block)?.groupValues?.get(1).orEmpty()
                val publicKey = Regex(""""publicKey"\s*:\s*"([^"]*)"""").find(block)?.groupValues?.get(1).orEmpty()
                val agentUrl = Regex(""""agentUrl"\s*:\s*"([^"]*)"""").find(block)?.groupValues?.get(1).orEmpty()
                val load = Regex(""""load"\s*:\s*([0-9]+)""").find(block)?.groupValues?.get(1)?.toIntOrNull() ?: 0
                val freeTier = Regex(""""freeTier"\s*:\s*(true|false)""").find(block)?.groupValues?.get(1)?.toBoolean() ?: true
                DesktopServerNode(
                    id = id,
                    label = label,
                    region = region,
                    country = country,
                    endpoint = endpoint,
                    publicKey = publicKey,
                    load = load.coerceIn(0, 100),
                    freeTier = freeTier,
                    agentUrl = agentUrl,
                )
            }.toList()
        }
    }
}
