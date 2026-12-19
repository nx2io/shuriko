package dev.shuriko.vpn.core.ui.components

import androidx.compose.runtime.Composable
import androidx.compose.ui.res.stringResource
import dev.shuriko.vpn.R
import dev.shuriko.vpn.protocol.RegionLocalization
import java.util.Locale

@Composable
fun localizedRegionLabel(region: String, displayName: String): String {
    val clean = region.trim()
    if (clean.isBlank() || clean.equals("local", ignoreCase = true)) return displayName

    val stringId = when (RegionLocalization.stringKeyFor(clean)) {
        "region_north_america" -> R.string.region_north_america
        "region_south_america" -> R.string.region_south_america
        "region_central_america" -> R.string.region_central_america
        "region_europe" -> R.string.region_europe
        "region_asia" -> R.string.region_asia
        "region_asia_pacific" -> R.string.region_asia_pacific
        "region_oceania" -> R.string.region_oceania
        "region_africa" -> R.string.region_africa
        "region_middle_east" -> R.string.region_middle_east
        "region_americas_apac" -> R.string.region_americas_apac
        "region_global" -> R.string.region_global
        else -> null
    }
    return if (stringId != null) {
        stringResource(stringId)
    } else {
        clean.replaceFirstChar { if (it.isLowerCase()) it.titlecase(Locale.US) else it.toString() }
    }
}

@Composable
fun localizedLocationDetail(region: String, displayName: String): String {
    val place = localizedRegionLabel(region, displayName)
    if (place.isBlank() || place.equals(displayName, ignoreCase = true)) return displayName
    return "$place · $displayName"
}
