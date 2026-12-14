package dev.shuriko.vpn.protocol

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

data class WireGuardCapability(
    val enabled: Boolean,
    val healthy: Boolean,
    val port: Int = 51820,
)

data class VlessCapability(
    val enabled: Boolean,
    val healthy: Boolean,
    val port: Int = 443,
    val flow: String = "xtls-rprx-vision",
    val realityPublicKey: String,
    val shortIds: List<String>,
    val sni: String,
    val fingerprint: String = "chrome",
)

data class Hysteria2Capability(
    val enabled: Boolean,
    val healthy: Boolean,
    val port: Int = 443,
    val sni: String,
    val obfs: String = "none",
    val certMode: String = "acme",
    val certPinSha256: String? = null,
)

data class NodeProtocolCapabilities(
    val wireguard: WireGuardCapability? = null,
    val vless: VlessCapability? = null,
    val hysteria2: Hysteria2Capability? = null,
) {
    /**
     * Returns the set of protocols currently enabled AND healthy on this node.
     * Legacy nodes without a `protocols` object default to WireGuard healthy.
     */
    fun healthyProtocols(legacyWireGuardFallback: Boolean = true): Set<VpnProtocol> {
        if (wireguard == null && vless == null && hysteria2 == null) {
            return if (legacyWireGuardFallback) setOf(VpnProtocol.WIREGUARD) else emptySet()
        }
        val out = LinkedHashSet<VpnProtocol>()
        if (wireguard?.enabled == true && wireguard.healthy) out.add(VpnProtocol.WIREGUARD)
        if (hysteria2?.enabled == true && hysteria2.healthy) out.add(VpnProtocol.HYSTERIA2)
        if (vless?.enabled == true && vless.healthy) out.add(VpnProtocol.VLESS)
        return out
    }

    fun portFor(protocol: VpnProtocol): Int = when (protocol) {
        VpnProtocol.WIREGUARD -> wireguard?.port ?: VpnProtocol.WIREGUARD.defaultPort
        VpnProtocol.VLESS -> vless?.port ?: VpnProtocol.VLESS.defaultPort
        VpnProtocol.HYSTERIA2 -> hysteria2?.port ?: VpnProtocol.HYSTERIA2.defaultPort
    }

    companion object {
        val LEGACY_WIREGUARD_ONLY = NodeProtocolCapabilities(
            wireguard = WireGuardCapability(enabled = true, healthy = true, port = 51820),
        )
    }
}

data class MultiProtocolServerNode(
    val id: String,
    val label: String?,
    val region: String,
    val country: String,
    val endpoint: String,
    val publicKey: String,
    val load: Int,
    val freeTier: Boolean,
    val agentUrl: String,
    val protocols: NodeProtocolCapabilities,
) {
    val hostIpOrDomain: String
        get() {
            val ep = endpoint.trim()
            if (ep.startsWith("[")) {
                val close = ep.indexOf(']')
                if (close > 1) return ep.substring(1, close)
            }
            val colon = ep.lastIndexOf(':')
            return if (colon > 0) ep.substring(0, colon) else ep
        }

    fun healthyProtocols(): Set<VpnProtocol> = protocols.healthyProtocols(legacyWireGuardFallback = true)
}

object ServerCapabilitiesParser {
    private val json = Json { ignoreUnknownKeys = true }

    fun parseServersResponse(rawJson: String): List<MultiProtocolServerNode> {
        val root = json.parseToJsonElement(rawJson).jsonObject
        val arr = root["servers"]?.jsonArray ?: return emptyList()
        return arr.mapNotNull { runCatching { parseNode(it.jsonObject) }.getOrNull() }
    }

    fun parseNode(obj: JsonObject): MultiProtocolServerNode? {
        val id = obj["id"]?.jsonPrimitive?.contentOrNull ?: return null
        val region = obj["region"]?.jsonPrimitive?.contentOrNull ?: return null
        val country = obj["country"]?.jsonPrimitive?.contentOrNull ?: return null
        val endpoint = obj["endpoint"]?.jsonPrimitive?.contentOrNull ?: return null
        val publicKey = obj["publicKey"]?.jsonPrimitive?.contentOrNull ?: return null
        val agentUrl = obj["agentUrl"]?.jsonPrimitive?.contentOrNull ?: return null
        val load = obj["load"]?.jsonPrimitive?.doubleOrNull?.toInt() ?: 0
        val freeTier = obj["freeTier"]?.jsonPrimitive?.booleanOrNull ?: false
        val label = obj["label"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }

        val protocolsObj = obj["protocols"] as? JsonObject
        val protocols = if (protocolsObj != null) {
            parseProtocols(protocolsObj)
        } else {
            NodeProtocolCapabilities.LEGACY_WIREGUARD_ONLY
        }

        return MultiProtocolServerNode(
            id = id,
            label = label,
            region = region,
            country = country,
            endpoint = endpoint,
            publicKey = publicKey,
            load = load,
            freeTier = freeTier,
            agentUrl = agentUrl,
            protocols = protocols,
        )
    }

    fun parseProtocols(obj: JsonObject): NodeProtocolCapabilities {
        val wg = (obj["wireguard"] as? JsonObject)?.let { w ->
            WireGuardCapability(
                enabled = w["enabled"]?.jsonPrimitive?.booleanOrNull ?: false,
                healthy = w["healthy"]?.jsonPrimitive?.booleanOrNull ?: false,
                port = w["port"]?.jsonPrimitive?.intOrNull ?: 51820,
            )
        }
        val vless = (obj["vless"] as? JsonObject)?.let { v ->
            val pub = v["realityPublicKey"]?.jsonPrimitive?.contentOrNull ?: return@let null
            val sni = v["sni"]?.jsonPrimitive?.contentOrNull ?: return@let null
            val shortIds = (v["shortIds"] as? JsonArray)
                ?.mapNotNull { it.jsonPrimitive.contentOrNull }
                ?.filter { it.isNotBlank() }
                .orEmpty()
            VlessCapability(
                enabled = v["enabled"]?.jsonPrimitive?.booleanOrNull ?: false,
                healthy = v["healthy"]?.jsonPrimitive?.booleanOrNull ?: false,
                port = v["port"]?.jsonPrimitive?.intOrNull ?: 443,
                flow = v["flow"]?.jsonPrimitive?.contentOrNull ?: "xtls-rprx-vision",
                realityPublicKey = pub,
                shortIds = shortIds,
                sni = sni,
                fingerprint = v["fingerprint"]?.jsonPrimitive?.contentOrNull ?: "chrome",
            )
        }
        val hy2 = (obj["hysteria2"] as? JsonObject)?.let { h ->
            val sni = h["sni"]?.jsonPrimitive?.contentOrNull ?: return@let null
            Hysteria2Capability(
                enabled = h["enabled"]?.jsonPrimitive?.booleanOrNull ?: false,
                healthy = h["healthy"]?.jsonPrimitive?.booleanOrNull ?: false,
                port = h["port"]?.jsonPrimitive?.intOrNull ?: 443,
                sni = sni,
                obfs = h["obfs"]?.jsonPrimitive?.contentOrNull ?: "none",
                certMode = h["certMode"]?.jsonPrimitive?.contentOrNull ?: "acme",
                certPinSha256 = h["certPinSha256"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() },
            )
        }
        return NodeProtocolCapabilities(
            wireguard = wg,
            vless = vless,
            hysteria2 = hy2,
        )
    }
}
