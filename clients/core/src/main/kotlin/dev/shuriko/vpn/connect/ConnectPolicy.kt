package dev.shuriko.vpn.connect

const val REWARD_SESSION_SECONDS = 6L * 60L * 60L
const val FREE_MONTHLY_QUOTA_BYTES = 2L * 1024L * 1024L * 1024L
const val QUOTA_WARNING_RATIO = 0.80

enum class ConnectStep {
    CONNECT,
    REFRESH_FREE,
    REFRESH_PAID,
    WARN_SOON,
    QUOTA_EXCEEDED,
}

data class ConnectInput(
    val plan: String,
    val tokenExpiresAtMs: Long?,
    val nowMs: Long,
    val warnMs: Long = 15 * 60 * 1000,
    val quotaExceeded: Boolean = false,
)

fun connectStep(input: ConnectInput): ConnectStep {
    val remaining = input.tokenExpiresAtMs?.minus(input.nowMs)
    val usable = remaining != null && remaining > 0
    if (input.plan == "paid") {
        return if (usable && remaining > input.warnMs) ConnectStep.CONNECT else ConnectStep.REFRESH_PAID
    }
    if (input.quotaExceeded) {
        return ConnectStep.QUOTA_EXCEEDED
    }
    if (usable && remaining <= input.warnMs) {
        return ConnectStep.WARN_SOON
    }
    return if (usable) ConnectStep.CONNECT else ConnectStep.REFRESH_FREE
}

/** Ads are disabled across all tiers; no ad SDK should be initialized. */
fun mayInitializeAds(plan: String): Boolean = false

/**
 * Kill switch keeps the TUN up when the path drops.
 * The user disconnecting, or the token expiring, still tears it down.
 */
fun shouldTearDown(userDisconnect: Boolean, tokenExpired: Boolean, killSwitch: Boolean): Boolean {
    return userDisconnect || tokenExpired || !killSwitch
}

/**
 * Auto-connection server scoring weights.
 * Server load is weighted more heavily (70%) than network latency (30%).
 */
const val AUTO_LOAD_WEIGHT = 0.70
const val AUTO_LATENCY_WEIGHT = 0.30
const val AUTO_LATENCY_CEILING_MS = 300
const val AUTO_DEFAULT_UNMEASURED_PING_MS = 150

data class AutoServerCandidate<T>(
    val server: T,
    val id: String,
    val load: Int,
    val pingMs: Int?,
    val freeTier: Boolean,
)

/**
 * Computes an auto-selection score (lower is better) where server load (70% weight)
 * is prioritized over latency (30% weight, normalized against a 300ms ceiling).
 */
fun computeServerAutoScore(
    load: Int,
    pingMs: Int?,
): Double {
    val clampedLoad = load.coerceIn(0, 100).toDouble()
    val effectivePing = (pingMs ?: AUTO_DEFAULT_UNMEASURED_PING_MS)
        .coerceIn(0, AUTO_LATENCY_CEILING_MS)
        .toDouble()
    val normalizedPing = (effectivePing / AUTO_LATENCY_CEILING_MS.toDouble()) * 100.0
    return (clampedLoad * AUTO_LOAD_WEIGHT) + (normalizedPing * AUTO_LATENCY_WEIGHT)
}

/**
 * Selects the optimal server based on the weighted load + latency score (load prioritized).
 * For free-tier users, filters to free-tier servers first.
 */
fun <T> selectOptimalServer(
    candidates: List<AutoServerCandidate<T>>,
    plan: String = "free",
): T? {
    if (candidates.isEmpty()) return null
    val eligible = if (plan == "paid") {
        candidates
    } else {
        candidates.filter { it.freeTier }.ifEmpty { candidates }
    }
    return eligible.minWithOrNull(
        compareBy<AutoServerCandidate<T>> { computeServerAutoScore(it.load, it.pingMs) }
            .thenBy { it.load.coerceIn(0, 100) }
            .thenBy { it.pingMs ?: Int.MAX_VALUE }
            .thenBy { it.id },
    )?.server
}

