package dev.shuriko.vpn.connect

enum class TargetOs(val displayName: String, val supportsPerAppSplitTunnel: Boolean) {
    ANDROID("Android", true),
    IOS("iOS", false),
    WINDOWS("Windows", false),
    LINUX("Linux", false),
    MACOS("macOS", false),
}

/**
 * Public-internet CIDR blocks that exclude RFC1918 & link-local LAN subnets,
 * shared across Android, iOS, Windows, and Linux.
 */
val SHARED_LAN_BYPASS_ALLOWED_IPS: List<String> = listOf(
    "0.0.0.0/5",
    "8.0.0.0/7",
    "11.0.0.0/8",
    "12.0.0.0/6",
    "16.0.0.0/4",
    "32.0.0.0/3",
    "64.0.0.0/2",
    "128.0.0.0/3",
    "160.0.0.0/5",
    "168.0.0.0/8",
    "169.0.0.0/9",
    "169.128.0.0/10",
    "169.192.0.0/11",
    "169.224.0.0/12",
    "169.240.0.0/13",
    "169.248.0.0/14",
    "169.252.0.0/15",
    "169.255.0.0/16",
    "170.0.0.0/7",
    "172.0.0.0/12",
    "172.32.0.0/11",
    "172.64.0.0/10",
    "172.128.0.0/9",
    "173.0.0.0/8",
    "174.0.0.0/7",
    "176.0.0.0/4",
    "192.0.0.0/9",
    "192.128.0.0/11",
    "192.160.0.0/13",
    "192.169.0.0/16",
    "192.170.0.0/15",
    "192.172.0.0/14",
    "192.176.0.0/12",
    "192.192.0.0/10",
    "193.0.0.0/8",
    "194.0.0.0/7",
    "196.0.0.0/6",
    "200.0.0.0/5",
    "208.0.0.0/4",
    "224.0.0.0/3",
    "::/0",
)

val DEFAULT_ALLOWED_IPS: List<String> = listOf("0.0.0.0/0", "::/0")

/**
 * Resolves safe WireGuard [AllowedIPs] for the target platform, LAN-bypass mode, and DNS servers.
 *
 * - On **Linux and macOS (`wg-quick`)**, `wg-quick` only installs `FwMark` policy routing (Linux)
 *   or an explicit endpoint host route (macOS) when `AllowedIPs` contains `/0` (`0.0.0.0/0`).
 *   Passing split IPv4 CIDRs without `0.0.0.0/0` puts all public routes directly into the main
 *   routing table with no endpoint exemption, causing outer encrypted UDP packets to route back
 *   into the WireGuard interface (high upload loop, 0 B/s download). On Linux, `wg-quick` also
 *   installs `ip rule add table main suppress_prefixlength 0`, which keeps local LAN subnets
 *   reachable automatically when `0.0.0.0/0, ::/0` is used.
 * - On **Android, iOS, and Windows**, where the outer WireGuard socket is exempted outside the
 *   tunnel, LAN bypass uses [SHARED_LAN_BYPASS_ALLOWED_IPS] and automatically appends `/32`
 *   routes for any private/RFC1918 IPv4 DNS servers (such as the exit node's `10.8.0.1` Unbound
 *   resolver) so the `10.0.0.0/8` exclusion does not blackhole tunnel DNS queries.
 */
fun resolveAllowedIps(
    targetOs: TargetOs,
    lanBypassEnabled: Boolean,
    dns: String,
    baseAllowedIps: List<String> = DEFAULT_ALLOWED_IPS,
): List<String> {
    val fallback = baseAllowedIps.ifEmpty { DEFAULT_ALLOWED_IPS }
    if (!lanBypassEnabled) return fallback
    if (targetOs == TargetOs.LINUX || targetOs == TargetOs.MACOS) {
        return fallback
    }
    if (fallback.none { it == "0.0.0.0/0" }) {
        return fallback
    }

    val privateDnsRoutes = dns
        .split(",")
        .map { it.trim() }
        .filter { isPrivateOrLinkLocalIpv4(it) }
        .map { "$it/32" }

    if (privateDnsRoutes.isEmpty()) {
        return SHARED_LAN_BYPASS_ALLOWED_IPS
    }
    return (SHARED_LAN_BYPASS_ALLOWED_IPS + privateDnsRoutes).distinct()
}

private fun isPrivateOrLinkLocalIpv4(candidate: String): Boolean {
    val parts = candidate.split(".")
    if (parts.size != 4) return false
    val octets = parts.map { it.toIntOrNull() ?: return false }
    if (octets.any { it !in 0..255 }) return false
    val a = octets[0]
    val b = octets[1]
    return when {
        a == 10 -> true // 10.0.0.0/8 (includes node Unbound DNS 10.8.0.1)
        a == 172 && b in 16..31 -> true // 172.16.0.0/12
        a == 192 && b == 168 -> true // 192.168.0.0/16
        a == 169 && b == 254 -> true // 169.254.0.0/16
        else -> false
    }
}

fun buildMultiplatformWireGuardConfig(
    privateKey: String,
    address: String,
    dns: String,
    peerPublicKey: String,
    endpoint: String,
    allowedIps: List<String> = DEFAULT_ALLOWED_IPS,
    persistentKeepalive: Int = 25,
    targetOs: TargetOs = TargetOs.ANDROID,
    includedApplications: Set<String> = emptySet(),
    excludedApplications: Set<String> = emptySet(),
    mtu: Int? = null,
): String = buildString {
    appendLine("[Interface]")
    appendLine("PrivateKey = $privateKey")
    appendLine("Address = $address")
    appendLine("DNS = $dns")
    if (mtu != null && mtu in 576..9000) {
        appendLine("MTU = $mtu")
    }
    if (targetOs.supportsPerAppSplitTunnel) {
        val cleanIncluded = includedApplications.map { it.trim() }.filter { it.isNotEmpty() }
        val cleanExcluded = excludedApplications.map { it.trim() }.filter { it.isNotEmpty() }
        if (cleanIncluded.isNotEmpty()) {
            appendLine("IncludedApplications = ${cleanIncluded.joinToString(", ")}")
        } else if (cleanExcluded.isNotEmpty()) {
            appendLine("ExcludedApplications = ${cleanExcluded.joinToString(", ")}")
        }
    }
    appendLine()
    appendLine("[Peer]")
    appendLine("PublicKey = $peerPublicKey")
    appendLine("Endpoint = $endpoint")
    appendLine("AllowedIPs = ${allowedIps.joinToString(", ")}")
    append("PersistentKeepalive = ${persistentKeepalive.coerceIn(0, 65_535)}")
}
