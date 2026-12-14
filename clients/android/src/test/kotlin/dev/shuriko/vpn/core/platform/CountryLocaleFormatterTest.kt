package dev.shuriko.vpn.core.platform

import java.util.Locale
import kotlin.test.Test
import kotlin.test.assertEquals

class CountryLocaleFormatterTest {

    @Test
    fun resolvesIsoCountryCodesAndFallsBackForZzBlankOrNull() {
        assertEquals("United States", CountryLocaleFormatter.resolveCountryName("us", Locale.US))
        assertEquals("Japan", CountryLocaleFormatter.resolveCountryName(" JP ", Locale.US))
        assertEquals("Local Relay", CountryLocaleFormatter.resolveCountryName("ZZ", Locale.US))
        assertEquals("Relais local", CountryLocaleFormatter.resolveCountryName("zz", Locale.FRENCH, "Relais local"))
        assertEquals("Local Relay", CountryLocaleFormatter.resolveCountryName("", Locale.US))
        assertEquals("Local Relay", CountryLocaleFormatter.resolveCountryName("   ", Locale.US))
        assertEquals("Local Relay", CountryLocaleFormatter.resolveCountryName(null, Locale.US))
    }
}
