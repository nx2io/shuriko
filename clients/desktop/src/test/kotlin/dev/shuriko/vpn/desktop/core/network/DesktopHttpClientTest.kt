package dev.shuriko.vpn.desktop.core.network

import dev.shuriko.vpn.connect.ControlPlaneAddressCache
import dev.shuriko.vpn.desktop.testutil.DesktopTestFixtures
import dev.shuriko.vpn.desktop.testutil.LocalFakeControlServer
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicReference
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DesktopHttpClientTest {

    @Test
    fun injectsZeroLeakHeadersAndRespectsIncludeAuthFlag() {
        val capturedHeaders = AtomicReference<Map<String, String>>(emptyMap())
        LocalFakeControlServer().use { srv ->
            srv.handle("/v1/ping") { ex ->
                capturedHeaders.set(
                    ex.requestHeaders.entries.associate { (k, v) -> k.lowercase() to v.firstOrNull().orEmpty() },
                )
                200 to """{"ok":true}"""
            }
            srv.start()

            val settings = DesktopTestFixtures.createSettingsStore().apply {
                sessionToken = "secret-bearer-token"
            }
            val client = DesktopHttpClient(srv.baseUrl, settings)

            val authed = client.get("/v1/ping", includeAuth = true)
            assertEquals(200, authed.status)
            assertEquals("desktop", capturedHeaders.get()["x-client-platform"])
            assertEquals(settings.deviceId, capturedHeaders.get()["x-device-id"])
            assertEquals("Bearer secret-bearer-token", capturedHeaders.get()["authorization"])

            client.get("/v1/ping", includeAuth = false)
            assertNull(capturedHeaders.get()["authorization"])
        }
    }

    @Test
    fun pinnedIpModeDialsCachedIpWithoutDnsAndFailsClosedWhenCacheEmpty() {
        LocalFakeControlServer().use { srv ->
            srv.handle("/v1/tokens/grant") { ex ->
                assertEquals("api.pinned.invalid:${srv.port}", ex.requestHeaders.getFirst("Host"))
                200 to """{"grantId":"g1"}"""
            }
            srv.start()

            val settings = DesktopTestFixtures.createSettingsStore().apply { sessionToken = "tok" }
            val dnsCalls = AtomicInteger(0)
            val cache = ControlPlaneAddressCache(
                resolver = {
                    dnsCalls.incrementAndGet()
                    error("DNS must not run in pinnedIpMode")
                },
            )

            val client = DesktopHttpClient("http://api.pinned.invalid:${srv.port}", settings, cache)
            // Cache empty -> fail closed with status 0 without DNS
            val emptyRes = client.post("/v1/tokens/grant", "{}", pinnedIpMode = true)
            assertEquals(0, emptyRes.status)
            assertEquals(0, dnsCalls.get())

            // Seed cache -> dials 127.0.0.1 directly with zero DNS
            cache.seed("api.pinned.invalid", listOf("127.0.0.1"))
            val okRes = client.post("/v1/tokens/grant", "{}", pinnedIpMode = true)
            assertEquals(200, okRes.status)
            assertTrue(okRes.body.contains("g1"))
            assertEquals(0, dnsCalls.get())
        }
    }

    @Test
    fun jsonHelpersEscapeUnescapeAndExtractValuesCorrectly() {
        val json = """{"msg":"line1\nline2 \"quoted\" \u0041\/ok","flag":true,"other":false}"""
        assertEquals("line1\nline2 \"quoted\" A/ok", DesktopHttpClient.extractJsonString(json, "msg"))
        assertEquals(true, DesktopHttpClient.extractJsonBoolean(json, "flag"))
        assertEquals(false, DesktopHttpClient.extractJsonBoolean(json, "other"))
        assertNull(DesktopHttpClient.extractJsonString(json, "missing"))
        assertNull(DesktopHttpClient.extractJsonBoolean(json, "missing"))
        assertEquals("""a\\b\"c""", DesktopHttpClient.escapeJson("""a\b"c"""))

        val client = DesktopHttpClient("http://127.0.0.1:1", DesktopTestFixtures.createSettingsStore())
        assertEquals(0, client.exchangeUrl("not a valid url", "GET", null, includeAuth = false).status)
    }
}
