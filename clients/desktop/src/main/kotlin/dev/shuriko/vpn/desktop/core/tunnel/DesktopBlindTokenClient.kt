package dev.shuriko.vpn.desktop.core.tunnel

import dev.shuriko.vpn.connect.WgKeyPair
import dev.shuriko.vpn.desktop.app.model.DesktopFailureReason
import dev.shuriko.vpn.desktop.core.network.DesktopHttpClient
import dev.shuriko.vpn.desktop.core.network.DesktopHttpClient.Companion.extractJsonString
import dev.shuriko.vpn.desktop.core.storage.DesktopSettingsStore
import dev.shuriko.vpn.token.BlindToken
import java.security.SecureRandom
import java.util.Base64

/**
 * Executes the RSAPBSSA-SHA384-PSS blind-signature token ceremony against the control plane
 * and persists the unblinded access token + WireGuard X25519 key pair in [DesktopSettingsStore].
 */
class DesktopBlindTokenClient(
    private val http: DesktopHttpClient,
    private val settingsStore: DesktopSettingsStore,
) {
    fun obtainBlindToken(): DesktopFailureReason {
        val grantRes = http.post("/v1/tokens/grant", "{}")
        if (grantRes.status == 0) return DesktopFailureReason.CONTROL_UNREACHABLE
        if (grantRes.status == 402 || grantRes.body.contains("quota_exceeded", ignoreCase = true)) {
            return DesktopFailureReason.QUOTA_EXCEEDED
        }
        if (grantRes.status == 401) return DesktopFailureReason.TOKEN_EXPIRED
        if (grantRes.status != 200) return DesktopFailureReason.GENERIC

        val grantId = extractJsonString(grantRes.body, "grantId") ?: return DesktopFailureReason.GENERIC
        val infoB64 = extractJsonString(grantRes.body, "info") ?: return DesktopFailureReason.GENERIC
        val publicKeyPem = extractJsonString(grantRes.body, "publicKey")?.replace("\\n", "\n")
            ?: return DesktopFailureReason.GENERIC

        val infoBytes = Base64.getDecoder().decode(infoB64)
        val modulus = BlindToken.modulusFromPem(publicKeyPem)
        val message = ByteArray(32).also { SecureRandom().nextBytes(it) }
        val blinded = BlindToken.blind(modulus, message, infoBytes, randomTape())

        val signBody =
            """{"grantId":"$grantId","blindedMsg":"${Base64.getEncoder().encodeToString(blinded.blindedMsg)}"}"""
        val signRes = http.post("/v1/tokens/sign", signBody)
        if (signRes.status == 0) return DesktopFailureReason.CONTROL_UNREACHABLE
        if (signRes.status != 200) return DesktopFailureReason.GENERIC
        val blindSigB64 = extractJsonString(signRes.body, "blindSig") ?: return DesktopFailureReason.GENERIC
        val signature = BlindToken.finalize(modulus, Base64.getDecoder().decode(blindSigB64), blinded.inverse)

        val existingKey = settingsStore.wgPrivateKey
        val wgKeys = if (existingKey != null) WgKeyPair.fromPrivateKeyBase64(existingKey) else WgKeyPair.generate()

        val infoJsonText = runCatching { String(infoBytes, Charsets.UTF_8) }.getOrDefault("")
        val expSec = EXP_REGEX.find(infoJsonText)?.groupValues?.get(1)?.toLongOrNull()
        val expiresAtMs = expSec?.takeIf { it > 0L }?.let { it * 1000L }
        val tier = extractJsonString(infoJsonText, "tier")
        if (tier == "paid" || tier == "free") {
            settingsStore.plan = tier
        }

        settingsStore.saveCachedBlindToken(
            prepared = Base64.getEncoder().encodeToString(blinded.prepared),
            signature = Base64.getEncoder().encodeToString(signature),
            info = infoB64,
            wgPrivateKey = wgKeys.privateKeyBase64,
            expiresAtMs = expiresAtMs,
        )
        return DesktopFailureReason.NONE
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
