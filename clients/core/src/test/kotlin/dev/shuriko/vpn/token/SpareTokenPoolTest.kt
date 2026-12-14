package dev.shuriko.vpn.token

import dev.shuriko.vpn.testutil.CoreTestFixtures
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class SpareTokenPoolTest {

    @Test
    fun spareTokenPoolPrunesExpiredAndPopsEachTokenExactlyOnce() {
        val now = CoreTestFixtures.DEFAULT_NOW_MS
        val pool = SpareTokenPool()
        pool.addAll(
            listOf(
                UnusedBlindToken("p-expired", "s1", "i1", now - 1_000L),
                UnusedBlindToken("p-almost-expired", "s2", "i2", now + 30_000L), // < 60s safety margin
                UnusedBlindToken("p-soon", "s3", "i3", now + 300_000L),
                UnusedBlindToken("p-later", "s4", "i4", now + 600_000L),
            ),
            nowMs = now,
        )

        assertEquals(2, pool.size(now))
        assertTrue(pool.hasValidSpare(now))
        assertEquals(now + 300_000L, pool.peekEarliestExpiryMs(now))
        assertEquals(now + 600_000L, pool.peekLatestExpiryMs(now))

        val first = pool.popValid(now)
        assertEquals("p-soon", first?.prepared)
        assertEquals(1, pool.size(now))

        val serialized = pool.serialize()
        val restored = SpareTokenPool.deserialize(serialized)
        assertEquals(1, restored.size(now))

        val second = restored.popValid(now)
        assertEquals("p-later", second?.prepared)
        assertNull(restored.popValid(now))
        assertFalse(restored.hasValidSpare(now))
    }

    @Test
    fun parsesV2TokenInfoAndPrioritizesRequestedTierInSparePool() {
        val nowMs = CoreTestFixtures.DEFAULT_NOW_MS
        val expSec = (nowMs / 1000L) + 3600L
        val small = CoreTestFixtures.makeV2Token("prep-16m", BlindTokenTier.FREE_16M, expSec)
        val large = CoreTestFixtures.makeV2Token("prep-256m", BlindTokenTier.FREE_256M, expSec + 60)

        val meta = parseTokenInfoMetadata(small.info)
        assertEquals(2, meta?.version)
        assertEquals(BlindTokenTier.FREE_16M, meta?.tier)
        assertEquals("kid-2026", meta?.kid)

        val pool = SpareTokenPool(listOf(large, small))
        assertEquals(1, pool.countForTier(BlindTokenTier.FREE_16M, nowMs))
        assertEquals(1, pool.countForTier(BlindTokenTier.FREE_256M, nowMs))

        // Without fallbackToAny, missing tier returns null without popping other tiers
        assertNull(pool.popValidForTier(BlindTokenTier.PAID, nowMs, fallbackToAny = false))
        assertEquals(2, pool.size(nowMs))

        val pickedSmall = pool.popValidForTier(BlindTokenTier.FREE_16M, nowMs)
        assertEquals("prep-16m", pickedSmall?.prepared)
        // Token is removed atomically on pop so it can never be reused.
        assertEquals(0, pool.countForTier(BlindTokenTier.FREE_16M, nowMs))
        val pickedLarge = pool.popValidForTier(BlindTokenTier.FREE_256M, nowMs)
        assertEquals("prep-256m", pickedLarge?.prepared)
        assertNull(pool.popValid(nowMs))
    }

    @Test
    fun deduplicatesByPreparedRetainsLongestLivedWithinCapacityAndHandlesMalformedSerializedJson() {
        val now = CoreTestFixtures.DEFAULT_NOW_MS
        val pool = SpareTokenPool()
        val tokens = (1..10).map { i ->
            UnusedBlindToken("p-$i", "s-$i", "i-$i", now + (i * 120_000L))
        }
        pool.addAll(tokens, nowMs = now, maxCapacity = 4)
        // Duplicate prepared ignored
        pool.add(UnusedBlindToken("p-10", "s-dup", "i-dup", now + 999_000L), nowMs = now, maxCapacity = 4)
        assertEquals(4, pool.size(now))
        assertEquals(listOf("p-7", "p-8", "p-9", "p-10"), pool.snapshot().map { it.prepared })

        assertFalse(UnusedBlindToken("", "sig", "info", now + 300_000L).isValidAt(now))
        assertEquals(0, SpareTokenPool.deserialize(null).size(now))
        assertEquals(0, SpareTokenPool.deserialize("not-json").size(now))

        pool.clear()
        assertEquals(0, pool.size(now))
    }
}
