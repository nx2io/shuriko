package dev.shuriko.vpn.protocol

import java.util.Locale

/**
 * Resolves a server node's raw `region` string to a shared localization key
 * present in `strings.xml` (e.g. `region_north_america`, `region_oceania`).
 *
 * Returns `null` when the region is unknown so callers can fall back to the
 * raw formatted label.
 */
object RegionLocalization {
    fun stringKeyFor(region: String?): String? {
        val normalized = region
            ?.trim()
            ?.lowercase(Locale.ROOT)
            ?.replace('_', ' ')
            ?.replace(Regex("\\s+"), " ")
            ?: return null
        if (normalized.isEmpty()) return null

        return when (normalized) {
            "north america", "na" -> "region_north_america"
            "south america", "sa", "latin america" -> "region_south_america"
            "central america" -> "region_central_america"
            "europe", "eu" -> "region_europe"
            "asia" -> "region_asia"
            "asia-pacific", "asia pacific", "apac" -> "region_asia_pacific"
            "oceania", "oceanic", "oceain", "australia & oceania" -> "region_oceania"
            "africa" -> "region_africa"
            "middle east", "mena" -> "region_middle_east"
            "americas & apac", "americas and apac" -> "region_americas_apac"
            "global" -> "region_global"
            "local" -> "home_local_relay"
            else -> when {
                normalized.startsWith("us-") || normalized.startsWith("ca-") || normalized.startsWith("na-") -> "region_north_america"
                normalized.startsWith("sa-") -> "region_south_america"
                normalized.startsWith("eu-") -> "region_europe"
                normalized.startsWith("ap-") -> "region_asia_pacific"
                normalized.startsWith("me-") -> "region_middle_east"
                normalized.startsWith("af-") -> "region_africa"
                normalized.startsWith("oc-") || normalized.startsWith("au-") -> "region_oceania"
                else -> null
            }
        }
    }

    fun formatLocationDetail(regionText: String, displayName: String): String {
        val place = regionText.trim()
        val name = displayName.trim()
        if (place.isEmpty()) return name
        if (name.isEmpty()) return place
        return if (place.equals(name, ignoreCase = true)) name else "$place · $name"
    }
}
