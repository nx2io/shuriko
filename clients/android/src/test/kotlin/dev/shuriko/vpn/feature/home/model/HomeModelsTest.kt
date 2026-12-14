package dev.shuriko.vpn.feature.home.model

import kotlin.test.Test
import kotlin.test.assertEquals

class HomeModelsTest {

    @Test
    fun homeViewModeFromKeyParsesAndDefaultsToMap() {
        assertEquals(HomeViewMode.MAP, HomeViewMode.fromKey(null))
        assertEquals(HomeViewMode.MAP, HomeViewMode.fromKey(""))
        assertEquals(HomeViewMode.MAP, HomeViewMode.fromKey("unknown"))
        assertEquals(HomeViewMode.MAP, HomeViewMode.fromKey("map"))
        assertEquals(HomeViewMode.SIMPLE, HomeViewMode.fromKey("simple"))
    }

    @Test
    fun homeServerDisplayNameAndLocationDetailFormatCleanly() {
        val named = HomeServer(id = "us-dal-01", label = "Dallas", region = "us-central", country = "US")
        assertEquals("Dallas", named.displayName)
        assertEquals("Us-central · Dallas", named.locationDetail)

        assertEquals("Dallas", named.copy(region = "local").locationDetail)
        assertEquals("Dallas", named.copy(region = "").locationDetail)
        assertEquals("Dallas", named.copy(region = "dallas").locationDetail)

        val unlabeled = named.copy(label = "   ")
        assertEquals("us-dal-01", unlabeled.displayName)
        assertEquals("Us-central · us-dal-01", unlabeled.locationDetail)
    }
}
