package dev.shuriko.vpn.core.platform

import java.util.Locale

object CountryLocaleFormatter {
    fun resolveCountryName(
        countryCode: String?,
        locale: Locale = Locale.getDefault(),
        localRelayLabel: String = "Local Relay",
    ): String {
        val upper = countryCode?.trim()?.uppercase(Locale.US).orEmpty()
        if (upper == "ZZ" || upper.isBlank()) return localRelayLabel
        val display = Locale.Builder().setRegion(upper).build().getDisplayCountry(locale)
        return display.takeIf { it.isNotBlank() && it != upper } ?: upper
    }
}
