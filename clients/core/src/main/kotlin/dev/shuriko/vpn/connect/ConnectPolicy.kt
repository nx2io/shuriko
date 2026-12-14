package dev.shuriko.vpn.connect

import dev.shuriko.vpn.protocol.AutoProtocolSelector
import dev.shuriko.vpn.protocol.ProtocolPreference
import dev.shuriko.vpn.protocol.SessionResumeState
import dev.shuriko.vpn.protocol.VpnProtocol
import dev.shuriko.vpn.token.BlindTokenTier
import dev.shuriko.vpn.token.SpareTokenPool
import dev.shuriko.vpn.token.UnusedBlindToken

const val DEFAULT_SESSION_SECONDS = 6L * 60L * 60L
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

enum class SessionActionKind {
    /** Reuse active node session via `POST /v1/session/resume` (0 extra blind tokens). */
    RESUME_SAME_NODE,

    /** Spend 1 blind token from the local spare pool via `POST /v1/session`. */
    OPEN_WITH_SPARE_TOKEN,

    /** No resumable session and no valid spare token: mint fresh token(s) under control-plane recovery. */
    MINT_FRESH_TOKEN,
}

data class SessionActionPlan(
    val kind: SessionActionKind,
    val attemptOrder: List<VpnProtocol>,
    val preferredTier: BlindTokenTier,
    val spareToken: UnusedBlindToken? = null,
)

/**
 * Unified Stage 3 connect / reconnect / protocol-fallback policy:
 * 1. Computes healthy protocol attempt order (`AutoProtocolSelector`).
 * 2. If a valid [resumeState] exists for [targetNodeId] (within 30m idle / 6h free / 24h paid cap)
 *    and does not require a `free_16m` -> `free_256m` quota upgrade, chooses `RESUME_SAME_NODE`
 *    (0 extra blind tokens — including when falling back across WG -> Hysteria 2 -> VLESS!).
 * 3. Otherwise pops 1 valid spare token from [sparePool] (`OPEN_WITH_SPARE_TOKEN`), preferring
 *    `free_256m` on upgrade, `free_16m` for fresh free sessions, or `paid` for Pro.
 * 4. If all spare tokens are missing or expired, returns `MINT_FRESH_TOKEN`.
 */
fun planSessionAction(
    targetNodeId: String,
    plan: String,
    preference: ProtocolPreference,
    healthyProtocols: Set<VpnProtocol>,
    cachedFastest: VpnProtocol?,
    resumeState: SessionResumeState?,
    sparePool: SpareTokenPool,
    nowMs: Long = System.currentTimeMillis(),
): SessionActionPlan {
    val attempts = AutoProtocolSelector.buildAttemptOrder(
        preference = preference,
        healthyProtocols = healthyProtocols,
        cachedFastest = cachedFastest,
    )
    val preferredTier = when {
        plan == "paid" -> BlindTokenTier.PAID
        resumeState?.shouldUpgradeTo256m() == true -> BlindTokenTier.FREE_256M
        else -> BlindTokenTier.FREE_16M
    }

    if (
        resumeState != null &&
        !resumeState.shouldUpgradeTo256m() &&
        resumeState.canResumeOn(targetNodeId = targetNodeId, nowMs = nowMs)
    ) {
        return SessionActionPlan(
            kind = SessionActionKind.RESUME_SAME_NODE,
            attemptOrder = attempts,
            preferredTier = resumeState.tier,
        )
    }

    val spare = sparePool.popValidForTier(
        preferredTier = preferredTier,
        nowMs = nowMs,
        fallbackToAny = true,
    )
    return if (spare != null) {
        SessionActionPlan(
            kind = SessionActionKind.OPEN_WITH_SPARE_TOKEN,
            attemptOrder = attempts,
            preferredTier = spare.tier ?: preferredTier,
            spareToken = spare,
        )
    } else {
        SessionActionPlan(
            kind = SessionActionKind.MINT_FRESH_TOKEN,
            attemptOrder = attempts,
            preferredTier = preferredTier,
        )
    }
}

