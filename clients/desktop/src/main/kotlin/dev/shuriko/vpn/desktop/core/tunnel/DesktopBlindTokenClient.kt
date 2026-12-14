package dev.shuriko.vpn.desktop.core.tunnel

import dev.shuriko.vpn.connect.WgKeyPair
import dev.shuriko.vpn.desktop.app.model.DesktopFailureReason
import dev.shuriko.vpn.desktop.core.network.DesktopHttpClient
import dev.shuriko.vpn.desktop.core.network.DesktopHttpClient.Companion.extractJsonString
import dev.shuriko.vpn.desktop.core.storage.DesktopSettingsStore
import dev.shuriko.vpn.token.BlindToken
import dev.shuriko.vpn.token.BlindTokenTier
import dev.shuriko.vpn.token.UnusedBlindToken
import dev.shuriko.vpn.token.parseTokenInfoMetadata
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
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
        if (tier == "paid") {
            settingsStore.plan = "paid"
        } else if (tier == "free" || tier == "free_16m" || tier == "free_256m") {
            settingsStore.plan = "free"
        }

        val token = UnusedBlindToken(
            prepared = Base64.getEncoder().encodeToString(blinded.prepared),
            signature = Base64.getEncoder().encodeToString(signature),
            info = infoB64,
            expiresAtMs = expiresAtMs,
        )
        return DesktopFailureReason.NONE to token
    }

    /**
     * Mints [count] (1..6) blind-signed `v: 2` tokens in one Stage 1 batch round-trip
     * (`tokenVersion=2`, optional `tierHint`, `blindedMsgs` -> `blindSigs`).
     */
    fun obtainUnusedTokenBatch(
        count: Int = 3,
        tierHint: BlindTokenTier? = null,
        pinnedIpMode: Boolean = false,
    ): Pair<DesktopFailureReason, List<UnusedBlindToken>> {
        val clampedCount = count.coerceIn(1, BlindToken.MAX_BATCH_SIGN_COUNT)
        val grantBody = buildJsonObject {
            put("tokenVersion", 2)
            put("count", clampedCount)
            if (tierHint == BlindTokenTier.FREE_16M || tierHint == BlindTokenTier.FREE_256M) {
                put("tierHint", tierHint.wireName)
            }
        }.toString()
        val grantRes = http.post("/v1/tokens/grant", grantBody, pinnedIpMode = pinnedIpMode)
        if (grantRes.status == 0) return DesktopFailureReason.CONTROL_UNREACHABLE to emptyList()
        if (grantRes.status == 402 || grantRes.body.contains("quota_exceeded", ignoreCase = true)) {
            return DesktopFailureReason.QUOTA_EXCEEDED to emptyList()
        }
        if (grantRes.status == 401) return DesktopFailureReason.TOKEN_EXPIRED to emptyList()
        if (grantRes.status != 200) return DesktopFailureReason.GENERIC to emptyList()

        val grantObj = runCatching { Json.parseToJsonElement(grantRes.body).jsonObject }.getOrNull()
            ?: return DesktopFailureReason.GENERIC to emptyList()
        val grantId = grantObj["grantId"]?.jsonPrimitive?.contentOrNull
            ?: return DesktopFailureReason.GENERIC to emptyList()
        val infoB64 = grantObj["info"]?.jsonPrimitive?.contentOrNull
            ?: return DesktopFailureReason.GENERIC to emptyList()
        val publicKeyPem = grantObj["publicKey"]?.jsonPrimitive?.contentOrNull?.replace("\\n", "\n")
            ?: return DesktopFailureReason.GENERIC to emptyList()
        val grantCount = grantObj["count"]?.jsonPrimitive?.intOrNull?.coerceIn(1, clampedCount) ?: clampedCount

        val infoBytes = Base64.getDecoder().decode(infoB64)
        val modulus = BlindToken.modulusFromPem(publicKeyPem)
        val blindedItems = BlindToken.blindBatch(modulus, infoBytes, grantCount, SecureRandom())

        val signBody = buildJsonObject {
            put("grantId", grantId)
            if (blindedItems.size == 1) {
                put("blindedMsg", Base64.getEncoder().encodeToString(blindedItems[0].blindedMsg))
            } else {
                put(
                    "blindedMsgs",
                    buildJsonArray {
                        blindedItems.forEach {
                            add(JsonPrimitive(Base64.getEncoder().encodeToString(it.blindedMsg)))
                        }
                    },
                )
            }
        }.toString()

        val signRes = http.post("/v1/tokens/sign", signBody, pinnedIpMode = pinnedIpMode)
        if (signRes.status == 0) return DesktopFailureReason.CONTROL_UNREACHABLE to emptyList()
        if (signRes.status != 200) return DesktopFailureReason.GENERIC to emptyList()

        val signObj = runCatching { Json.parseToJsonElement(signRes.body).jsonObject }.getOrNull()
            ?: return DesktopFailureReason.GENERIC to emptyList()
        val blindSigsB64 = runCatching {
            signObj["blindSigs"]?.jsonArray?.mapNotNull { it.jsonPrimitive.contentOrNull }
        }.getOrNull()?.takeIf { it.isNotEmpty() }
            ?: listOfNotNull(signObj["blindSig"]?.jsonPrimitive?.contentOrNull)
        if (blindSigsB64.size != blindedItems.size) return DesktopFailureReason.GENERIC to emptyList()

        val finalized = BlindToken.finalizeBatch(
            modulus = modulus,
            blindSignatures = blindSigsB64.map { Base64.getDecoder().decode(it) },
            blindedItems = blindedItems,
        )
        val meta = parseTokenInfoMetadata(infoB64)
        if (meta != null) {
            settingsStore.plan = if (meta.tier == BlindTokenTier.PAID) "paid" else "free"
        }
        val expiresAtMs = meta?.expiresAtMs ?: 0L
        val tokens = blindedItems.indices.map { i ->
            UnusedBlindToken(
                prepared = Base64.getEncoder().encodeToString(blindedItems[i].prepared),
                signature = Base64.getEncoder().encodeToString(finalized[i]),
                info = infoB64,
                expiresAtMs = expiresAtMs,
            )
        }
        return DesktopFailureReason.NONE to tokens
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
