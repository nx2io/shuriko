package dev.shuriko.vpn.feature.servers.model

import androidx.annotation.StringRes
import androidx.compose.runtime.Immutable
import dev.shuriko.vpn.R
import dev.shuriko.vpn.connect.AutoServerCandidate
import dev.shuriko.vpn.connect.computeServerAutoScore
import dev.shuriko.vpn.core.platform.CountryLocaleFormatter
import dev.shuriko.vpn.feature.home.model.HomeServer
import dev.shuriko.vpn.core.json.optBoolean
import dev.shuriko.vpn.core.json.optInt
import dev.shuriko.vpn.core.json.optString
import dev.shuriko.vpn.core.json.parseJsonObject
import dev.shuriko.vpn.protocol.NodeProtocolCapabilities
import dev.shuriko.vpn.protocol.ServerCapabilitiesParser
import dev.shuriko.vpn.protocol.VpnProtocol
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.util.Locale

enum class ServerFilter(
    val label: String,
    @StringRes val labelResId: Int,
) {
    ALL("All Locations", R.string.servers_filter_all),
    FREE("Free", R.string.servers_filter_free),
    LOW_LOAD("Low Load", R.string.servers_filter_optimal),
}

@Immutable
data class ServerNode(
    val id: String,
    val label: String = "",
    val region: String,
    val country: String,
    val endpoint: String,
    val publicKey: String,
    val load: Int,
    val freeTier: Boolean,
    val agentUrl: String,
    val pingMs: Int? = null,
    val rawJson: String = "",
    val protocols: NodeProtocolCapabilities = NodeProtocolCapabilities.LEGACY_WIREGUARD_ONLY,
) {
    fun healthyProtocols(): Set<VpnProtocol> = protocols.healthyProtocols(legacyWireGuardFallback = true)
    val flagCode: String?
        get() = country
            .lowercase(Locale.US)
            .takeIf { code -> code.length == 2 && code != "zz" && code.all { it in 'a'..'z' } }

    val countryName: String
        get() = localizedCountryName(Locale.ENGLISH, "Local Relay")

    fun localizedCountryName(
        locale: Locale = Locale.getDefault(),
        localRelayLabel: String = "Local Relay",
    ): String = CountryLocaleFormatter.resolveCountryName(
        countryCode = country,
        locale = locale,
        localRelayLabel = localRelayLabel,
    )

    val displayName: String
        get() = label.trim().ifBlank { id }

    val regionLabel: String
        get() {
            val clean = region.trim()
            if (clean.isBlank() || clean.equals("local", ignoreCase = true)) {
                return displayName
            }
            return clean.replaceFirstChar { if (it.isLowerCase()) it.titlecase(Locale.US) else it.toString() }
        }

    val locationDetail: String
        get() {
            val name = displayName
            val place = regionLabel
            return if (place.equals(name, ignoreCase = true)) name else "$place · $name"
        }

    val autoScore: Double
        get() = computeServerAutoScore(load, pingMs)

    fun toAutoCandidate(): AutoServerCandidate<ServerNode> = AutoServerCandidate(
        server = this,
        id = id,
        load = load,
        pingMs = pingMs,
        freeTier = freeTier,
    )

    fun toHomeServer(): HomeServer = HomeServer(
        id = id,
        label = label,
        region = region.ifBlank { countryName },
        country = country,
        load = load,
        pingMs = pingMs,
    )

    fun toJsonObject(): JsonObject =
        if (rawJson.isNotBlank()) {
            parseJsonObject(rawJson)
        } else {
            buildJsonObject {
                put("id", id)
                put("label", label)
                put("region", region)
                put("country", country)
                put("endpoint", endpoint)
                put("publicKey", publicKey)
                put("load", load)
                put("freeTier", freeTier)
                put("agentUrl", agentUrl)
            }
        }

    companion object {
        fun fromJson(json: JsonObject, existingPingMs: Int? = null): ServerNode {
            val protocols = (json["protocols"] as? JsonObject)?.let {
                runCatching { ServerCapabilitiesParser.parseProtocols(it) }.getOrNull()
            } ?: NodeProtocolCapabilities.LEGACY_WIREGUARD_ONLY
            return ServerNode(
                id = json.optString("id", "node"),
                label = json.optString("label", ""),
                region = json.optString("region", ""),
                country = json.optString("country", "ZZ"),
                endpoint = json.optString("endpoint", ""),
                publicKey = json.optString("publicKey", ""),
                load = json.optInt("load", 0).coerceIn(0, 100),
                freeTier = json.optBoolean("freeTier", true),
                agentUrl = json.optString("agentUrl", ""),
                pingMs = existingPingMs,
                rawJson = json.toString(),
                protocols = protocols,
            )
        }
    }
}

sealed interface ServersListState {
    data object Loading : ServersListState
    data class Success(val servers: List<ServerNode>) : ServersListState
    data object Empty : ServersListState
    data class Error(val message: String) : ServersListState
}
