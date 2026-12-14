package dev.shuriko.vpn.desktop.core.tunnel

import dev.shuriko.vpn.desktop.app.model.DesktopFailureReason
import dev.shuriko.vpn.desktop.core.network.DesktopHttpClient
import dev.shuriko.vpn.desktop.testutil.DesktopTestFixtures
import dev.shuriko.vpn.desktop.testutil.LocalFakeControlServer
import dev.shuriko.vpn.token.BlindTokenTier
import dev.shuriko.vpn.token.encodeCanonicalInfoV2
import kotlinx.serialization.json.jsonPrimitive
import java.util.Base64
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DesktopBlindTokenClientTest {

    @Test
    fun obtainBlindTokenRunsFullCeremonyAndMapsErrors() {
        val vector = DesktopTestFixtures.loadSharedVectorJson()
        val publicKeyPem = vector.getValue("publicKeyPem").jsonPrimitive.content
        val futureExpSec = (System.currentTimeMillis() / 1000L) + 7200L
        val infoB64 = Base64.getEncoder().encodeToString("""{"exp":$futureExpSec,"kid":"1","tier":"paid","v":1}""".toByteArray())
        val dummySigB64 = Base64.getEncoder().encodeToString(ByteArray(256) { 0x01 })

        var grantStatus = 200
        var grantBodyOverride: String? = null
        var signStatus = 200
        LocalFakeControlServer().use { srv ->
            srv.handle("/v1/tokens/grant") {
                val escapedPem = DesktopHttpClient.escapeJson(publicKeyPem.replace("\n", "\\n"))
                val body = grantBodyOverride ?: """{"grantId":"g-1","info":"$infoB64","publicKey":"$escapedPem","kid":"1"}"""
                grantStatus to body
            }
            srv.handle("/v1/tokens/sign") {
                signStatus to """{"blindSig":"$dummySigB64"}"""
            }
            srv.start()

            val settings = DesktopTestFixtures.createSettingsStore().apply { plan = "free" }
            val client = DesktopBlindTokenClient(DesktopHttpClient(srv.baseUrl, settings), settings)

            assertEquals(DesktopFailureReason.NONE, client.obtainBlindToken())
            assertEquals("paid", settings.plan)
            val cached = settings.readCachedBlindToken()
            assertNotNull(cached)
            assertEquals(futureExpSec * 1000L, cached.expiresAtMs)

            grantStatus = 402
            grantBodyOverride = """{"error":"quota_exceeded"}"""
            assertEquals(DesktopFailureReason.QUOTA_EXCEEDED, client.obtainBlindToken())

            grantStatus = 401
            grantBodyOverride = """{"error":"unauthorized"}"""
            assertEquals(DesktopFailureReason.TOKEN_EXPIRED, client.obtainBlindToken())

            grantStatus = 200
            grantBodyOverride = null
            signStatus = 500
            assertEquals(DesktopFailureReason.GENERIC, client.obtainBlindToken())
        }

        // Unreachable control plane returns CONTROL_UNREACHABLE
        val settings = DesktopTestFixtures.createSettingsStore()
        val offlineClient = DesktopBlindTokenClient(DesktopHttpClient("http://127.0.0.1:1", settings), settings)
        assertEquals(DesktopFailureReason.CONTROL_UNREACHABLE, offlineClient.obtainUnusedToken().first)
        assertNull(offlineClient.obtainUnusedToken().second)
    }

    @Test
    fun obtainUnusedTokenBatchMintsV2TokensWithTierHint() {
        val vector = DesktopTestFixtures.loadSharedVectorJson()
        val publicKeyPem = vector.getValue("publicKeyPem").jsonPrimitive.content
        val futureExpSec = (System.currentTimeMillis() / 1000L) + 7200L
        val infoB64 = Base64.getEncoder().encodeToString(
            encodeCanonicalInfoV2(futureExpSec, "kid-2", BlindTokenTier.FREE_16M),
        )
        val dummySigB64 = Base64.getEncoder().encodeToString(ByteArray(256) { 0x03 })
        val grantBodies = CopyOnWriteArrayList<String>()
        val signBodies = CopyOnWriteArrayList<String>()

        LocalFakeControlServer().use { srv ->
            srv.handle("/v1/tokens/grant") { ex ->
                grantBodies += ex.requestBody.bufferedReader().readText()
                val escapedPem = DesktopHttpClient.escapeJson(publicKeyPem.replace("\n", "\\n"))
                200 to """{"grantId":"g-batch","info":"$infoB64","publicKey":"$escapedPem","kid":"kid-2","count":3}"""
            }
            srv.handle("/v1/tokens/sign") { ex ->
                signBodies += ex.requestBody.bufferedReader().readText()
                200 to """{"blindSigs":["$dummySigB64","$dummySigB64","$dummySigB64"]}"""
            }
            srv.start()

            val settings = DesktopTestFixtures.createSettingsStore().apply { plan = "paid" }
            val client = DesktopBlindTokenClient(DesktopHttpClient(srv.baseUrl, settings), settings)
            val (reason, tokens) = client.obtainUnusedTokenBatch(
                count = 3,
                tierHint = BlindTokenTier.FREE_16M,
            )

            assertEquals(DesktopFailureReason.NONE, reason)
            assertEquals(3, tokens.size)
            assertEquals("free", settings.plan)
            assertTrue(grantBodies.single().contains(""""tierHint":"free_16m""""))
            assertTrue(signBodies.single().contains(""""blindedMsgs":["""))
            tokens.forEach { t ->
                assertEquals(BlindTokenTier.FREE_16M, t.tier)
                assertEquals(futureExpSec * 1000L, t.expiresAtMs)
            }
        }
    }
}
