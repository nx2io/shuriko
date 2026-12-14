package dev.shuriko.vpn.core.network

import com.wireguard.crypto.Key
import com.wireguard.crypto.KeyPair
import dev.shuriko.vpn.connect.QuotaSnapshot
import dev.shuriko.vpn.connect.StripeBillingParser
import dev.shuriko.vpn.core.tunnel.ConnectionFailure
import dev.shuriko.vpn.core.tunnel.ConnectionFailureReason
import dev.shuriko.vpn.core.json.optJsonArray
import dev.shuriko.vpn.core.json.optString
import dev.shuriko.vpn.core.json.parseJsonObject
import dev.shuriko.vpn.core.json.reqLong
import dev.shuriko.vpn.core.json.reqString
import dev.shuriko.vpn.token.BlindToken
import dev.shuriko.vpn.token.BlindTokenTier
import dev.shuriko.vpn.token.UnusedBlindToken
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.security.SecureRandom
import java.util.Base64

data class HeldToken(
    var prepared: String?,
    var signature: String?,
    var info: String?,
    var wgPrivate: String?,
    var expiresAtMs: Long?,
) {
    fun replace(next: HeldToken) {
        prepared = next.prepared
        signature = next.signature
        info = next.info
        wgPrivate = next.wgPrivate
        expiresAtMs = next.expiresAtMs
    }
}

object BlindTokenClient {
    fun obtainToken(
        api: ControlApi,
        nonce: String?,
        existingKey: String?,
        onHeld: (HeldToken) -> Unit,
        recover: Boolean = false,
        onSessionExpired: () -> Boolean = { false },
        onQuotaExceeded: (QuotaSnapshot?) -> Unit = {},
    ): Boolean {
        AppCheckTokenProvider.refresh(api, forceRefresh = api.appCheck.isNullOrBlank())
        val grantBody = buildJsonObject {
            if (nonce != null) put("nonce", nonce)
            if (recover) put("recover", true)
        }.toString()
        var grantResponse = api.post("/v1/tokens/grant", grantBody)
        if (grantResponse.status == 401 && grantResponse.body.contains("app_check_required")) {
            AppCheckTokenProvider.refresh(api, forceRefresh = true)
            grantResponse = api.post("/v1/tokens/grant", grantBody)
        }
        if (grantResponse.status == 401 && !grantResponse.body.contains("app_check_required") && onSessionExpired()) {
            AppCheckTokenProvider.refresh(api, forceRefresh = api.appCheck.isNullOrBlank())
            grantResponse = api.post("/v1/tokens/grant", grantBody)
        }
        checkQuotaExceeded(grantResponse, onQuotaExceeded)
        var attempt = 1
        while (grantResponse.status != 200 && attempt < 3 && (grantResponse.status == 0 || grantResponse.status >= 500)) {
            Thread.sleep(600L * attempt)
            grantResponse = api.post("/v1/tokens/grant", grantBody)
            attempt++
        }
        checkQuotaExceeded(grantResponse, onQuotaExceeded)
        if (grantResponse.status != 200) return false

        val grant = parseJsonObject(grantResponse.body)
        val info = Base64.getDecoder().decode(grant.reqString("info"))
        val modulus = BlindToken.modulusFromPem(grant.reqString("publicKey"))
        val message = ByteArray(32).also { SecureRandom().nextBytes(it) }
        val blinded = BlindToken.blind(modulus, message, info, randomTape())
        val signBody = buildJsonObject {
            put("grantId", grant.reqString("grantId"))
            put("blindedMsg", Base64.getEncoder().encodeToString(blinded.blindedMsg))
        }.toString()

        var signResponse = api.post("/v1/tokens/sign", signBody)
        var signAttempt = 1
        while (signResponse.status != 200 && signAttempt < 3 && (signResponse.status == 0 || signResponse.status >= 500)) {
            Thread.sleep(500L * signAttempt)
            signResponse = api.post("/v1/tokens/sign", signBody)
            signAttempt++
        }
        if (signResponse.status != 200) return false

        val signature = BlindToken.finalize(
            modulus,
            Base64.getDecoder().decode(parseJsonObject(signResponse.body).reqString("blindSig")),
            blinded.inverse,
        )
        val expiresAt = parseJsonObject(String(info, Charsets.UTF_8)).reqLong("exp") * 1000
        // Generate a fresh ephemeral WireGuard keypair rather than reusing a static device key.
        val keys = KeyPair()
        onHeld(
            HeldToken(
                prepared = Base64.getEncoder().encodeToString(blinded.prepared),
                signature = Base64.getEncoder().encodeToString(signature),
                info = grant.reqString("info"),
                wgPrivate = keys.privateKey.toBase64(),
                expiresAtMs = expiresAt,
            ),
        )
        return true
    }

    /**
     * Mints [count] (1..6) blind-signed `v: 2` tokens in a single Stage 1 batch round-trip
     * (`POST /v1/tokens/grant` with `tokenVersion=2`, `count`, optional `tierHint` + `POST /v1/tokens/sign`
     * with `blindedMsgs`), returning unblinded [UnusedBlindToken] items ready for [SpareTokenPool].
     */
    fun obtainTokenBatch(
        api: ControlApi,
        count: Int = 3,
        tierHint: BlindTokenTier? = null,
        recover: Boolean = false,
        onSessionExpired: () -> Boolean = { false },
        onQuotaExceeded: (QuotaSnapshot?) -> Unit = {},
    ): List<UnusedBlindToken> {
        val clampedCount = count.coerceIn(1, BlindToken.MAX_BATCH_SIGN_COUNT)
        AppCheckTokenProvider.refresh(api, forceRefresh = api.appCheck.isNullOrBlank())
        val grantBody = buildJsonObject {
            put("tokenVersion", 2)
            put("count", clampedCount)
            if (tierHint == BlindTokenTier.FREE_16M || tierHint == BlindTokenTier.FREE_256M) {
                put("tierHint", tierHint.wireName)
            }
            if (recover) put("recover", true)
        }.toString()

        var grantResponse = api.post("/v1/tokens/grant", grantBody)
        if (grantResponse.status == 401 && grantResponse.body.contains("app_check_required")) {
            AppCheckTokenProvider.refresh(api, forceRefresh = true)
            grantResponse = api.post("/v1/tokens/grant", grantBody)
        }
        if (grantResponse.status == 401 && !grantResponse.body.contains("app_check_required") && onSessionExpired()) {
            AppCheckTokenProvider.refresh(api, forceRefresh = api.appCheck.isNullOrBlank())
            grantResponse = api.post("/v1/tokens/grant", grantBody)
        }
        checkQuotaExceeded(grantResponse, onQuotaExceeded)
        if (grantResponse.status != 200) return emptyList()

        val grant = parseJsonObject(grantResponse.body)
        val infoEncoded = grant.reqString("info")
        val infoBytes = Base64.getDecoder().decode(infoEncoded)
        val modulus = BlindToken.modulusFromPem(grant.reqString("publicKey"))
        val grantCount = runCatching {
            grant["count"]?.let { (it as? JsonPrimitive)?.content?.toIntOrNull() }
        }.getOrNull()?.coerceIn(1, clampedCount) ?: clampedCount

        val blindedItems = BlindToken.blindBatch(modulus, infoBytes, grantCount, SecureRandom())
        val signBody = buildJsonObject {
            put("grantId", grant.reqString("grantId"))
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

        val signResponse = api.post("/v1/tokens/sign", signBody)
        if (signResponse.status != 200) return emptyList()
        val signObj = parseJsonObject(signResponse.body)
        val blindSigsB64 = signObj.optJsonArray("blindSigs")
            ?.mapNotNull { (it as? JsonPrimitive)?.content }
            ?.takeIf { it.isNotEmpty() }
            ?: listOf(signObj.reqString("blindSig"))

        if (blindSigsB64.size != blindedItems.size) return emptyList()
        val finalized = BlindToken.finalizeBatch(
            modulus = modulus,
            blindSignatures = blindSigsB64.map { Base64.getDecoder().decode(it) },
            blindedItems = blindedItems,
        )
        val expiresAtMs = parseJsonObject(String(infoBytes, Charsets.UTF_8)).reqLong("exp") * 1000L
        return blindedItems.indices.map { i ->
            UnusedBlindToken(
                prepared = Base64.getEncoder().encodeToString(blindedItems[i].prepared),
                signature = Base64.getEncoder().encodeToString(finalized[i]),
                info = infoEncoded,
                expiresAtMs = expiresAtMs,
            )
        }
    }

    fun planFromHeldToken(info: String?): String {
        if (info == null) return "free"
        return runCatching {
            parseJsonObject(String(Base64.getDecoder().decode(info), Charsets.UTF_8)).optString("tier")
        }.getOrDefault("free").takeIf { it == "paid" } ?: "free"
    }

    private fun checkQuotaExceeded(
        response: ApiResult,
        onQuotaExceeded: (QuotaSnapshot?) -> Unit,
    ) {
        if (response.status == 403 && response.body.contains("quota_exceeded")) {
            val quota = StripeBillingParser.parseQuotaSnapshot(response.body)
            onQuotaExceeded(quota)
            throw ConnectionFailure(
                message = "Monthly 2 GB free data limit reached. Upgrade to Shuriko Pro for unlimited encrypted traffic.",
                reason = ConnectionFailureReason.QUOTA_EXCEEDED,
                shortHint = "2 GB free limit reached · upgrade to Pro",
            )
        }
    }

    private fun randomTape(): Iterator<ByteArray> = iterator {
        val random = SecureRandom()
        yield(ByteArray(32).also { random.nextBytes(it) })
        yield(ByteArray(48).also { random.nextBytes(it) })
        while (true) yield(ByteArray(256).also { random.nextBytes(it) })
    }
}
