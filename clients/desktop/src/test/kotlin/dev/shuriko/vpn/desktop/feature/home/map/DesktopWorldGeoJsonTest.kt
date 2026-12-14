package dev.shuriko.vpn.desktop.feature.home.map

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DesktopWorldGeoJsonTest {

    @Test
    fun bundledWorldGeoJsonParsesAndHitTestsMajorCountries() {
        val countries = DesktopWorldGeoJson.countries()
        assertTrue(countries.size >= 150, "Expected >= 150 countries, got ${countries.size}")
        assertTrue(countries.none { it.iso == "AQ" }, "Antarctica should be excluded from map")

        // Tokyo, Japan (lat 35.68, lng 139.65)
        val jpX = DesktopWorldGeoJson.projectLng(139.65)
        val jpY = DesktopWorldGeoJson.projectLat(35.68)
        assertEquals("JP", DesktopWorldGeoJson.findCountryAt(jpX, jpY, countries))

        // Central USA (lat 39.83, lng -98.58)
        val usX = DesktopWorldGeoJson.projectLng(-98.58)
        val usY = DesktopWorldGeoJson.projectLat(39.83)
        assertEquals("US", DesktopWorldGeoJson.findCountryAt(usX, usY, countries))

        // Open Pacific Ocean should return null
        val oceanX = DesktopWorldGeoJson.projectLng(-140.0)
        val oceanY = DesktopWorldGeoJson.projectLat(0.0)
        assertNull(DesktopWorldGeoJson.findCountryAt(oceanX, oceanY, countries))
    }

    @Test
    fun projectionClampsAndPointInRingAndWrapAroundWork() {
        assertEquals(0f, DesktopWorldGeoJson.projectLng(-200.0), 0.0001f)
        assertEquals(1f, DesktopWorldGeoJson.projectLng(200.0), 0.0001f)
        assertEquals(0.5f, DesktopWorldGeoJson.projectLng(0.0), 0.0001f)
        assertEquals(0f, DesktopWorldGeoJson.projectLat(89.0), 0.0001f)
        assertEquals(1f, DesktopWorldGeoJson.projectLat(-85.0), 0.0001f)

        val square = MapPolygonRing(
            xs = floatArrayOf(0.2f, 0.4f, 0.4f, 0.2f),
            ys = floatArrayOf(0.2f, 0.2f, 0.4f, 0.4f),
            minX = 0.2f,
            maxX = 0.4f,
            minY = 0.2f,
            maxY = 0.4f,
        )
        assertTrue(DesktopWorldGeoJson.pointInRing(0.3f, 0.3f, square))
        assertFalse(DesktopWorldGeoJson.pointInRing(0.5f, 0.5f, square))

        val degenerate = MapPolygonRing(floatArrayOf(0f, 1f), floatArrayOf(0f, 1f), 0f, 1f, 0f, 1f)
        assertFalse(DesktopWorldGeoJson.pointInRing(0.5f, 0.5f, degenerate))

        val countries = listOf(MapCountryGeometry("XX", listOf(square), 0.2f, 0.4f, 0.2f, 0.4f))
        assertEquals("XX", DesktopWorldGeoJson.findCountryAt(1.3f, 0.3f, countries))
        assertEquals("XX", DesktopWorldGeoJson.findCountryAt(-0.7f, 0.3f, countries))
    }
}
