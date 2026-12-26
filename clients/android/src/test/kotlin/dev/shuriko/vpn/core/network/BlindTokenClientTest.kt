package dev.shuriko.vpn.core.network

import dev.shuriko.vpn.core.tunnel.ConnectionFailure
import dev.shuriko.vpn.core.tunnel.ConnectionFailureReason
import dev.shuriko.vpn.token.BlindTokenTier
import dev.shuriko.vpn.testutil.AndroidTestFixtures.signBlindedMessageWithTestKey
import dev.shuriko.vpn.testutil.AndroidTestFixtures.testRsaPublicKeyPem
import dev.shuriko.vpn.testutil.FakeControlApiServer
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import dev.shuriko.vpn.core.json.parseJsonObject
import java.util.Base64
import java.util.concurrent.atomic.AtomicInteger
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

class BlindTokenClientTest {

    @Test
    fun obtainTokenMintsAndUnblindsTokenAgainstFakeControlServer() {
        val expSec = (System.currentTimeMillis() / 1000L) + 3600L
        val infoJson = """{"exp":$expSec,"kid":"k1","tier":"paid","v":2}"""
        val infoBytes = infoJson.toByteArray(Charsets.UTF_8)
        val infoB64 = Base64.getEncoder().encodeToString(infoBytes)
        val pubPem = testRsaPublicKeyPem()

        FakeControlApiServer { req ->
            when (req.path) {
                "/v1/tokens/grant" -> 200 to """
                    {"grantId":"g-1","info":"$infoB64","publicKey":"${pubPem.replace("\n", "\\n")}","kid":"k1"}
                """.trimIndent()
                "/v1/tokens/sign" -> {
                    val body = parseJsonObject(req.body)
                    val blinded = Base64.getDecoder().decode(body["blindedMsg"]!!.jsonPrimitive.content)
                    val blindSig = signBlindedMessageWithTestKey(blinded, infoBytes)
                    200 to """{"blindSig":"${Base64.getEncoder().encodeToString(blindSig)}"}"""
                }
                else -> 404 to "{}"
            }
        }.use { server ->
            val api = server.createControlApi()
            var held: HeldToken? = null
            val ok = BlindTokenClient.obtainToken(
                api = api,
                nonce = "nonce-123",
                existingKey = null,
                onHeld = { held = it },
                recover = true,
            )
            assertTrue(ok)
            assertNotNull(held)
            assertNotNull(held!!.prepared)
            assertNotNull(held!!.signature)
            assertNotNull(held!!.wgPrivate)
            assertEquals(infoB64, held!!.info)
            assertEquals(expSec * 1000L, held!!.expiresAtMs)
            assertEquals("paid", BlindTokenClient.planFromHeldToken(held!!.info))
            assertTrue(server.requests.first().body.contains("\"recover\":true"))
            assertTrue(server.requests.first().body.contains("\"nonce\":\"nonce-123\""))
        }
    }

    @Test
    fun obtainTokenBatchMintsMultipleUnusedBlindTokensAndRetries401SessionExpiry() {
        val expSec = (System.currentTimeMillis() / 1000L) + 3600L
        val infoJson = """{"exp":$expSec,"kid":"k1","tier":"free_16m","v":2}"""
        val infoBytes = infoJson.toByteArray(Charsets.UTF_8)
        val infoB64 = Base64.getEncoder().encodeToString(infoBytes)
        val pubPem = testRsaPublicKeyPem()
        val grantCalls = AtomicInteger(0)

        FakeControlApiServer { req ->
            when (req.path) {
                "/v1/tokens/grant" -> {
                    if (grantCalls.incrementAndGet() == 1) {
                        401 to """{"error":"session_expired"}"""
                    } else {
                        200 to """
                            {"grantId":"g-batch","info":"$infoB64","publicKey":"${pubPem.replace("\n", "\\n")}","kid":"k1","count":2}
                        """.trimIndent()
                    }
                }
                "/v1/tokens/sign" -> {
                    val body = parseJsonObject(req.body)
                    val msgs = body["blindedMsgs"]!!.jsonArray.map {
                        Base64.getDecoder().decode(it.jsonPrimitive.content)
                    }
                    val sigs = msgs.joinToString(",") { msg ->
                        val sig = signBlindedMessageWithTestKey(msg, infoBytes)
                        "\"${Base64.getEncoder().encodeToString(sig)}\""
                    }
                    200 to """{"blindSigs":[$sigs]}"""
                }
                else -> 404 to "{}"
            }
        }.use { server ->
            val api = server.createControlApi()
            var renewed = false
            val batch = BlindTokenClient.obtainTokenBatch(
                api = api,
                count = 2,
                tierHint = BlindTokenTier.FREE_16M,
                onSessionExpired = {
                    renewed = true
                    true
                },
            )
            assertTrue(renewed)
            assertEquals(2, batch.size)
            assertEquals(BlindTokenTier.FREE_16M, batch[0].tier)
            assertEquals(2, batch[0].version)
            assertEquals(expSec * 1000L, batch[0].expiresAtMs)
        }
    }

    @Test
    fun obtainTokenThrowsQuotaExceededOn403AndInvokesCallback() {
        FakeControlApiServer { req ->
            if (req.path == "/v1/tokens/grant") {
                403 to """{"error":"quota_exceeded","month":"2026-04","usedBytes":5368709120,"limitBytes":5368709120,"exceeded":true,"resetsAtMs":1777593600000}"""
            } else {
                500 to "{}"
            }
        }.use { server ->
            var capturedUsed = -1L
            val failure = assertFailsWith<ConnectionFailure> {
                BlindTokenClient.obtainToken(
                    api = server.createControlApi(),
                    nonce = null,
                    existingKey = null,
                    onHeld = {},
                    onQuotaExceeded = { snap -> capturedUsed = snap?.usedBytes ?: -1L },
                )
            }
            assertEquals(ConnectionFailureReason.QUOTA_EXCEEDED, failure.reason)
            assertEquals(5_368_709_120L, capturedUsed)
        }
    }

    @Test
    fun planFromHeldTokenDefaultsSafelyToFree() {
        assertEquals("free", BlindTokenClient.planFromHeldToken(null))
        assertEquals("free", BlindTokenClient.planFromHeldToken("not-base64"))
        val freeInfo = Base64.getEncoder().encodeToString("""{"tier":"free_256m"}""".toByteArray())
        assertEquals("free", BlindTokenClient.planFromHeldToken(freeInfo))
        val paidInfo = Base64.getEncoder().encodeToString("""{"tier":"paid"}""".toByteArray())
        assertEquals("paid", BlindTokenClient.planFromHeldToken(paidInfo))
    }
}
