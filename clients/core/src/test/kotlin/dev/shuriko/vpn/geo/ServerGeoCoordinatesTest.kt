package dev.shuriko.vpn.geo

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertTrue

class ServerGeoCoordinatesTest {

    @Test
    fun resolvesCityHintsBeforeCountryFallbackAndFallsBackForUnknown() {
        // City hint from region overrides country centroid
        val miami = ServerGeoCoordinates.resolveSingle("US", "Miami-East", "us-mia-01")
        assertEquals(GeoPoint(25.7617, -80.1918), miami)

        // City hint from serverId when region is generic
        val frankfurt = ServerGeoCoordinates.resolveSingle("DE", "eu", "de-frankfurt-02")
        assertEquals(GeoPoint(50.1109, 8.6821), frankfurt)

        // Country fallback when no city matches
        val usa = ServerGeoCoordinates.resolveSingle("us", "custom-zone", "us-99")
        assertEquals(GeoPoint(39.8283, -98.5795), usa)

        // Unknown country & region defaults to Tokyo fallback
        val unknown = ServerGeoCoordinates.resolveSingle("XX", "mars", "mars-01")
        assertEquals(GeoPoint(35.6762, 139.6503), unknown)
    }

    @Test
    fun resolveAllReturnsEmptyForEmptyListKeepsSingleUnshiftedAndSeparatesClusters() {
        assertTrue(ServerGeoCoordinates.resolveAll(emptyList()).isEmpty())

        val single = ServerGeoCoordinates.resolveAll(
            listOf(GeoServerDescriptor("jp-1", "JP", "Tokyo")),
        )
        assertEquals(GeoPoint(35.6762, 139.6503), single["jp-1"])

        val clustered = ServerGeoCoordinates.resolveAll(
            listOf(
                GeoServerDescriptor("de-fra-01", "DE", "Frankfurt"),
                GeoServerDescriptor("de-fra-02", "DE", "Frankfurt"),
                GeoServerDescriptor("de-fra-03", "DE", "Frankfurt"),
                GeoServerDescriptor("us-nyc-01", "US", "New York"),
            ),
        )
        assertEquals(4, clustered.size)
        val fraPoints = listOf(clustered["de-fra-01"]!!, clustered["de-fra-02"]!!, clustered["de-fra-03"]!!)
        assertEquals(3, fraPoints.distinct().size, "Co-located nodes must receive distinct radial offsets")
        assertNotEquals(clustered["de-fra-02"], GeoPoint(50.1109, 8.6821))
        assertEquals(GeoPoint(40.7128, -74.0060), clustered["us-nyc-01"])
    }
}
