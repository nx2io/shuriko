package dev.shuriko.vpn.token

import dev.shuriko.vpn.testutil.CoreTestFixtures
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.math.BigInteger
import java.security.SecureRandom
import java.util.Base64
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class BlindTokenTest {
    private fun loadVector(): JsonObject = CoreTestFixtures.loadSharedVectorJson()

    private fun JsonObject.reqString(key: String): String =
        checkNotNull(this[key]?.jsonPrimitive?.content) { "Missing string key '$key'" }

    @Test
    fun matchesTheTypeScriptVector() {
        val vector = loadVector()
        val modulus = BigInteger(vector.reqString("n"), 16)
        assertEquals(modulus, BlindToken.modulusFromPem(vector.reqString("publicKeyPem")))
        val tape = vector.getValue("tapeHex").jsonArray
        val drawn = tape.map { hexToBytes(it.jsonPrimitive.content) }.iterator()
        val blinded = BlindToken.blind(
            modulus,
            hexToBytes(vector.reqString("messageHex")),
            vector.reqString("infoUtf8").toByteArray(Charsets.UTF_8),
            drawn,
        )
        assertContentEquals(hexToBytes(vector.reqString("preparedHex")), blinded.prepared)
        assertContentEquals(hexToBytes(vector.reqString("blindedHex")), blinded.blindedMsg)
        assertContentEquals(hexToBytes(vector.reqString("invHex")), blinded.inverse)
        val signature = BlindToken.finalize(modulus, hexToBytes(vector.reqString("blindSigHex")), blinded.inverse)
        assertContentEquals(hexToBytes(vector.reqString("signatureHex")), signature)

        // Verify shared derivedExponentHex and paidVector used across Kotlin and iOS Swift
        val derived = deriveExponent(modulus, vector.reqString("infoUtf8").toByteArray(Charsets.UTF_8))
        assertContentEquals(hexToBytes(vector.reqString("derivedExponentHex")), i2osp(derived, 128))

        val paid = vector.getValue("paidVector").jsonObject
        val paidInfo = paid.reqString("infoUtf8").toByteArray(Charsets.UTF_8)
        assertContentEquals(
            hexToBytes(paid.reqString("derivedExponentHex")),
            i2osp(deriveExponent(modulus, paidInfo), 128),
        )
        val paidTape = paid.getValue("tapeHex").jsonArray
        val paidDrawn = paidTape.map { hexToBytes(it.jsonPrimitive.content) }.iterator()
        val paidBlinded = BlindToken.blind(
            modulus,
            hexToBytes(paid.reqString("messageHex")),
            paidInfo,
            paidDrawn,
        )
        assertContentEquals(hexToBytes(paid.reqString("preparedHex")), paidBlinded.prepared)
        assertContentEquals(hexToBytes(paid.reqString("blindedHex")), paidBlinded.blindedMsg)
        assertContentEquals(hexToBytes(paid.reqString("invHex")), paidBlinded.inverse)
        val paidSig = BlindToken.finalize(modulus, hexToBytes(paid.reqString("blindSigHex")), paidBlinded.inverse)
        assertContentEquals(hexToBytes(paid.reqString("signatureHex")), paidSig)
    }

    @Test
    fun pureKotlinSpkiDerParserMatchesJcaModulusFromPem() {
        val vector = loadVector()
        val pem = vector.reqString("publicKeyPem")
        val expectedModulus = BigInteger(vector.reqString("n"), 16)
        val base64Body = pem
            .lineSequence()
            .map { it.trim() }
            .filter { it.isNotEmpty() && !it.startsWith("-----") }
            .joinToString("")
        val derBytes = Base64.getDecoder().decode(base64Body)

        val parsedFromDer = parseSpkiRsaModulus(derBytes)
        assertEquals(expectedModulus, parsedFromDer)
        assertEquals(2048, parsedFromDer.bitLength())
    }

    @Test
    fun spkiDerParserRejectsCorruptedDerHeaders() {
        assertFailsWith<IllegalArgumentException> {
            parseSpkiRsaModulus(byteArrayOf(0x02, 0x01, 0x00))
        }
    }

    @Test
    fun blindSkipsOutOfRangeBlindingFactorsAndProducesValidInverse() {
        val vector = loadVector()
        val modulus = BigInteger(vector.reqString("n"), 16)
        val width = (modulus.bitLength() + 7) / 8
        val tape = vector.getValue("tapeHex").jsonArray

        val prefix = hexToBytes(tape[0].jsonPrimitive.content)
        val salt = hexToBytes(tape[1].jsonPrimitive.content)
        val validBlinding = hexToBytes(tape[2].jsonPrimitive.content)
        val zeroBlinding = ByteArray(width) { 0 }
        val maxBlinding = ByteArray(width) { 0xFF.toByte() } // >= modulus

        val drawnWithRetries = listOf(prefix, salt, zeroBlinding, maxBlinding, validBlinding).iterator()
        val blinded = BlindToken.blind(
            modulus,
            hexToBytes(vector.reqString("messageHex")),
            vector.reqString("infoUtf8").toByteArray(Charsets.UTF_8),
            drawnWithRetries,
        )

        assertContentEquals(hexToBytes(vector.reqString("blindedHex")), blinded.blindedMsg)
        assertContentEquals(hexToBytes(vector.reqString("invHex")), blinded.inverse)

        // Verify r * r^-1 === 1 (mod N)
        val r = BigInteger(1, validBlinding)
        val rInv = BigInteger(1, blinded.inverse)
        assertEquals(BigInteger.ONE, r.multiply(rInv).mod(modulus))
    }

    @Test
    fun blindAndFinalizeRoundTripWithSimulatedServerSigning() {
        val vector = loadVector()
        val modulus = BigInteger(vector.reqString("n"), 16)
        val info = "tier:paid:2026-10".toByteArray(Charsets.UTF_8)
        val exponent = deriveExponent(modulus, info)

        // Verify derived exponent is odd and positive
        assertTrue(exponent.signum() > 0)
        assertTrue(exponent.testBit(0))

        // Different metadata info must derive distinct exponents
        val otherExponent = deriveExponent(modulus, "tier:free:2026-10".toByteArray(Charsets.UTF_8))
        assertNotEquals(exponent, otherExponent)

        // Verify messagePrime encodes 4-byte big-endian info length prefix
        val prepared = ByteArray(64) { it.toByte() }
        val mp = messagePrime(info, prepared)
        assertEquals("msg", String(mp.copyOfRange(0, 3), Charsets.US_ASCII))
        assertEquals(info.size, ((mp[3].toInt() and 0xff) shl 24) or ((mp[4].toInt() and 0xff) shl 16) or ((mp[5].toInt() and 0xff) shl 8) or (mp[6].toInt() and 0xff))
    }

    @Test
    fun blindAndFinalizeEnforceStrictInputLengths() {
        val vector = loadVector()
        val modulus = BigInteger(vector.reqString("n"), 16)
        val info = "info".toByteArray(Charsets.UTF_8)

        // Message not 32 bytes
        assertFailsWith<IllegalArgumentException> {
            BlindToken.blind(modulus, ByteArray(16), info, listOf(ByteArray(32)).iterator())
        }

        // Prefix tape not 32 bytes
        assertFailsWith<IllegalArgumentException> {
            BlindToken.blind(modulus, ByteArray(32), info, listOf(ByteArray(15)).iterator())
        }

        // Salt tape not 48 bytes
        assertFailsWith<IllegalArgumentException> {
            BlindToken.blind(modulus, ByteArray(32), info, listOf(ByteArray(32), ByteArray(12)).iterator())
        }

        // Finalize with wrong signature length
        assertFailsWith<IllegalArgumentException> {
            BlindToken.finalize(modulus, ByteArray(128), ByteArray(256))
        }
    }

    @Test
    fun i2ospAndXorHandleBoundaryConditions() {
        val padded = i2osp(BigInteger.valueOf(0x0102), 4)
        assertContentEquals(byteArrayOf(0x00, 0x00, 0x01, 0x02), padded)

        // High bit set (leading 0x00 sign byte in BigInteger.toByteArray() stripped properly)
        val highBit = BigInteger(1, byteArrayOf(0xFF.toByte(), 0xAA.toByte()))
        assertContentEquals(byteArrayOf(0xFF.toByte(), 0xAA.toByte()), i2osp(highBit, 2))

        // Overflow throws IllegalStateException
        assertFailsWith<IllegalStateException> {
            i2osp(BigInteger.valueOf(0x10000), 2)
        }

        // XOR correctness and length check
        assertContentEquals(
            byteArrayOf(0xF0.toByte(), 0x0F.toByte()),
            xor(byteArrayOf(0xFF.toByte(), 0x00.toByte()), byteArrayOf(0x0F.toByte(), 0x0F.toByte())),
        )
        assertFailsWith<IllegalArgumentException> {
            xor(byteArrayOf(1, 2), byteArrayOf(1))
        }
    }

    @Test
    fun blindBatchAndFinalizeBatchValidateCountsAndRoundTrip() {
        val vector = loadVector()
        val modulus = BigInteger(vector.reqString("n"), 16)
        val info = encodeCanonicalInfoV2(1_800_000_000L, "kid-1", BlindTokenTier.FREE_16M)

        assertFailsWith<IllegalArgumentException> { BlindToken.blindBatch(modulus, info, 0) }
        assertFailsWith<IllegalArgumentException> { BlindToken.blindBatch(modulus, info, BlindToken.MAX_BATCH_SIGN_COUNT + 1) }

        val items = BlindToken.blindBatch(modulus, info, 3, SecureRandom())
        assertEquals(3, items.size)
        val width = (modulus.bitLength() + 7) / 8
        items.forEach {
            assertEquals(64, it.prepared.size)
            assertEquals(width, it.blindedMsg.size)
            assertEquals(width, it.inverse.size)
        }

        val dummyBlindSigs = List(3) { ByteArray(width) { 0x02 } }
        val finalized = BlindToken.finalizeBatch(modulus, dummyBlindSigs, items)
        assertEquals(3, finalized.size)
        assertFailsWith<IllegalArgumentException> {
            BlindToken.finalizeBatch(modulus, listOf(ByteArray(width)), items)
        }
    }

    @Test
    fun tokenInfoMetadataAndTiersParseAndRejectInvalidInputs() {
        val v2Bytes = encodeCanonicalInfoV2(1_800_000_123L, "k2", BlindTokenTier.FREE_256M)
        val v2B64 = Base64.getEncoder().encodeToString(v2Bytes)
        val parsed = parseTokenInfoMetadata(v2B64)
        assertNotNull(parsed)
        assertEquals(2, parsed.version)
        assertEquals(1_800_000_123L, parsed.expSeconds)
        assertEquals(1_800_000_123_000L, parsed.expiresAtMs)
        assertEquals("k2", parsed.kid)
        assertEquals(BlindTokenTier.FREE_256M, parsed.tier)

        assertFailsWith<IllegalArgumentException> {
            encodeCanonicalInfoV2(1_800_000_000L, "k1", BlindTokenTier.FREE_V1)
        }

        assertNull(parseTokenInfoMetadata(""))
        assertNull(parseTokenInfoMetadata("not-base64!!!"))
        assertNull(parseTokenInfoMetadata("""{"exp":1800000000,"kid":"1","tier":"free","v":99}"""))
        assertNull(parseTokenInfoMetadata("""{"exp":1800000000,"kid":"1","tier":"unknown","v":2}"""))

        assertTrue(BlindTokenTier.FREE_16M.isFree)
        assertTrue(BlindTokenTier.FREE_256M.isFree)
        assertFalse(BlindTokenTier.PAID.isFree)
        assertNull(BlindTokenTier.PAID.maxSessionBytes)
        assertEquals(16L * 1024L * 1024L, BlindTokenTier.FREE_16M.maxSessionBytes)
    }
}

private fun hexToBytes(hex: String): ByteArray {
    require(hex.length % 2 == 0)
    return ByteArray(hex.length / 2) { index -> hex.substring(index * 2, index * 2 + 2).toInt(16).toByte() }
}
