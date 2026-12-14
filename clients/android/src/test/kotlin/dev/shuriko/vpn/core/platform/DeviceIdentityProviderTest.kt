package dev.shuriko.vpn.core.platform

import dev.shuriko.vpn.testutil.AndroidTestFixtures.createFakeContext
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DeviceIdentityProviderTest {

    @Test
    fun hashesAndroidIdDeterministicallyTo64CharLowercaseHex() {
        val raw = "9774d56d682e549c"
        val first = DeviceIdentityProvider.hashRawAndroidId(raw)
        val second = DeviceIdentityProvider.hashRawAndroidId("  9774D56D682E549C  ")

        assertNotNull(first)
        assertEquals(64, first.length)
        assertTrue(first.matches(Regex("^[0-9a-f]{64}$")))
        assertEquals(first, second)
        assertFalse(first.contains(raw, ignoreCase = true))
    }

    @Test
    fun producesDistinctDigestsForDistinctDevices() {
        val a = DeviceIdentityProvider.hashRawAndroidId("device-id-alpha-1111")
        val b = DeviceIdentityProvider.hashRawAndroidId("device-id-beta-2222")

        assertNotNull(a)
        assertNotNull(b)
        assertNotEquals(a, b)
    }

    @Test
    fun returnsNullForMissingOrBlankAndroidIdAndHandlesNullOrStubContext() {
        assertNull(DeviceIdentityProvider.hashRawAndroidId(null))
        assertNull(DeviceIdentityProvider.hashRawAndroidId(""))
        assertNull(DeviceIdentityProvider.hashRawAndroidId("   "))
        assertNull(DeviceIdentityProvider.hashedDeviceId(null))
        assertNull(DeviceIdentityProvider.hashedDeviceId(createFakeContext()))
    }
}
