package dev.shuriko.vpn.connect

import java.util.concurrent.atomic.AtomicInteger
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class ControlPlaneAddressCacheTest {

    @Test
    fun controlPlaneAddressCacheDialsPinnedIpWithoutInvokingDns() {
        val dnsCalls = AtomicInteger(0)
        val cache = ControlPlaneAddressCache(
            resolver = {
                dnsCalls.incrementAndGet()
                listOf("203.0.113.42")
            },
        )
        cache.seed("api.shuriko.cc", listOf("203.0.113.42"), nowMs = 1_000L)
        assertEquals(0, dnsCalls.get())

        val ips = cache.getCachedIps("api.shuriko.cc", allowStale = true, nowMs = 9_999_999_999L)
        assertEquals(listOf("203.0.113.42"), ips)
        assertEquals(0, dnsCalls.get(), "getCachedIps must never trigger OS DNS")

        val addr = ControlPlaneAddressCache.inetAddressWithoutDns("api.shuriko.cc", "203.0.113.42")
        assertEquals("api.shuriko.cc", addr.hostName)
        assertEquals("203.0.113.42", addr.hostAddress)
        assertEquals(0, dnsCalls.get())

        val serialized = cache.serialize()
        val restored = ControlPlaneAddressCache(resolver = { error("DNS must not run") })
        restored.loadSerialized(serialized)
        val endpoints = restored.getCachedEndpointsForUrl("https://api.shuriko.cc/v1/tokens/grant")
        assertEquals(
            listOf(KillSwitchEndpoint("203.0.113.42", 443, KillSwitchProtocol.TCP)),
            endpoints,
        )
    }

    @Test
    fun ttlControlsFreshVsStaleRetrievalAndRefreshFallsBackToStaleOnError() {
        val cache = ControlPlaneAddressCache(
            resolver = { host ->
                if (host == "fail.example") throw RuntimeException("DNS down")
                listOf("198.51.100.20", "invalid-not-ip", "198.51.100.20")
            },
            ttlMs = 60_000L,
        )

        val refreshed = cache.refresh("API.SHURIKO.CC", nowMs = 1_000L)
        assertEquals(listOf("198.51.100.20"), refreshed)
        assertEquals(listOf("198.51.100.20"), cache.getCachedIps("api.shuriko.cc", allowStale = false, nowMs = 60_000L))
        assertTrue(cache.getCachedIps("api.shuriko.cc", allowStale = false, nowMs = 62_000L).isEmpty())
        assertEquals(listOf("198.51.100.20"), cache.getCachedIps("api.shuriko.cc", allowStale = true, nowMs = 62_000L))

        // Refresh failure retains previously seeded stale entry
        cache.seedFromUrl("https://fail.example:8443/v1/health", listOf("203.0.113.99"), nowMs = 500L)
        assertEquals(listOf("203.0.113.99"), cache.refreshUrl("https://fail.example:8443/v1/health", nowMs = 100_000L))
    }

    @Test
    fun ipLiteralsBypassResolverAndSupportIpv4AndIpv6() {
        val dnsCalls = AtomicInteger(0)
        val cache = ControlPlaneAddressCache(
            resolver = {
                dnsCalls.incrementAndGet()
                emptyList()
            },
        )

        assertEquals(listOf("127.0.0.1"), cache.refresh("127.0.0.1", nowMs = 1_000L))
        assertEquals(listOf("2001:db8:0:0:0:0:0:1"), cache.refresh("[2001:db8::1]", nowMs = 1_000L))
        assertEquals(0, dnsCalls.get())

        assertTrue(ControlPlaneAddressCache.isIpv4Literal("192.0.2.1"))
        assertFalse(ControlPlaneAddressCache.isIpv4Literal("256.0.0.1"))
        assertFalse(ControlPlaneAddressCache.isIpv4Literal("1.2.3"))
        assertFalse(ControlPlaneAddressCache.isIpv4Literal("api.shuriko.cc"))

        assertTrue(ControlPlaneAddressCache.isIpv6Literal("2001:db8::1"))
        assertTrue(ControlPlaneAddressCache.isIpv6Literal("::1"))
        assertFalse(ControlPlaneAddressCache.isIpv6Literal("not:an:ipv6:zzz"))
        assertFalse(ControlPlaneAddressCache.isIpv6Literal("192.0.2.1"))

        val v4Bytes = ControlPlaneAddressCache.parseIpBytes("198.51.100.7")
        assertNotNull(v4Bytes)
        assertContentEquals(byteArrayOf(198.toByte(), 51, 100, 7), v4Bytes)

        val v6Bytes = ControlPlaneAddressCache.parseIpBytes("[2001:db8::1]")
        assertNotNull(v6Bytes)
        assertEquals(16, v6Bytes.size)

        assertNull(ControlPlaneAddressCache.parseIpBytes("api.shuriko.cc"))
        assertFailsWith<IllegalArgumentException> {
            ControlPlaneAddressCache.inetAddressWithoutDns("api.shuriko.cc", "not-an-ip")
        }
    }

    @Test
    fun getCachedEndpointsHandlesPortsSchemesAndMalformedUrls() {
        val cache = ControlPlaneAddressCache()
        cache.seed("api.example.com", listOf("203.0.113.1", "2001:db8::5"))

        assertEquals(
            listOf(
                KillSwitchEndpoint("203.0.113.1", 443, KillSwitchProtocol.TCP),
                KillSwitchEndpoint("2001:db8:0:0:0:0:0:5", 443, KillSwitchProtocol.TCP),
            ),
            cache.getCachedEndpointsForUrl("https://api.example.com/v1/tokens/grant"),
        )
        assertEquals(
            listOf(
                KillSwitchEndpoint("203.0.113.1", 80, KillSwitchProtocol.TCP),
                KillSwitchEndpoint("2001:db8:0:0:0:0:0:5", 80, KillSwitchProtocol.TCP),
            ),
            cache.getCachedEndpointsForUrl("http://api.example.com/v1/health"),
        )
        assertEquals(
            listOf(
                KillSwitchEndpoint("203.0.113.1", 8443, KillSwitchProtocol.TCP),
                KillSwitchEndpoint("2001:db8:0:0:0:0:0:5", 8443, KillSwitchProtocol.TCP),
            ),
            cache.getCachedEndpointsForUrl("https://api.example.com:8443/v1/session"),
        )
        assertTrue(cache.getCachedEndpointsForUrl("ftp://api.example.com/file").isEmpty())
        assertTrue(cache.getCachedEndpointsForUrl("not a url").isEmpty())
    }

    @Test
    fun loadSerializedIgnoresInvalidJsonAndEmptyEntries() {
        val cache = ControlPlaneAddressCache()
        cache.loadSerialized(null)
        cache.loadSerialized("")
        cache.loadSerialized("{broken json")
        cache.loadSerialized("""[{"host":"valid.example","resolvedAtMs":42,"ips":["198.51.100.3","bad-ip"]}]""")
        assertEquals(listOf("198.51.100.3"), cache.getCachedIps("valid.example"))
    }
}
