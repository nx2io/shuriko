package dev.shuriko.vpn.core.billing

import dev.shuriko.vpn.testutil.AndroidTestFixtures.makeTestOffering
import dev.shuriko.vpn.testutil.AndroidTestFixtures.makeTestOfferings
import dev.shuriko.vpn.testutil.AndroidTestFixtures.makeTestPackage
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertTrue

class RevenueCatPreloadCacheTest {

    @Test
    fun startPreloadSetsUnavailableWhenSdkUnconfigured() {
        RevenueCatPreloadCache.startPreload()
        assertEquals(PaywallPreloadState.Unavailable, RevenueCatPreloadCache.state.value)
    }

    @Test
    fun publishOfferingTransitionsReadyIgnoresEmptyOfferingsAndResistsMarkUnavailable() {
        val validOffering = makeTestOffering("preload-test-offering", listOf(makeTestPackage()))
        RevenueCatPreloadCache.publishOffering(validOffering)
        assertTrue(RevenueCatPreloadCache.state.value is PaywallPreloadState.Ready)
        assertEquals("preload-test-offering", RevenueCatPreloadCache.cachedOffering?.identifier)

        val emptyOffering = makeTestOffering("empty-ignored", emptyList())
        RevenueCatPreloadCache.publishOffering(emptyOffering)
        assertNotEquals("empty-ignored", RevenueCatPreloadCache.cachedOffering?.identifier)
        assertEquals("preload-test-offering", RevenueCatPreloadCache.cachedOffering?.identifier)

        // markUnavailable does not overwrite an already-Ready offering
        RevenueCatPreloadCache.markUnavailable()
        assertEquals("preload-test-offering", RevenueCatPreloadCache.cachedOffering?.identifier)
    }

    @Test
    fun resolveCurrentOfferingPrefersCurrentThenNonEmptyFallback() {
        val emptyOffering = makeTestOffering("empty", emptyList())
        val validOffering = makeTestOffering("alt", listOf(makeTestPackage()))

        val withCurrent = makeTestOfferings(current = validOffering)
        assertEquals("alt", RevenueCatPreloadCache.resolveCurrentOffering(withCurrent)?.identifier)

        val withoutCurrent = makeTestOfferings(
            current = null,
            all = linkedMapOf("empty" to emptyOffering, "alt" to validOffering),
        )
        assertEquals("alt", RevenueCatPreloadCache.resolveCurrentOffering(withoutCurrent)?.identifier)

        val allEmpty = makeTestOfferings(
            current = null,
            all = linkedMapOf("empty" to emptyOffering),
        )
        assertEquals("empty", RevenueCatPreloadCache.resolveCurrentOffering(allEmpty)?.identifier)
    }
}
