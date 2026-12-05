package dev.shuriko.vpn.connect

data class ParsedWireGuardInterface(
    val privateKey: String,
    val addresses: List<String>,
    val dnsServers: List<String>,
    val mtu: Int? = null,
    val includedApplications: Set<String> = emptySet(),
    val excludedApplications: Set<String> = emptySet(),
)

data class ParsedWireGuardPeer(
    val publicKey: String,
    val endpoint: String,
    val allowedIps: List<String>,
    val persistentKeepalive: Int? = null,
    val presharedKey: String? = null,
)

data class ParsedWireGuardConfig(
    val interfaceSection: ParsedWireGuardInterface,
    val peers: List<ParsedWireGuardPeer>,
) {
    val primaryPeer: ParsedWireGuardPeer
        get() = peers.first()
}

/**
 * Parses and validates a wg-quick formatted WireGuard configuration string into [ParsedWireGuardConfig].
 * Supports comments (`#`), multiple comma-separated values, optional `MTU` / `PresharedKey`,
 * and Android per-app split-tunnel directives (`IncludedApplications`, `ExcludedApplications`).
 */
fun parseWireGuardConfig(configText: String): ParsedWireGuardConfig {
    var currentSection: String? = null
    var hasInterfaceSection = false

    var privateKey: String? = null
    val addresses = mutableListOf<String>()
    val dnsServers = mutableListOf<String>()
    var mtu: Int? = null
    val includedApps = linkedSetOf<String>()
    val excludedApps = linkedSetOf<String>()

    data class MutablePeer(
        var publicKey: String? = null,
        var endpoint: String? = null,
        val allowedIps: MutableList<String> = mutableListOf(),
        var persistentKeepalive: Int? = null,
        var presharedKey: String? = null,
    )

    val mutablePeers = mutableListOf<MutablePeer>()

    for ((lineIndex, rawLine) in configText.lineSequence().withIndex()) {
        val withoutComment = rawLine.substringBefore('#').trim()
        if (withoutComment.isEmpty()) continue

        if (withoutComment.startsWith("[") && withoutComment.endsWith("]")) {
            val sectionName = withoutComment.substring(1, withoutComment.length - 1).trim()
            when (sectionName.lowercase()) {
                "interface" -> {
                    require(!hasInterfaceSection) { "Duplicate [Interface] section at line ${lineIndex + 1}" }
                    hasInterfaceSection = true
                    currentSection = "interface"
                }
                "peer" -> {
                    currentSection = "peer"
                    mutablePeers += MutablePeer()
                }
                else -> throw IllegalArgumentException("Unknown WireGuard section [$sectionName] at line ${lineIndex + 1}")
            }
            continue
        }

        val eqIndex = withoutComment.indexOf('=')
        require(eqIndex > 0) { "Malformed WireGuard directive at line ${lineIndex + 1}: $withoutComment" }
        val key = withoutComment.substring(0, eqIndex).trim()
        val value = withoutComment.substring(eqIndex + 1).trim()
        require(value.isNotEmpty()) { "Empty value for key '$key' at line ${lineIndex + 1}" }

        when (currentSection) {
            "interface" -> when (key.lowercase()) {
                "privatekey" -> privateKey = value
                "address" -> addresses += splitCommaList(value)
                "dns" -> dnsServers += splitCommaList(value)
                "mtu" -> {
                    val parsedMtu = value.toIntOrNull()
                        ?: throw IllegalArgumentException("Invalid MTU value '$value' at line ${lineIndex + 1}")
                    require(parsedMtu in 576..65535) { "MTU out of valid range (576..65535): $parsedMtu" }
                    mtu = parsedMtu
                }
                "includedapplications" -> includedApps += splitCommaList(value)
                "excludedapplications" -> excludedApps += splitCommaList(value)
                else -> throw IllegalArgumentException("Unsupported [Interface] key '$key' at line ${lineIndex + 1}")
            }
            "peer" -> {
                val peer = mutablePeers.lastOrNull()
                    ?: throw IllegalArgumentException("Directive '$key' outside [Peer] section at line ${lineIndex + 1}")
                when (key.lowercase()) {
                    "publickey" -> peer.publicKey = value
                    "endpoint" -> peer.endpoint = value
                    "allowedips" -> peer.allowedIps += splitCommaList(value)
                    "persistentkeepalive" -> {
                        val ka = value.toIntOrNull()
                            ?: throw IllegalArgumentException("Invalid PersistentKeepalive '$value' at line ${lineIndex + 1}")
                        require(ka in 0..65535) { "PersistentKeepalive out of range (0..65535): $ka" }
                        peer.persistentKeepalive = ka
                    }
                    "presharedkey" -> peer.presharedKey = value
                    else -> throw IllegalArgumentException("Unsupported [Peer] key '$key' at line ${lineIndex + 1}")
                }
            }
            else -> throw IllegalArgumentException("Directive '$key' outside any section at line ${lineIndex + 1}")
        }
    }

    require(hasInterfaceSection) { "WireGuard configuration is missing [Interface] section" }
    val resolvedPrivateKey = requireNotNull(privateKey?.takeIf { it.isNotBlank() }) {
        "[Interface] section is missing PrivateKey"
    }
    require(addresses.isNotEmpty()) { "[Interface] section is missing Address" }
    require(mutablePeers.isNotEmpty()) { "WireGuard configuration requires at least one [Peer] section" }

    val resolvedPeers = mutablePeers.mapIndexed { idx, p ->
        val pub = requireNotNull(p.publicKey?.takeIf { it.isNotBlank() }) {
            "[Peer #${idx + 1}] is missing PublicKey"
        }
        val ep = requireNotNull(p.endpoint?.takeIf { it.isNotBlank() }) {
            "[Peer #${idx + 1}] is missing Endpoint"
        }
        require(p.allowedIps.isNotEmpty()) {
            "[Peer #${idx + 1}] is missing AllowedIPs"
        }
        ParsedWireGuardPeer(
            publicKey = pub,
            endpoint = ep,
            allowedIps = p.allowedIps.toList(),
            persistentKeepalive = p.persistentKeepalive,
            presharedKey = p.presharedKey,
        )
    }

    return ParsedWireGuardConfig(
        interfaceSection = ParsedWireGuardInterface(
            privateKey = resolvedPrivateKey,
            addresses = addresses.toList(),
            dnsServers = dnsServers.toList(),
            mtu = mtu,
            includedApplications = includedApps.toSet(),
            excludedApplications = excludedApps.toSet(),
        ),
        peers = resolvedPeers,
    )
}

private fun splitCommaList(raw: String): List<String> =
    raw.split(',').map { it.trim() }.filter { it.isNotEmpty() }
