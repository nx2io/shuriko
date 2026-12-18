package dev.shuriko.vpn.desktop.app.model

import dev.shuriko.vpn.protocol.ProtocolPreference

enum class DesktopHomeViewMode(val storageKey: String) {
    MAP("map"),
    SIMPLE("simple");

    companion object {
        fun fromKey(key: String?): DesktopHomeViewMode =
            entries.firstOrNull { it.storageKey == key } ?: MAP
    }
}

enum class DesktopVpnUseCase(
    val id: String,
    val titleKey: String,
    val descKey: String,
) {
    STREAMING("streaming", "onboarding_goal_streaming_title", "onboarding_goal_streaming_desc"),
    TRAVEL("travel", "onboarding_goal_travel_title", "onboarding_goal_travel_desc"),
    PUBLIC_WIFI("public_wifi", "onboarding_goal_public_wifi_title", "onboarding_goal_public_wifi_desc"),
    PRIVACY("privacy", "onboarding_goal_privacy_title", "onboarding_goal_privacy_desc"),
    GAMING("gaming", "onboarding_goal_gaming_title", "onboarding_goal_gaming_desc"),
}

enum class DesktopThemeMode(val storageKey: String, val labelKey: String, val descKey: String) {
    SYSTEM("system", "theme_mode_system", "theme_desc_system"),
    DARK("dark", "theme_mode_dark", "theme_desc_dark"),
    LIGHT("light", "theme_mode_light", "theme_desc_light");

    companion object {
        fun fromKey(key: String?): DesktopThemeMode =
            entries.firstOrNull { it.storageKey == key } ?: SYSTEM
    }
}

enum class DesktopVpnProtocolOption(
    val storageKey: String,
    val labelKey: String,
    val descKey: String,
    val enabled: Boolean,
) {
    AUTOMATIC(
        storageKey = "automatic",
        labelKey = "protocol_auto_label",
        descKey = "protocol_auto_desc",
        enabled = true,
    ),
    WIREGUARD(
        storageKey = "wireguard",
        labelKey = "protocol_wg_label",
        descKey = "protocol_wg_desc",
        enabled = true,
    ),
    VLESS(
        storageKey = "vless",
        labelKey = "protocol_vless_label",
        descKey = "protocol_vless_desc",
        enabled = false, // Disabled on desktop - unstable netstack timing issues
    ),
    HYSTERIA2(
        storageKey = "hysteria2",
        labelKey = "protocol_hy2_label",
        descKey = "protocol_hy2_desc",
        enabled = false, // Disabled on desktop - marked unstable
    );

    fun toProtocolPreference(): ProtocolPreference = when (this) {
        AUTOMATIC -> ProtocolPreference.AUTO
        WIREGUARD -> ProtocolPreference.WIREGUARD
        VLESS -> ProtocolPreference.VLESS
        HYSTERIA2 -> ProtocolPreference.HYSTERIA2
    }

    companion object {
        fun fromKey(key: String?): DesktopVpnProtocolOption =
            entries.firstOrNull { it.storageKey == key } ?: AUTOMATIC
            
        /** Returns only protocols that should be shown in the UI */
        fun enabledEntries(): List<DesktopVpnProtocolOption> =
            entries.filter { it.enabled }
    }
}

enum class DesktopLocalNetworkOption(
    val storageKey: String,
    val labelKey: String,
    val descKey: String,
    val lanBypassEnabled: Boolean,
) {
    REACHABLE(
        storageKey = "reachable",
        labelKey = "local_net_reachable_label",
        descKey = "local_net_reachable_desc",
        lanBypassEnabled = true,
    ),
    BLOCK(
        storageKey = "block",
        labelKey = "local_net_block_label",
        descKey = "local_net_block_desc",
        lanBypassEnabled = false,
    );

    companion object {
        fun fromKey(key: String?): DesktopLocalNetworkOption =
            entries.firstOrNull { it.storageKey == key } ?: REACHABLE
    }
}

enum class DesktopDnsServerOption(
    val storageKey: String,
    val labelKey: String,
    val descKey: String,
    val dnsValue: String,
) {
    NODE_UNBOUND(
        storageKey = "node_unbound",
        labelKey = "dns_node_unbound_label",
        descKey = "dns_node_unbound_desc",
        dnsValue = "",
    ),
    CLOUDFLARE(
        storageKey = "cloudflare",
        labelKey = "dns_cloudflare_label",
        descKey = "dns_cloudflare_desc",
        dnsValue = "1.1.1.1, 1.0.0.1, 2606:4700:4700::1111, 2606:4700:4700::1001",
    ),
    CLOUDFLARE_SHIELD(
        storageKey = "cloudflare_shield",
        labelKey = "dns_cloudflare_shield_label",
        descKey = "dns_cloudflare_shield_desc",
        dnsValue = "1.1.1.2, 1.0.0.2, 2606:4700:4700::1112, 2606:4700:4700::1002",
    ),
    CLOUDFLARE_FAMILY(
        storageKey = "cloudflare_family",
        labelKey = "dns_cloudflare_family_label",
        descKey = "dns_cloudflare_family_desc",
        dnsValue = "1.1.1.3, 1.0.0.3, 2606:4700:4700::1113, 2606:4700:4700::1003",
    ),
    GOOGLE(
        storageKey = "google",
        labelKey = "dns_google_label",
        descKey = "dns_google_desc",
        dnsValue = "8.8.8.8, 8.8.4.4, 2001:4860:4860::8888, 2001:4860:4860::8844",
    ),
    QUAD9(
        storageKey = "quad9",
        labelKey = "dns_quad9_label",
        descKey = "dns_quad9_desc",
        dnsValue = "9.9.9.9, 149.112.112.112, 2620:fe::fe, 2620:fe::9",
    );

    companion object {
        fun fromKey(key: String?): DesktopDnsServerOption =
            entries.firstOrNull { it.storageKey == key } ?: NODE_UNBOUND

        fun fromDnsValue(value: String?): DesktopDnsServerOption {
            if (value.isNullOrBlank()) return NODE_UNBOUND
            val primary = value.substringBefore(',').trim()
            return entries.firstOrNull { it.dnsValue.isNotBlank() && it.dnsValue.startsWith(primary) }
                ?: NODE_UNBOUND
        }
    }
}
