package dev.shuriko.vpn.protocol

import dev.shuriko.vpn.connect.KillSwitchProtocol

/**
 * Concrete VPN transport protocols supported by Shuriko exit nodes and clients.
 */
enum class VpnProtocol(
    val wireName: String,
    val displayName: String,
    val defaultPort: Int,
    val transport: KillSwitchProtocol,
) {
    WIREGUARD("wireguard", "WireGuard", 51820, KillSwitchProtocol.UDP),
    HYSTERIA2("hysteria2", "Hysteria 2", 443, KillSwitchProtocol.UDP),
    VLESS("vless", "VLESS", 443, KillSwitchProtocol.TCP),
    ;

    companion object {
        fun fromWireName(value: String?): VpnProtocol? = when (value?.trim()?.lowercase()) {
            "wireguard", "wg" -> WIREGUARD
            "hysteria2", "hysteria_2", "hy2" -> HYSTERIA2
            "vless", "vless_reality" -> VLESS
            else -> null
        }
    }
}

/**
 * User-selected protocol preference persisted in app settings.
 */
enum class ProtocolPreference(
    val wireName: String,
    val displayName: String,
) {
    AUTO("auto", "Auto"),
    WIREGUARD("wireguard", "WireGuard"),
    VLESS("vless", "VLESS"),
    HYSTERIA2("hysteria2", "Hysteria 2"),
    ;

    fun toForcedProtocolOrNull(): VpnProtocol? = when (this) {
        AUTO -> null
        WIREGUARD -> VpnProtocol.WIREGUARD
        VLESS -> VpnProtocol.VLESS
        HYSTERIA2 -> VpnProtocol.HYSTERIA2
    }

    companion object {
        fun fromWireName(value: String?): ProtocolPreference = when (value?.trim()?.lowercase()) {
            "wireguard", "wg" -> WIREGUARD
            "vless", "vless_reality" -> VLESS
            "hysteria2", "hysteria_2", "hy2" -> HYSTERIA2
            else -> AUTO
        }
    }
}
