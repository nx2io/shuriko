package dev.shuriko.vpn.core.network

import com.wireguard.crypto.Key
import com.wireguard.crypto.KeyPair
import dev.shuriko.vpn.connect.QuotaSnapshot
import dev.shuriko.vpn.connect.StripeBillingParser
import dev.shuriko.vpn.token.BlindToken
import dev.shuriko.vpn.core.tunnel.ConnectionFailure
import dev.shuriko.vpn.core.tunnel.ConnectionFailureReason
import dev.shuriko.vpn.core.json.optString
import dev.shuriko.vpn.core.json.parseJsonObject
import dev.shuriko.vpn.core.json.reqLong
import dev.shuriko.vpn.core.json.reqString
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
