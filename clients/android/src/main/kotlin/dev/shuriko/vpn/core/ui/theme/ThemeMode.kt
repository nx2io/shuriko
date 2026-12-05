package dev.shuriko.vpn.core.ui.theme

import androidx.annotation.StringRes
import dev.shuriko.vpn.R

enum class ThemeMode(
    val storageKey: String,
    val label: String,
    @StringRes val labelResId: Int,
    @StringRes val descriptionResId: Int,
) {
    SYSTEM("system", "System", R.string.theme_mode_system, R.string.theme_desc_system),
    DARK("dark", "Dark", R.string.theme_mode_dark, R.string.theme_desc_dark),
    LIGHT("light", "Light", R.string.theme_mode_light, R.string.theme_desc_light);

    companion object {
        fun fromKey(key: String?): ThemeMode =
            entries.firstOrNull { it.storageKey == key } ?: SYSTEM
    }
}
