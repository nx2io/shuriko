package dev.shuriko.vpn.protocol

/**
 * Ranks VPN protocols and drives automatic fallback when a network blocks or stalls
 * UDP 51820 (WireGuard) or UDP 443 (Hysteria 2).
 */
object AutoProtocolSelector {
    /** Default Auto fallback order: lowest overhead first, strongest censorship resistance last. */
    val DEFAULT_FALLBACK_ORDER: List<VpnProtocol> = listOf(
        VpnProtocol.WIREGUARD,
        VpnProtocol.HYSTERIA2,
        VpnProtocol.VLESS,
    )

    /** If a protocol shows no handshake/rx progress within 3 seconds, Auto advances to the next. */
    const val PROTOCOL_STALL_TIMEOUT_MS: Long = 3_000L

    /**
     * Builds the ordered list of protocols to attempt for a connection:
     * - Always filters to [healthyProtocols] currently reported healthy by the target node.
     * - If [preference] is explicit (`WIREGUARD`, `VLESS`, or `HYSTERIA2`), returns only that
     *   protocol if healthy (empty if unhealthy on this node).
     * - If [preference] is `AUTO`, prioritizes [cachedFastest] (if healthy on this node)
     *   followed by `WireGuard -> Hysteria 2 -> VLESS`.
     */
    fun buildAttemptOrder(
        preference: ProtocolPreference,
        healthyProtocols: Set<VpnProtocol>,
        cachedFastest: VpnProtocol? = null,
    ): List<VpnProtocol> {
        val forced = preference.toForcedProtocolOrNull()
        if (forced != null) {
            return if (forced in healthyProtocols) listOf(forced) else emptyList()
        }
        val ordered = LinkedHashSet<VpnProtocol>()
        if (cachedFastest != null && cachedFastest in healthyProtocols) {
            ordered.add(cachedFastest)
        }
        for (proto in DEFAULT_FALLBACK_ORDER) {
            if (proto in healthyProtocols) {
                ordered.add(proto)
            }
        }
        return ordered.toList()
    }

    /**
     * Returns the next fallback protocol after [failedProtocol] fails or stalls (>3s),
     * or `null` when all healthy candidates have been exhausted.
     */
    fun nextFallback(
        attemptOrder: List<VpnProtocol>,
        failedProtocol: VpnProtocol,
    ): VpnProtocol? {
        val idx = attemptOrder.indexOf(failedProtocol)
        if (idx < 0 || idx + 1 >= attemptOrder.size) return null
        return attemptOrder[idx + 1]
    }
}

/**
 * In-memory per-network fastest protocol cache keyed by an opaque local network hash
 * (never transmitted or logged). Entries expire after [ttlMs] so networks that stop
 * blocking UDP can recover back to WireGuard.
 */
class NetworkProtocolCache(
    private val ttlMs: Long = DEFAULT_TTL_MS,
) {
    private data class Entry(
        val protocol: VpnProtocol,
        val rttMs: Long,
        val recordedAtMs: Long,
    )

    private val lock = Any()
    private val entries = LinkedHashMap<String, Entry>()

    fun recordSuccess(
        networkKey: String,
        protocol: VpnProtocol,
        rttMs: Long = 0L,
        nowMs: Long = System.currentTimeMillis(),
    ) = synchronized(lock) {
        if (networkKey.isBlank()) return
        entries[networkKey] = Entry(protocol = protocol, rttMs = rttMs, recordedAtMs = nowMs)
        if (entries.size > MAX_NETWORKS) {
            val oldest = entries.entries.minByOrNull { it.value.recordedAtMs }?.key
            if (oldest != null) entries.remove(oldest)
        }
    }

    fun recordFailure(networkKey: String, failedProtocol: VpnProtocol) = synchronized(lock) {
        val existing = entries[networkKey]
        if (existing?.protocol == failedProtocol) {
            entries.remove(networkKey)
        }
    }

    fun getFastest(networkKey: String, nowMs: Long = System.currentTimeMillis()): VpnProtocol? =
        synchronized(lock) {
            val entry = entries[networkKey] ?: return null
            if (nowMs - entry.recordedAtMs > ttlMs) {
                entries.remove(networkKey)
                return null
            }
            entry.protocol
        }

    fun clear() = synchronized(lock) { entries.clear() }

    companion object {
        const val DEFAULT_TTL_MS: Long = 6L * 60L * 60L * 1000L
        const val MAX_NETWORKS: Int = 32
    }
}
