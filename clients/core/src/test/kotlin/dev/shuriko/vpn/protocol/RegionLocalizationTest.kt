package dev.shuriko.vpn.protocol

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class RegionLocalizationTest {
    @Test
    fun mapsCommonRegionNamesToLocalizedStringKeys() {
        assertEquals("region_north_america", RegionLocalization.stringKeyFor("North America"))
        assertEquals("region_south_america", RegionLocalization.stringKeyFor("South America"))
        assertEquals("region_asia", RegionLocalization.stringKeyFor("Asia"))
        assertEquals("region_oceania", RegionLocalization.stringKeyFor("Oceania"))
    }

    @Test
    fun normalizesAliasesAndCommonTypo() {
        assertEquals("region_oceania", RegionLocalization.stringKeyFor(" Oceain "))
        assertEquals("region_north_america", RegionLocalization.stringKeyFor("NA"))
        assertEquals("region_asia_pacific", RegionLocalization.stringKeyFor("Asia_Pacific"))
    }

    @Test
    fun unknownRegionsCanFallBackToTheirOriginalLabel() {
        assertNull(RegionLocalization.stringKeyFor("Unknown Region"))
        assertNull(RegionLocalization.stringKeyFor(null))
    }
}
