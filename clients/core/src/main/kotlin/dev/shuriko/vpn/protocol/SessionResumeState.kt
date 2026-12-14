package dev.shuriko.vpn.protocol

import dev.shuriko.vpn.token.BlindTokenTier

/**
 * Tracks the active or recently-active node session so same-node reconnects and
 * `Auto` protocol fallbacks call `POST /v1/session/resume` (0 extra blind tokens)
 * within the 30-minute idle window and 6-hour free / 24-hour paid hard cap.
 *
 * Ephemeral secrets (`sessionSecret`, `wgPrivateKey`) must never be logged.
 */
data class SessionResumeState(
    val nodeId: String,
    val agentUrl: String,
    val sessionSecret: String,
    val activeProtocol: VpnProtocol,
    val tier: BlindTokenTier,
    val createdAtMs: Long,
    val lastActiveAtMs: Long,
    val expiresAtMs: Long,
    val wgPrivateKey: String? = null,
    val wgPublicKey: String? = null,
    val transferredBytes: Long = 0L,
) {
    /**
     * Returns true when this session can be resumed (or switched to another protocol)
     * on [targetNodeId] without spending a second blind token.
     */
    fun canResumeOn(
        targetNodeId: String,
        nowMs: Long,
        idleWindowMs: Long = DEFAULT_IDLE_RESUME_WINDOW_MS,
        minRemainingMs: Long = DEFAULT_MIN_REMAINING_MS,
    ): Boolean {
        if (nodeId != targetNodeId) return false
        if (sessionSecret.isBlank()) return false
        if ((expiresAtMs - nowMs) <= minRemainingMs) return false
        val maxTtlMs = if (tier == BlindTokenTier.PAID) PAID_HARD_CAP_MS else FREE_HARD_CAP_MS
        if ((nowMs - createdAtMs) >= maxTtlMs) return false
        if ((nowMs - lastActiveAtMs) > idleWindowMs) return false
        return true
    }

    /**
     * Returns true when a `free_16m` starter session has consumed >= 75% of its 16 MiB
     * budget and the client should seamlessly upgrade to a `free_256m` token on the next
     * rollover instead of hitting the hard cut.
     */
    fun shouldUpgradeTo256m(): Boolean =
        tier == BlindTokenTier.FREE_16M && transferredBytes >= FREE_16M_UPGRADE_THRESHOLD_BYTES

    fun withActivity(
        nowMs: Long,
        protocol: VpnProtocol = activeProtocol,
        transferredBytes: Long = this.transferredBytes,
        expiresAtMs: Long = this.expiresAtMs,
    ): SessionResumeState = copy(
        activeProtocol = protocol,
        lastActiveAtMs = nowMs,
        transferredBytes = transferredBytes,
        expiresAtMs = expiresAtMs,
    )

    companion object {
        const val DEFAULT_IDLE_RESUME_WINDOW_MS: Long = 30L * 60L * 1000L
        const val FREE_HARD_CAP_MS: Long = 6L * 60L * 60L * 1000L
        const val PAID_HARD_CAP_MS: Long = 24L * 60L * 60L * 1000L
        const val DEFAULT_MIN_REMAINING_MS: Long = 30_000L
        const val FREE_16M_UPGRADE_THRESHOLD_BYTES: Long = 12L * 1024L * 1024L
    }
}
