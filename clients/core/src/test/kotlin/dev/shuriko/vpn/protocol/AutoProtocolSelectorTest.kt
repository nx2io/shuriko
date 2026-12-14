package dev.shuriko.vpn.protocol

import dev.shuriko.vpn.testutil.FakeClock
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class AutoProtocolSelectorTest {

    @Test
    fun `auto protocol selector honors healthy filter, cached fastest, and WG-Hy2-VLESS fallback`() {
        val allHealthy = setOf(VpnProtocol.WIREGUARD, VpnProtocol.HYSTERIA2, VpnProtocol.VLESS)

        assertEquals(
            listOf(VpnProtocol.WIREGUARD, VpnProtocol.HYSTERIA2, VpnProtocol.VLESS),
            AutoProtocolSelector.buildAttemptOrder(ProtocolPreference.AUTO, allHealthy, null),
        )
        assertEquals(
            listOf(VpnProtocol.VLESS, VpnProtocol.WIREGUARD, VpnProtocol.HYSTERIA2),
            AutoProtocolSelector.buildAttemptOrder(ProtocolPreference.AUTO, allHealthy, VpnProtocol.VLESS),
        )
        assertEquals(
            listOf(VpnProtocol.VLESS),
            AutoProtocolSelector.buildAttemptOrder(ProtocolPreference.VLESS, allHealthy, VpnProtocol.WIREGUARD),
        )
        // Unhealthy forced protocol yields empty attempt list rather than connecting to a broken endpoint.
        assertTrue(
            AutoProtocolSelector.buildAttemptOrder(
                ProtocolPreference.HYSTERIA2,
                setOf(VpnProtocol.WIREGUARD, VpnProtocol.VLESS),
                null,
            ).isEmpty(),
        )
        // Unhealthy cachedFastest is ignored in AUTO mode
        assertEquals(
            listOf(VpnProtocol.WIREGUARD, VpnProtocol.VLESS),
            AutoProtocolSelector.buildAttemptOrder(
                ProtocolPreference.AUTO,
                setOf(VpnProtocol.WIREGUARD, VpnProtocol.VLESS),
                VpnProtocol.HYSTERIA2,
            ),
        )
        assertEquals(
            VpnProtocol.HYSTERIA2,
            AutoProtocolSelector.nextFallback(
                listOf(VpnProtocol.WIREGUARD, VpnProtocol.HYSTERIA2, VpnProtocol.VLESS),
                VpnProtocol.WIREGUARD,
            ),
        )
        assertEquals(
            VpnProtocol.VLESS,
            AutoProtocolSelector.nextFallback(
                listOf(VpnProtocol.WIREGUARD, VpnProtocol.HYSTERIA2, VpnProtocol.VLESS),
                VpnProtocol.HYSTERIA2,
            ),
        )
        assertNull(
            AutoProtocolSelector.nextFallback(
                listOf(VpnProtocol.WIREGUARD, VpnProtocol.HYSTERIA2, VpnProtocol.VLESS),
                VpnProtocol.VLESS,
            ),
        )
        assertNull(
            AutoProtocolSelector.nextFallback(listOf(VpnProtocol.WIREGUARD), VpnProtocol.VLESS),
        )
    }

    @Test
    fun `network protocol cache handles ttl expiry failure eviction and max capacity`() {
        val clock = FakeClock()
        val cache = NetworkProtocolCache(ttlMs = 60_000L)

        // Blank networkKey is ignored
        cache.recordSuccess("   ", VpnProtocol.VLESS, rttMs = 10L, nowMs = clock.nowMs)
        assertNull(cache.getFastest("   ", nowMs = clock.nowMs))

        cache.recordSuccess("net-1", VpnProtocol.VLESS, rttMs = 25L, nowMs = clock.nowMs)
        assertEquals(VpnProtocol.VLESS, cache.getFastest("net-1", nowMs = clock.nowMs))

        // Failure on a different protocol does not evict cached fastest
        cache.recordFailure("net-1", VpnProtocol.WIREGUARD)
        assertEquals(VpnProtocol.VLESS, cache.getFastest("net-1", nowMs = clock.nowMs))

        // Failure on the cached protocol evicts it
        cache.recordFailure("net-1", VpnProtocol.VLESS)
        assertNull(cache.getFastest("net-1", nowMs = clock.nowMs))

        // TTL expiry evicts entry so UDP can recover
        cache.recordSuccess("net-2", VpnProtocol.HYSTERIA2, nowMs = clock.nowMs)
        assertEquals(VpnProtocol.HYSTERIA2, cache.getFastest("net-2", nowMs = clock.nowMs + 60_000L))
        assertNull(cache.getFastest("net-2", nowMs = clock.nowMs + 60_001L))

        // Bounded capacity evicts oldest beyond MAX_NETWORKS (32)
        for (i in 0..NetworkProtocolCache.MAX_NETWORKS) {
            clock.advanceBy(10L)
            cache.recordSuccess("cap-$i", VpnProtocol.WIREGUARD, nowMs = clock.nowMs)
        }
        assertNull(cache.getFastest("cap-0", nowMs = clock.nowMs))
        assertEquals(VpnProtocol.WIREGUARD, cache.getFastest("cap-${NetworkProtocolCache.MAX_NETWORKS}", nowMs = clock.nowMs))

        cache.clear()
        assertNull(cache.getFastest("cap-${NetworkProtocolCache.MAX_NETWORKS}", nowMs = clock.nowMs))
    }
}
