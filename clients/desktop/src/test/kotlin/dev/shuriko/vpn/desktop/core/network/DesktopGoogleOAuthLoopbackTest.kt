package dev.shuriko.vpn.desktop.core.network

import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import java.net.HttpURLConnection
import java.net.URI
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertTrue

class DesktopGoogleOAuthLoopbackTest {

    private fun httpRequest(url: String, method: String = "GET"): Pair<Int, String> {
        val conn = URI.create(url).toURL().openConnection() as HttpURLConnection
        conn.requestMethod = method
        conn.connectTimeout = 3_000
        conn.readTimeout = 3_000
        return try {
            val status = conn.responseCode
            val stream = if (status >= 400) conn.errorStream else conn.inputStream
            status to (stream?.bufferedReader()?.use { it.readText() } ?: "")
        } finally {
            conn.disconnect()
        }
    }

    @Test
    fun pkceGeneratesVerifierMatchingSha256ChallengeAndDistinctStates() {
        val p1 = DesktopGooglePkce.generate()
        val p2 = DesktopGooglePkce.generate()
        assertEquals(p1.codeChallenge, DesktopGooglePkce.sha256Base64Url(p1.codeVerifier))
        assertNotEquals(p1.codeVerifier, p2.codeVerifier)
        assertNotEquals(p1.clientState, p2.clientState)
        assertTrue(!p1.codeChallenge.contains('=') && !p1.codeChallenge.contains('+') && !p1.codeChallenge.contains('/'))
    }

    @Test
    fun loopbackListenerValidatesPathMethodStateAndReturnsStyledHtml() = runBlocking {
        JvmDesktopOAuthLoopbackListener("expected_state_1", DesktopGoogleOAuthPurpose.LOGIN).use { listener ->
            val awaited = async { listener.awaitCallback(timeoutMs = 5_000L) }

            val (notFoundStatus, _) = httpRequest("http://127.0.0.1:${listener.port}/other")
            assertEquals(404, notFoundStatus)

            val (methodStatus, _) = httpRequest("http://127.0.0.1:${listener.port}/callback", method = "POST")
            assertEquals(405, methodStatus)

            val (badStateStatus, _) = httpRequest("http://127.0.0.1:${listener.port}/callback?state=wrong&code=c1")
            assertEquals(400, badStateStatus)

            val (missingCodeStatus, _) = httpRequest("http://127.0.0.1:${listener.port}/callback?state=expected_state_1")
            assertEquals(400, missingCodeStatus)
            assertEquals(DesktopGoogleCallbackOutcome.Failed("missing_code"), awaited.await())
        }

        // Cancelled & error outcomes
        JvmDesktopOAuthLoopbackListener("st_cancel", DesktopGoogleOAuthPurpose.UPGRADE).use { listener ->
            val awaited = async { listener.awaitCallback(timeoutMs = 5_000L) }
            val (status, html) = httpRequest("http://127.0.0.1:${listener.port}/callback?state=st_cancel&error=cancelled")
            assertEquals(200, status)
            assertTrue(html.contains("Sign-In Cancelled"))
            assertEquals(DesktopGoogleCallbackOutcome.Cancelled, awaited.await())
        }

        // Valid handoff code across DELETE purpose
        JvmDesktopOAuthLoopbackListener("st_del", DesktopGoogleOAuthPurpose.DELETE).use { listener ->
            val awaited = async { listener.awaitCallback(timeoutMs = 5_000L) }
            val (status, html) = httpRequest("http://127.0.0.1:${listener.port}/callback?state=st_del&code=handoff_xyz")
            assertEquals(200, status)
            assertTrue(html.contains("Verification Complete"))
            assertEquals(DesktopGoogleCallbackOutcome.Success("handoff_xyz"), awaited.await())
        }
    }

    @Test
    fun loopbackListenerHandlesTimeoutAndCloseCancellationAndQueryDecoding() = runBlocking {
        JvmDesktopOAuthLoopbackListener("st_to", DesktopGoogleOAuthPurpose.LOGIN).use { listener ->
            assertEquals(DesktopGoogleCallbackOutcome.TimedOut, listener.awaitCallback(timeoutMs = 30L))
        }

        val closeListener = JvmDesktopOAuthLoopbackListener("st_close", DesktopGoogleOAuthPurpose.LOGIN)
        val deferred = async { closeListener.awaitCallback(timeoutMs = 5_000L) }
        delay(20L)
        closeListener.close()
        assertEquals(DesktopGoogleCallbackOutcome.Cancelled, deferred.await())

        val decoded = JvmDesktopOAuthLoopbackListener.parseQueryParams("state=abc%2B123&code=hi%20there&empty=")
        assertEquals("abc+123", decoded["state"])
        assertEquals("hi there", decoded["code"])
        assertEquals("", decoded["empty"])
    }
}
