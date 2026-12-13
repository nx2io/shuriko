package dev.shuriko.vpn.feature.home.model

import androidx.annotation.StringRes
import androidx.compose.runtime.Immutable
import dev.shuriko.vpn.R
import java.util.Locale

enum class HomeViewMode(
    val storageKey: String,
    @StringRes val labelResId: Int,
    @StringRes val descriptionResId: Int,
) {
    MAP(
        storageKey = "map",
        labelResId = R.string.home_mode_map,
        descriptionResId = R.string.home_mode_map_desc,
    ),
    SIMPLE(
        storageKey = "simple",
        labelResId = R.string.home_mode_simple,
        descriptionResId = R.string.home_mode_simple_desc,
    );

    companion object {
        fun fromKey(key: String?): HomeViewMode =
            entries.firstOrNull { it.storageKey == key } ?: MAP
    }
}

@Immutable
data class HomeServer(
    val id: String,
    val label: String = "",
    val region: String,
    val country: String = "",
    val load: Int = 0,
    val pingMs: Int? = null,
) {
    val displayName: String
        get() = label.trim().ifBlank { id }

    val locationDetail: String
        get() {
            val name = displayName
            val clean = region.trim()
            if (clean.isBlank() || clean.equals("local", ignoreCase = true) || clean.equals(name, ignoreCase = true)) {
                return name
            }
            val place = clean.replaceFirstChar { if (it.isLowerCase()) it.titlecase(Locale.US) else it.toString() }
            return if (place.equals(name, ignoreCase = true)) name else "$place · $name"
        }
}
