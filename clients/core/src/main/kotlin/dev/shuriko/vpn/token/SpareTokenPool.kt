package dev.shuriko.vpn.token

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put

/**
 * A single unblinded, unused blind-signature token ready for one-time redemption.
 * WireGuard private keys are intentionally NOT stored here: every VPN session generates
 * a fresh ephemeral X25519 keypair.
 */
data class UnusedBlindToken(
    val prepared: String,
    val signature: String,
    val info: String,
    val expiresAtMs: Long,
) {
    val metadata: TokenInfoMetadata?
        get() = parseTokenInfoMetadata(info)

    val version: Int
        get() = metadata?.version ?: 1

    val tier: BlindTokenTier?
        get() = metadata?.tier

    fun isValidAt(nowMs: Long, minRemainingMs: Long = DEFAULT_MIN_REMAINING_MS): Boolean =
        prepared.isNotBlank() &&
            signature.isNotBlank() &&
            info.isNotBlank() &&
            (expiresAtMs - nowMs) > minRemainingMs

    companion object {
        const val DEFAULT_MIN_REMAINING_MS: Long = 60_000L
    }
}

/**
 * Thread-safe local pool of unused blind tokens for instant reconnects and protocol switching.
 * Tokens are popped and removed atomically before transmission so a client never accidentally
 * replays an already-transmitted token.
 */
class SpareTokenPool(
    initialTokens: List<UnusedBlindToken> = emptyList(),
) {
    private val lock = Any()
    private val queue = ArrayDeque<UnusedBlindToken>()

    init {
        synchronized(lock) {
            queue.addAll(initialTokens)
        }
    }

    fun size(nowMs: Long = System.currentTimeMillis(), minRemainingMs: Long = UnusedBlindToken.DEFAULT_MIN_REMAINING_MS): Int =
        synchronized(lock) {
            pruneExpiredLocked(nowMs, minRemainingMs)
            queue.size
        }

    fun hasValidSpare(
        nowMs: Long = System.currentTimeMillis(),
        minRemainingMs: Long = UnusedBlindToken.DEFAULT_MIN_REMAINING_MS,
    ): Boolean = size(nowMs, minRemainingMs) > 0

    fun peekEarliestExpiryMs(
        nowMs: Long = System.currentTimeMillis(),
        minRemainingMs: Long = UnusedBlindToken.DEFAULT_MIN_REMAINING_MS,
    ): Long? = synchronized(lock) {
        pruneExpiredLocked(nowMs, minRemainingMs)
        queue.minOfOrNull { it.expiresAtMs }
    }

    fun peekLatestExpiryMs(
        nowMs: Long = System.currentTimeMillis(),
        minRemainingMs: Long = UnusedBlindToken.DEFAULT_MIN_REMAINING_MS,
    ): Long? = synchronized(lock) {
        pruneExpiredLocked(nowMs, minRemainingMs)
        queue.maxOfOrNull { it.expiresAtMs }
    }

    /**
     * Prunes all expired tokens and pops the earliest-expiring still-valid spare token.
     * Returns `null` if no valid spare exists (all expired or pool empty).
     */
    fun popValid(
        nowMs: Long = System.currentTimeMillis(),
        minRemainingMs: Long = UnusedBlindToken.DEFAULT_MIN_REMAINING_MS,
    ): UnusedBlindToken? = synchronized(lock) {
        pruneExpiredLocked(nowMs, minRemainingMs)
        if (queue.isEmpty()) return null
        val earliestIndex = queue.indices.minByOrNull { queue[it].expiresAtMs } ?: 0
        queue.removeAt(earliestIndex)
    }

    /**
     * Pops the earliest-expiring valid spare matching [preferredTier] if present;
     * when [fallbackToAny] is true, falls back to any valid spare token in the pool.
     */
    fun popValidForTier(
        preferredTier: BlindTokenTier,
        nowMs: Long = System.currentTimeMillis(),
        minRemainingMs: Long = UnusedBlindToken.DEFAULT_MIN_REMAINING_MS,
        fallbackToAny: Boolean = true,
    ): UnusedBlindToken? = synchronized(lock) {
        pruneExpiredLocked(nowMs, minRemainingMs)
        if (queue.isEmpty()) return null
        val matchingIndices = queue.indices.filter { queue[it].tier == preferredTier }
        val chosenIndex = when {
            matchingIndices.isNotEmpty() -> matchingIndices.minByOrNull { queue[it].expiresAtMs }
            fallbackToAny -> queue.indices.minByOrNull { queue[it].expiresAtMs }
            else -> null
        } ?: return null
        queue.removeAt(chosenIndex)
    }

    fun countForTier(
        tier: BlindTokenTier,
        nowMs: Long = System.currentTimeMillis(),
        minRemainingMs: Long = UnusedBlindToken.DEFAULT_MIN_REMAINING_MS,
    ): Int = synchronized(lock) {
        pruneExpiredLocked(nowMs, minRemainingMs)
        queue.count { it.tier == tier }
    }

    /**
     * Adds one or more unused tokens (deduplicating by `prepared`), keeping at most [maxCapacity]
     * longest-lived valid tokens.
     */
    fun addAll(
        tokens: List<UnusedBlindToken>,
        nowMs: Long = System.currentTimeMillis(),
        minRemainingMs: Long = UnusedBlindToken.DEFAULT_MIN_REMAINING_MS,
        maxCapacity: Int = DEFAULT_MAX_CAPACITY,
    ) = synchronized(lock) {
        pruneExpiredLocked(nowMs, minRemainingMs)
        val seen = queue.mapTo(HashSet()) { it.prepared }
        for (token in tokens) {
            if (token.isValidAt(nowMs, minRemainingMs) && seen.add(token.prepared)) {
                queue.addLast(token)
            }
        }
        if (queue.size > maxCapacity) {
            val kept = queue.sortedByDescending { it.expiresAtMs }.take(maxCapacity)
            queue.clear()
            queue.addAll(kept.sortedBy { it.expiresAtMs })
        }
    }

    fun add(
        token: UnusedBlindToken,
        nowMs: Long = System.currentTimeMillis(),
        minRemainingMs: Long = UnusedBlindToken.DEFAULT_MIN_REMAINING_MS,
        maxCapacity: Int = DEFAULT_MAX_CAPACITY,
    ) = addAll(listOf(token), nowMs, minRemainingMs, maxCapacity)

    fun pruneExpired(
        nowMs: Long = System.currentTimeMillis(),
        minRemainingMs: Long = UnusedBlindToken.DEFAULT_MIN_REMAINING_MS,
    ): Int = synchronized(lock) {
        pruneExpiredLocked(nowMs, minRemainingMs)
    }

    fun clear() = synchronized(lock) {
        queue.clear()
    }

    fun snapshot(): List<UnusedBlindToken> = synchronized(lock) {
        queue.toList()
    }

    fun serialize(): String = synchronized(lock) {
        buildJsonArray {
            for (token in queue) {
                add(
                    buildJsonObject {
                        put("prepared", token.prepared)
                        put("signature", token.signature)
                        put("info", token.info)
                        put("expiresAtMs", token.expiresAtMs)
                    },
                )
            }
        }.toString()
    }

    private fun pruneExpiredLocked(nowMs: Long, minRemainingMs: Long): Int {
        val before = queue.size
        val iterator = queue.iterator()
        while (iterator.hasNext()) {
            if (!iterator.next().isValidAt(nowMs, minRemainingMs)) {
                iterator.remove()
            }
        }
        return before - queue.size
    }

    companion object {
        const val DEFAULT_MAX_CAPACITY = 8

        fun deserialize(raw: String?): SpareTokenPool {
            if (raw.isNullOrBlank()) return SpareTokenPool()
            val parsed = runCatching {
                val array: JsonArray = Json.parseToJsonElement(raw).jsonArray
                array.mapNotNull { element ->
                    val obj: JsonObject = element.jsonObject
                    val prepared = (obj["prepared"] as? JsonPrimitive)?.content ?: return@mapNotNull null
                    val signature = (obj["signature"] as? JsonPrimitive)?.content ?: return@mapNotNull null
                    val info = (obj["info"] as? JsonPrimitive)?.content ?: return@mapNotNull null
                    val expiresAtMs = obj["expiresAtMs"]?.jsonPrimitive?.longOrNull ?: return@mapNotNull null
                    UnusedBlindToken(
                        prepared = prepared,
                        signature = signature,
                        info = info,
                        expiresAtMs = expiresAtMs,
                    )
                }
            }.getOrDefault(emptyList())
            return SpareTokenPool(parsed)
        }
    }
}
