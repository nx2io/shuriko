package dev.shuriko.vpn.core.network

import dev.shuriko.vpn.connect.ControlPlaneAddressCache
import dev.shuriko.vpn.testutil.FakeControlApiServer
import java.io.BufferedInputStream
import java.io.ByteArrayInputStream
import java.nio.charset.StandardCharsets
import java.util.concurrent.atomic.AtomicInteger
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class ControlApiTest {

    @Test
    fun sendsAuthAppCheckAndDeviceHeadersAcrossGetPostAndDelete() {
        FakeControlApiServer { req ->
            200 to """{"method":"${req.method}","path":"${req.path}"}"""
        }.use { server ->
            val api = server.createControlApi().apply {
                session = "bearer-tok-1"
                appCheck = "appcheck-tok-2"
                deviceId = "dev-hash-3"
            }

            val getRes = api.get("/v1/servers")
            assertEquals(200, getRes.status)
            assertTrue(getRes.body.contains("GET"))

            val postRes = api.post("/v1/sessions", """{"email":"a@b.com"}""")
            assertEquals(200, postRes.status)

            val delRes = api.delete("/v1/sessions", """{"deltaBytes":123}""")
            assertEquals(200, delRes.status)

            assertEquals(3, server.requests.size)
            for (req in server.requests) {
                assertEquals("Bearer bearer-tok-1", req.headers["authorization"])
                assertEquals("appcheck-tok-2", req.headers["x-firebase-appcheck"])
                assertEquals("dev-hash-3", req.headers["x-device-id"])
                assertEquals("android", req.headers["x-client-platform"])
            }
        }
    }

    @Test
    fun pinnedIpRecoveryDialsCachedIpWithProtectedSocketAndZeroDns() {
        FakeControlApiServer { req ->
            200 to """{"ok":true,"path":"${req.path}","body":${req.body.ifBlank { "{}" }}}"""
        }.use { server ->
            val dnsCalls = AtomicInteger(0)
            val protectedCalls = AtomicInteger(0)
            val cache = ControlPlaneAddressCache(
                resolver = {
                    dnsCalls.incrementAndGet()
                    error("OS DNS must not be invoked during kill-switch lockdown")
                },
            )
            cache.seed("api.locked.invalid", listOf("127.0.0.1"), nowMs = 1_800_000_000_000L)

            val api = ControlApi(
                base = "http://api.locked.invalid:${server.port}",
                addressCache = cache,
                protectSocketProvider = { { _ -> protectedCalls.incrementAndGet(); true } },
                isKillSwitchLockdownActive = { true },
            ).apply {
                session = "sess-locked"
            }

            val res = api.post("/v1/quota/report", """{"deltaBytes":512}""")
            assertEquals(200, res.status)
            assertTrue(res.body.contains("\"ok\":true"))
            assertEquals(0, dnsCalls.get())
            assertEquals(1, protectedCalls.get())
            assertEquals("Bearer sess-locked", server.requests.single().headers["authorization"])

            // Fail-closed when host is not in address cache during lockdown
            val uncached = ControlApi(
                base = "http://uncached.locked.invalid:${server.port}",
                addressCache = cache,
                protectSocketProvider = { { _ -> true } },
                isKillSwitchLockdownActive = { true },
            )
            assertEquals(0, uncached.get("/v1/servers").status)
            assertEquals(0, dnsCalls.get())
        }
    }

    @Test
    fun parseRawHttpResponseDecodesPlainAndChunkedPayloads() {
        val plain = "HTTP/1.1 201 Created\r\nContent-Length: 11\r\n\r\n{\"ok\":true}"
        val parsedPlain = ControlApi.parseRawHttpResponse(
            BufferedInputStream(ByteArrayInputStream(plain.toByteArray(StandardCharsets.UTF_8))),
        )
        assertEquals(201, parsedPlain.status)
        assertEquals("{\"ok\":true}", parsedPlain.body)

        val chunked = "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n5\r\n{\"a\":\r\n5\r\n\"b\"}\n\r\n0\r\n\r\n"
        val parsedChunked = ControlApi.parseRawHttpResponse(
            BufferedInputStream(ByteArrayInputStream(chunked.toByteArray(StandardCharsets.UTF_8))),
        )
        assertEquals(200, parsedChunked.status)
        assertEquals("{\"a\":\"b\"}\n", parsedChunked.body)

        val malformed = BufferedInputStream(ByteArrayInputStream("INVALID".toByteArray()))
        assertEquals(ApiResult(0, ""), ControlApi.parseRawHttpResponse(malformed))
    }
}
