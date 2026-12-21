package dev.shuriko.vpn.feature.settings.model

import androidx.annotation.StringRes
import androidx.compose.runtime.Immutable
import dev.shuriko.vpn.R
import dev.shuriko.vpn.protocol.ProtocolPreference

enum class VpnProtocolOption(
    val storageKey: String,
    val label: String,
    @StringRes val labelResId: Int,
    val description: String,
    @StringRes val descriptionResId: Int,
    val enabled: Boolean,
    val unstable: Boolean = false,
) {
    AUTOMATIC(
        storageKey = "automatic",
        label = "Auto",
        labelResId = R.string.protocol_auto_label,
        description = "Automatically chooses the best connection for your network",
        descriptionResId = R.string.protocol_auto_desc,
        enabled = true,
    ),
    WIREGUARD(
        storageKey = "wireguard",
        label = "WireGuard",
        labelResId = R.string.protocol_wg_label,
        description = "Fast, reliable, and battery-friendly for everyday browsing and streaming",
        descriptionResId = R.string.protocol_wg_desc,
        enabled = true,
    ),
    VLESS(
        storageKey = "vless",
        label = "VLESS + REALITY",
        labelResId = R.string.protocol_vless_label,
        description = "Disguises VPN traffic as normal web browsing to bypass strict firewalls",
        descriptionResId = R.string.protocol_vless_desc,
        enabled = true,
        unstable = true,
    ),
    HYSTERIA2(
        storageKey = "hysteria2",
        label = "Hysteria 2",
        labelResId = R.string.protocol_hy2_label,
        description = "Built to stay fast on slow, crowded, or unstable Wi-Fi and mobile networks",
        descriptionResId = R.string.protocol_hy2_desc,
        enabled = true,
    );

    fun toProtocolPreference(): ProtocolPreference = when (this) {
        AUTOMATIC -> ProtocolPreference.AUTO
        WIREGUARD -> ProtocolPreference.WIREGUARD
        VLESS -> ProtocolPreference.VLESS
        HYSTERIA2 -> ProtocolPreference.HYSTERIA2
    }

    companion object {
        fun fromKey(key: String?): VpnProtocolOption =
            entries.firstOrNull { it.storageKey == key && it.enabled } ?: AUTOMATIC
    }
}

enum class LocalNetworkOption(
    val storageKey: String,
    val label: String,
    @StringRes val labelResId: Int,
    val description: String,
    @StringRes val descriptionResId: Int,
) {
    REACHABLE(
        storageKey = "reachable",
        label = "Reachable",
        labelResId = R.string.local_net_reachable_label,
        description = "Apps can reach printers, TVs, and other local devices while VPN is running",
        descriptionResId = R.string.local_net_reachable_desc,
    ),
    BLOCK(
        storageKey = "block",
        label = "Block",
        labelResId = R.string.local_net_block_label,
        description = "Apps can't reach local devices while VPN is on — safest for public networks",
        descriptionResId = R.string.local_net_block_desc,
    );

    companion object {
        fun fromKey(key: String?): LocalNetworkOption =
            entries.firstOrNull { it.storageKey == key } ?: REACHABLE
    }
}

enum class DnsServerOption(
    val storageKey: String,
    val label: String,
    @StringRes val labelResId: Int,
    val description: String,
    @StringRes val descriptionResId: Int,
    val dnsValue: String,
) {
    NODE_UNBOUND(
        storageKey = "node_unbound",
        label = "Shuriko Private DNS",
        labelResId = R.string.dns_node_unbound_label,
        description = "Local recursive Unbound resolver inside the VPN exit node (recommended).",
        descriptionResId = R.string.dns_node_unbound_desc,
        dnsValue = "",
    ),
    CLOUDFLARE(
        storageKey = "cloudflare",
        label = "Cloudflare",
        labelResId = R.string.dns_cloudflare_label,
        description = "Cloudflare DNS - Fastest DNS Servers.",
        descriptionResId = R.string.dns_cloudflare_desc,
        dnsValue = "1.1.1.1, 1.0.0.1, 2606:4700:4700::1111, 2606:4700:4700::1001",
    ),
    CLOUDFLARE_SHIELD(
        storageKey = "cloudflare_shield",
        label = "Cloudflare Shield",
        labelResId = R.string.dns_cloudflare_shield_label,
        description = "Cloudflare DNS - Blocks Malware Sites.",
        descriptionResId = R.string.dns_cloudflare_shield_desc,
        dnsValue = "1.1.1.2, 1.0.0.2, 2606:4700:4700::1112, 2606:4700:4700::1002",
    ),
    CLOUDFLARE_FAMILY(
        storageKey = "cloudflare_family",
        label = "Cloudflare Family",
        labelResId = R.string.dns_cloudflare_family_label,
        description = "Cloudflare DNS - Blocks Malware & Adult Sites",
        descriptionResId = R.string.dns_cloudflare_family_desc,
        dnsValue = "1.1.1.3, 1.0.0.3, 2606:4700:4700::1113, 2606:4700:4700::1003",
    ),
    GOOGLE(
        storageKey = "google",
        label = "Google",
        labelResId = R.string.dns_google_label,
        description = "Google Public DNS - Fast, reliable internet navigation.",
        descriptionResId = R.string.dns_google_desc,
        dnsValue = "8.8.8.8, 8.8.4.4, 2001:4860:4860::8888, 2001:4860:4860::8844",
    ),
    QUAD9(
        storageKey = "quad9",
        label = "Quad9",
        labelResId = R.string.dns_quad9_label,
        description = "Quad9 DNS - Blocks malware sites.",
        descriptionResId = R.string.dns_quad9_desc,
        dnsValue = "9.9.9.9, 149.112.112.112, 2620:fe::fe, 2620:fe::9",
    );

    companion object {
        fun fromKey(key: String?): DnsServerOption =
            entries.firstOrNull { it.storageKey == key } ?: NODE_UNBOUND
    }
}

enum class SplitTunnelingMode(
    val storageKey: String,
    val label: String,
    @StringRes val labelResId: Int,
    val description: String,
    @StringRes val descriptionResId: Int,
) {
    DISABLED(
        storageKey = "disabled",
        label = "Disabled",
        labelResId = R.string.split_disabled_label,
        description = "All device traffic encrypted via Shuriko VPN for full protection",
        descriptionResId = R.string.split_disabled_desc,
    ),
    INCLUDE(
        storageKey = "include",
        label = "Include Apps",
        labelResId = R.string.split_include_label,
        description = "Pick apps to protect via VPN; others use regular network connection",
        descriptionResId = R.string.split_include_desc,
    ),
    EXCLUDE(
        storageKey = "exclude",
        label = "Exclude Apps",
        labelResId = R.string.split_exclude_label,
        description = "VPN secures all but selected apps; excluded ones use standard network",
        descriptionResId = R.string.split_exclude_desc,
    );

    companion object {
        fun fromKey(key: String?): SplitTunnelingMode =
            entries.firstOrNull { it.storageKey == key } ?: DISABLED
    }
}

@Immutable
data class InstalledAppInfo(
    val packageName: String,
    val label: String,
    val isSystemApp: Boolean,
)

/**
 * Apps shown in the split-tunnel picker. System packages stay hidden unless the user
 * asks for them, except packages already selected. A non-blank query matches the
 * visible label or the package name.
 */
fun filterSplitTunnelApps(
    apps: List<InstalledAppInfo>,
    showSystemApps: Boolean,
    selectedPackages: Set<String>,
    query: String,
): List<InstalledAppInfo> {
    val visible = if (showSystemApps) {
        apps
    } else {
        apps.filter { !it.isSystemApp || it.packageName in selectedPackages }
    }
    val needle = query.trim()
    if (needle.isEmpty()) return visible
    return visible.filter { app ->
        app.label.contains(needle, ignoreCase = true) ||
            app.packageName.contains(needle, ignoreCase = true)
    }
}
