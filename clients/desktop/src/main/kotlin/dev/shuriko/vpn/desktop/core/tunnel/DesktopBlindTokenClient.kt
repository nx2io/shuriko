package dev.shuriko.vpn.desktop.core.tunnel

import dev.shuriko.vpn.connect.WgKeyPair
import dev.shuriko.vpn.desktop.app.model.DesktopFailureReason
import dev.shuriko.vpn.desktop.core.network.DesktopHttpClient
import dev.shuriko.vpn.desktop.core.network.DesktopHttpClient.Companion.extractJsonString
import dev.shuriko.vpn.desktop.core.storage.DesktopSettingsStore
import dev.shuriko.vpn.token.BlindToken
import dev.shuriko.vpn.token.UnusedBlindToken
import java.security.SecureRandom
import java.util.Base64

/**
 * Executes the RSAPBSSA-SHA384-PSS blind-signature token ceremony against the control plane.
 * Always generates a fresh ephemeral WireGuard X25519 key pair rather than reusing a static key,
 * and supports `pinnedIpMode` for zero-DNS token recovery under an armed OS kill switch.
 */
class DesktopBlindTokenClient(
    private val http: DesktopHttpClient,
    private val settingsStore: DesktopSettingsStore,
) {
    fun obtainBlindToken(pinnedIpMode: Boolean = false): DesktopFailureReason {
        val (reason, token) = obtainUnusedToken(pinnedIpMode = pinnedIpMode)
        if (reason != DesktopFailureReason.NONE || token == null) return reason
        val wgKeys = WgKeyPair.generate()
        settingsStore.saveCachedBlindToken(
            prepared = token.prepared,
            signature = token.signature,
            info = token.info,
            wgPrivateKey = wgKeys.privateKeyBase64,
            expiresAtMs = token.expiresAtMs,
        )
        return DesktopFailureReason.NONE
    }

    fun obtainUnusedToken(pinnedIpMode: Boolean = false): Pair<DesktopFailureReason, UnusedBlindToken?> {
        val grantRes = http.post("/v1/tokens/grant", "{}", pinnedIpMode = pinnedIpMode)
        if (grantRes.status == 0) return DesktopFailureReason.CONTROL_UNREACHABLE to null
        if (grantRes.status == 402 || grantRes.body.contains("quota_exceeded", ignoreCase = true)) {
            return DesktopFailureReason.QUOTA_EXCEEDED to null
        }
        if (grantRes.status == 401) return DesktopFailureReason.TOKEN_EXPIRED to null
        if (grantRes.status != 200) return DesktopFailureReason.GENERIC to null

        val grantId = extractJsonString(grantRes.body, "grantId") ?: return DesktopFailureReason.GENERIC to null
        val infoB64 = extractJsonString(grantRes.body, "info") ?: return DesktopFailureReason.GENERIC to null
        val publicKeyPem = extractJsonString(grantRes.body, "publicKey")?.replace("\\n", "\n")
            ?: return DesktopFailureReason.GENERIC to null

        val infoBytes = Base64.getDecoder().decode(infoB64)
        val modulus = BlindToken.modulusFromPem(publicKeyPem)
        val message = ByteArray(32).also { SecureRandom().nextBytes(it) }
        val blinded = BlindToken.blind(modulus, message, infoBytes, randomTape())

        val signBody =
            """{"grantId":"$grantId","blindedMsg":"${Base64.getEncoder().encodeToString(blinded.blindedMsg)}"}"""
        val signRes = http.post("/v1/tokens/sign", signBody, pinnedIpMode = pinnedIpMode)
        if (signRes.status == 0) return DesktopFailureReason.CONTROL_UNREACHABLE to null
        if (signRes.status != 200) return DesktopFailureReason.GENERIC to null
        val blindSigB64 = extractJsonString(signRes.body, "blindSig") ?: return DesktopFailureReason.GENERIC to null
        val signature = BlindToken.finalize(modulus, Base64.getDecoder().decode(blindSigB64), blinded.inverse)

        val infoJsonText = runCatching { String(infoBytes, Charsets.UTF_8) }.getOrDefault("")
        val expSec = EXP_REGEX.find(infoJsonText)?.groupValues?.get(1)?.toLongOrNull()
        val expiresAtMs = expSec?.takeIf { it > 0L }?.let { it * 1000L } ?: 0L
        val tier = extractJsonString(infoJsonText, "tier")
        if (tier == "paid" || tier == "free") {
            settingsStore.plan = tier
        }

        val token = UnusedBlindToken(
            prepared = Base64.getEncoder().encodeToString(blinded.prepared),
            signature = Base64.getEncoder().encodeToString(signature),
            info = infoB64,
            expiresAtMs = expiresAtMs,
        )
        return DesktopFailureReason.NONE to token
    }

    private fun randomTape(): Iterator<ByteArray> = iterator {
        val random = SecureRandom()
        yield(ByteArray(32).also { random.nextBytes(it) })
        yield(ByteArray(48).also { random.nextBytes(it) })
        while (true) yield(ByteArray(256).also { random.nextBytes(it) })
    }

    private companion object {
        val EXP_REGEX = Regex(""""exp"\s*:\s*([0-9]+)""")
    }
}
