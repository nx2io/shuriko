package dev.shuriko.vpn.desktop.app.model

import dev.shuriko.vpn.connect.computeServerAutoScore
import dev.shuriko.vpn.protocol.NodeProtocolCapabilities
import dev.shuriko.vpn.protocol.VpnProtocol
import java.util.Locale

enum class DesktopServerFilter(val labelKey: String) {
    ALL("servers_filter_all"),
    FREE("servers_filter_free"),
    LOW_LOAD("servers_filter_optimal"),
}

sealed interface DesktopServersListState {
    data object Loading : DesktopServersListState
    data class Success(val servers: List<DesktopServerNode>) : DesktopServersListState
    data object Empty : DesktopServersListState
    data class Error(val message: String) : DesktopServersListState
}

data class DesktopServerNode(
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
    val protocols: NodeProtocolCapabilities = NodeProtocolCapabilities.LEGACY_WIREGUARD_ONLY,
) {
    fun healthyProtocols(): Set<VpnProtocol> = protocols.healthyProtocols(legacyWireGuardFallback = true)
    val flagCode: String?
        get() = country
            .lowercase(Locale.US)
            .takeIf { code -> code.length == 2 && code != "zz" && code.all { it in 'a'..'z' } }

    val autoScore: Double
        get() = computeServerAutoScore(load = load, pingMs = pingMs)

    val countryName: String
        get() = localizedCountryName(Locale.ENGLISH, "Local Relay")

    fun localizedCountryName(locale: Locale, localRelayFallback: String): String {
        val upper = country.uppercase(Locale.US)
        if (upper == "ZZ" || upper.isBlank()) return localRelayFallback
        val display = Locale.Builder().setRegion(upper).build().getDisplayCountry(locale)
        return display.takeIf { it.isNotBlank() && it != upper } ?: upper
    }

    val displayName: String
        get() = label.trim().ifBlank { id }

    val regionLabel: String
        get() {
            val clean = region.trim()
            if (clean.isBlank() || clean.equals("local", ignoreCase = true)) return displayName
            return clean.replaceFirstChar { if (it.isLowerCase()) it.titlecase(Locale.US) else it.toString() }
        }

    val locationDetail: String
        get() {
            val name = displayName
            val place = regionLabel
            return if (place.equals(name, ignoreCase = true)) name else "$place · $name"
        }
}

data class DesktopServersFetchResult(
    val status: Int,
    val servers: List<DesktopServerNode>,
    val errorMessage: String? = null,
)
