package dev.shuriko.vpn.desktop.core.network

import dev.shuriko.vpn.desktop.app.model.DesktopServerNode
import dev.shuriko.vpn.desktop.app.model.DesktopServersFetchResult
import dev.shuriko.vpn.desktop.core.platform.DesktopNetworkProbe
import dev.shuriko.vpn.protocol.NodeProtocolCapabilities
import dev.shuriko.vpn.protocol.ServerCapabilitiesParser
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/**
 * Exit-node directory client and latency prober.
 * Uses `kotlinx.serialization.json` so nested protocol objects on `/v1/servers` parse cleanly.
 */
class DesktopServersApi(
    private val http: DesktopHttpClient,
    private val networkProbe: DesktopNetworkProbe,
) {
    fun fetchServersResult(existingPingById: Map<String, Int?> = emptyMap()): DesktopServersFetchResult {
        val res = http.get("/v1/servers?includeMultiProtocol=true")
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
        fun parseServerNodes(json: String): List<DesktopServerNode> {
            val root = runCatching { Json.parseToJsonElement(json) }.getOrNull() ?: return emptyList()
            val array: JsonArray = when (root) {
                is JsonArray -> root
                is JsonObject -> root["servers"]?.jsonArray ?: return emptyList()
                else -> return emptyList()
            }
            return array.mapNotNull { element ->
                val obj = runCatching { element.jsonObject }.getOrNull() ?: return@mapNotNull null
                val id = obj["id"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }
                    ?: return@mapNotNull null
                val label = obj["label"]?.jsonPrimitive?.contentOrNull.orEmpty()
                val region = obj["region"]?.jsonPrimitive?.contentOrNull.orEmpty()
                val country = obj["country"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() } ?: "ZZ"
                val endpoint = obj["endpoint"]?.jsonPrimitive?.contentOrNull.orEmpty()
                val publicKey = obj["publicKey"]?.jsonPrimitive?.contentOrNull.orEmpty()
                val agentUrl = obj["agentUrl"]?.jsonPrimitive?.contentOrNull.orEmpty()
                val load = obj["load"]?.jsonPrimitive?.intOrNull ?: 0
                val freeTier = obj["freeTier"]?.jsonPrimitive?.booleanOrNull ?: true
                val protocols = (obj["protocols"] as? JsonObject)?.let {
                    runCatching { ServerCapabilitiesParser.parseProtocols(it) }.getOrNull()
                } ?: NodeProtocolCapabilities.LEGACY_WIREGUARD_ONLY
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
                    protocols = protocols,
                )
            }
        }
    }
}
