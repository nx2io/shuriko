// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 KYRAZO LLC and contributors
// Additional terms under AGPL section 7 apply. See ADDITIONAL_TERMS.md.
package dev.shuriko.vpn.token

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import java.math.BigInteger
import java.security.KeyFactory
import java.security.MessageDigest
import java.security.SecureRandom
import java.security.interfaces.RSAPublicKey
import java.security.spec.X509EncodedKeySpec
import java.util.Base64
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * Client half of RSAPBSSA-SHA384-PSS-Randomized.
 * The server signs with @cloudflare/blindrsa-ts. This file only prepares, blinds, and finalizes.
 * Zero third-party dependencies (portable across Android, Windows, Linux, and KMP targets).
 */
object BlindToken {
    fun modulusFromPem(pem: String): BigInteger {
        val base64Body = pem
            .lineSequence()
            .map { it.trim() }
            .filter { it.isNotEmpty() && !it.startsWith("-----") }
            .joinToString("")
        val der = Base64.getDecoder().decode(base64Body)
        return runCatching {
            val key = KeyFactory.getInstance("RSA").generatePublic(X509EncodedKeySpec(der)) as RSAPublicKey
            key.modulus
        }.getOrElse {
            parseSpkiRsaModulus(der)
        }
    }

    fun blind(modulus: BigInteger, message: ByteArray, info: ByteArray, tape: Iterator<ByteArray>): Blinded {
        require(message.size == 32) { "message must be 32 bytes" }
        val prefix = tape.next()
        require(prefix.size == 32) { "prepare tape must be 32 bytes" }
        val prepared = prefix + message
        val salt = tape.next()
        require(salt.size == 48) { "salt must be 48 bytes" }
        val encoded = emsaPssEncode(messagePrime(info, prepared), modulus.bitLength() - 1, salt)
        val representative = BigInteger(1, encoded)
        if (representative.gcd(modulus) != BigInteger.ONE) {
            error("invalid input")
        }
        val width = (modulus.bitLength() + 7) / 8
        var blinding: BigInteger
        while (true) {
            val candidate = tape.next()
            require(candidate.size == width) { "blinding integer must be $width bytes" }
            blinding = BigInteger(1, candidate)
            if (blinding.signum() > 0 && blinding < modulus) {
                break
            }
        }
        val inverse = blinding.modInverse(modulus)
        val exponent = deriveExponent(modulus, info)
        val hidden = representative.multiply(blinding.modPow(exponent, modulus)).mod(modulus)
        return Blinded(prepared, i2osp(hidden, width), i2osp(inverse, width))
    }

    fun finalize(modulus: BigInteger, blindSignature: ByteArray, inverse: ByteArray): ByteArray {
        val width = (modulus.bitLength() + 7) / 8
        require(blindSignature.size == width && inverse.size == width) { "unexpected input size" }
        val signature = BigInteger(1, blindSignature).multiply(BigInteger(1, inverse)).mod(modulus)
        return i2osp(signature, width)
    }

    /**
     * Blinds [count] (1..6) fresh random 32-byte messages under the same [info] for
     * Stage 1 batch signing (`POST /v1/tokens/grant` + `POST /v1/tokens/sign` with `blindedMsgs`).
     */
    fun blindBatch(
        modulus: BigInteger,
        info: ByteArray,
        count: Int,
        random: SecureRandom = SecureRandom(),
    ): List<Blinded> {
        require(count in 1..MAX_BATCH_SIGN_COUNT) { "batch count must be in 1..$MAX_BATCH_SIGN_COUNT" }
        val width = (modulus.bitLength() + 7) / 8
        return List(count) {
            val msg = ByteArray(32).also { random.nextBytes(it) }
            val tape = object : Iterator<ByteArray> {
                private var step = 0
                override fun hasNext(): Boolean = true
                override fun next(): ByteArray {
                    val size = when (step++) {
                        0 -> 32
                        1 -> 48
                        else -> width
                    }
                    return ByteArray(size).also { random.nextBytes(it) }
                }
            }
            blind(modulus, msg, info, tape)
        }
    }

    fun finalizeBatch(
        modulus: BigInteger,
        blindSignatures: List<ByteArray>,
        blindedItems: List<Blinded>,
    ): List<ByteArray> {
        require(blindSignatures.size == blindedItems.size) { "blind signature count mismatch" }
        return blindSignatures.indices.map { i ->
            finalize(modulus, blindSignatures[i], blindedItems[i].inverse)
        }
    }

    const val MAX_BATCH_SIGN_COUNT = 6
}

enum class BlindTokenTier(val wireName: String, val maxSessionBytes: Long?) {
    FREE_V1("free", 2L * 1024L * 1024L * 1024L),
    FREE_16M("free_16m", 16L * 1024L * 1024L),
    FREE_256M("free_256m", 256L * 1024L * 1024L),
    PAID("paid", null),
    ;

    val isFree: Boolean get() = this != PAID

    companion object {
        fun fromWireName(value: String?): BlindTokenTier? =
            entries.firstOrNull { it.wireName == value }
    }
}

data class TokenInfoMetadata(
    val version: Int,
    val expSeconds: Long,
    val kid: String,
    val tier: BlindTokenTier,
) {
    val expiresAtMs: Long get() = expSeconds * 1000L
}

/**
 * Parses a base64-encoded (or raw JSON) Stage 1 `info` payload (`v: 1` or `v: 2`)
 * without logging or retaining sensitive token material.
 */
fun parseTokenInfoMetadata(infoBase64OrJson: String): TokenInfoMetadata? {
    val trimmed = infoBase64OrJson.trim()
    if (trimmed.isEmpty()) return null
    val jsonText = if (trimmed.startsWith("{")) {
        trimmed
    } else {
        runCatching {
            String(Base64.getDecoder().decode(trimmed), Charsets.UTF_8)
        }.getOrElse {
            runCatching {
                String(Base64.getUrlDecoder().decode(trimmed), Charsets.UTF_8)
            }.getOrNull() ?: return null
        }
    }
    return runCatching {
        val obj = Json.parseToJsonElement(jsonText).jsonObject
        val v = obj["v"]?.jsonPrimitive?.intOrNull ?: return null
        val exp = obj["exp"]?.jsonPrimitive?.longOrNull ?: return null
        val kid = obj["kid"]?.jsonPrimitive?.content ?: return null
        val tier = BlindTokenTier.fromWireName(obj["tier"]?.jsonPrimitive?.content) ?: return null
        if (v != 1 && v != 2) return null
        TokenInfoMetadata(version = v, expSeconds = exp, kid = kid, tier = tier)
    }.getOrNull()
}

/**
 * Encodes a canonical `v: 2` token info byte array matching `@vpn/token` `encodeInfo`.
 */
fun encodeCanonicalInfoV2(expSeconds: Long, kid: String, tier: BlindTokenTier): ByteArray {
    require(tier != BlindTokenTier.FREE_V1) { "v2 token info requires free_16m, free_256m, or paid" }
    return """{"exp":$expSeconds,"kid":"$kid","tier":"${tier.wireName}","v":2}""".toByteArray(Charsets.UTF_8)
}

/**
 * Pure-Kotlin ASN.1 DER SubjectPublicKeyInfo parser for RSA public modulus (portable to Kotlin/Native).
 */
internal fun parseSpkiRsaModulus(der: ByteArray): BigInteger {
    var idx = 0
    fun readLength(): Int {
        val first = der[idx++].toInt() and 0xff
        if (first and 0x80 == 0) return first
        val count = first and 0x7f
        var len = 0
        repeat(count) {
            len = (len shl 8) or (der[idx++].toInt() and 0xff)
        }
        return len
    }
    require(der[idx++].toInt() == 0x30) { "Expected outer SEQUENCE" }
    readLength()
    require(der[idx++].toInt() == 0x30) { "Expected AlgorithmIdentifier SEQUENCE" }
    val algLen = readLength()
    idx += algLen
    require(der[idx++].toInt() == 0x03) { "Expected subjectPublicKey BIT STRING" }
    readLength()
    val unusedBits = der[idx++].toInt()
    require(unusedBits == 0) { "Unexpected unused bits in BIT STRING" }
    require(der[idx++].toInt() == 0x30) { "Expected RSAPublicKey SEQUENCE" }
    readLength()
    require(der[idx++].toInt() == 0x02) { "Expected modulus INTEGER" }
    val modLen = readLength()
    val modulusBytes = der.copyOfRange(idx, idx + modLen)
    return BigInteger(1, modulusBytes)
}

data class Blinded(val prepared: ByteArray, val blindedMsg: ByteArray, val inverse: ByteArray)

fun messagePrime(info: ByteArray, prepared: ByteArray): ByteArray {
    val length = byteArrayOf(
        (info.size shr 24).toByte(),
        (info.size shr 16).toByte(),
        (info.size shr 8).toByte(),
        info.size.toByte(),
    )
    return "msg".toByteArray(Charsets.US_ASCII) + length + info + prepared
}

fun deriveExponent(modulus: BigInteger, info: ByteArray): BigInteger {
    val modulusLen = modulus.bitLength() shr 3
    val lambdaLen = modulus.bitLength() shr 4
    val input = "key".toByteArray(Charsets.US_ASCII) + info + byteArrayOf(0)
    val expanded = hkdfSha384(input, i2osp(modulus, modulusLen), "PBRSA".toByteArray(Charsets.US_ASCII), lambdaLen + 16)
    expanded[0] = (expanded[0].toInt() and 0x3f).toByte()
    expanded[lambdaLen - 1] = (expanded[lambdaLen - 1].toInt() or 0x01).toByte()
    return BigInteger(1, expanded.copyOf(lambdaLen))
}

fun emsaPssEncode(message: ByteArray, emBits: Int, salt: ByteArray): ByteArray {
    val hashLen = 48
    val emLen = (emBits + 7) / 8
    require(emLen >= hashLen + salt.size + 2) { "encoding error" }
    val messageHash = sha384(message)
    val prime = ByteArray(8) + messageHash + salt
    val hashed = sha384(prime)
    val db = ByteArray(emLen - salt.size - hashLen - 2) + byteArrayOf(0x01) + salt
    val masked = xor(db, mgf1(hashed, emLen - hashLen - 1))
    val unused = 8 * emLen - emBits
    masked[0] = (masked[0].toInt() and (0xff shr unused)).toByte()
    return masked + hashed + byteArrayOf(0xbc.toByte())
}

fun sha384(data: ByteArray): ByteArray =
    MessageDigest.getInstance("SHA-384").digest(data)

fun hmacSha384(key: ByteArray, data: ByteArray): ByteArray {
    val mac = Mac.getInstance("HmacSHA384")
    mac.init(SecretKeySpec(key, "HmacSHA384"))
    return mac.doFinal(data)
}

fun mgf1(seed: ByteArray, length: Int): ByteArray {
    val out = ByteArray(length)
    var offset = 0
    var counter = 0
    while (offset < length) {
        val block = sha384(seed + i2osp(counter.toBigInteger(), 4))
        val take = minOf(block.size, length - offset)
        block.copyInto(out, offset, 0, take)
        offset += take
        counter++
    }
    return out
}

fun hkdfSha384(input: ByteArray, salt: ByteArray, info: ByteArray, length: Int): ByteArray {
    val prk = hmacSha384(salt, input)
    val hashLen = prk.size
    val out = ByteArray(length)
    var previous = ByteArray(0)
    var offset = 0
    var counter = 1
    while (offset < length) {
        val mac = Mac.getInstance("HmacSHA384")
        mac.init(SecretKeySpec(prk, "HmacSHA384"))
        mac.update(previous)
        mac.update(info)
        mac.update(counter.toByte())
        previous = mac.doFinal()
        val take = minOf(hashLen, length - offset)
        previous.copyInto(out, offset, 0, take)
        offset += take
        counter++
    }
    return out
}

fun i2osp(value: BigInteger, length: Int): ByteArray {
    val raw = value.toByteArray()
    if (raw.size == length) {
        return raw
    }
    if (raw.size == length + 1 && raw[0] == 0.toByte()) {
        return raw.copyOfRange(1, raw.size)
    }
    if (raw.size < length) {
        val out = ByteArray(length)
        raw.copyInto(out, length - raw.size)
        return out
    }
    error("integer does not fit in $length bytes")
}

fun xor(left: ByteArray, right: ByteArray): ByteArray {
    require(left.size == right.size)
    return ByteArray(left.size) { index -> (left[index].toInt() xor right[index].toInt()).toByte() }
}
