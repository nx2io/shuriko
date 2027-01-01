package dev.shuriko.vpn.desktop.core.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection
import dev.shuriko.vpn.desktop.app.model.DesktopThemeMode
import dev.shuriko.vpn.desktop.core.i18n.DesktopAppLanguage
import dev.shuriko.vpn.desktop.core.i18n.DesktopStringsLoader
import dev.shuriko.vpn.desktop.core.i18n.LocalDesktopLanguage
import dev.shuriko.vpn.desktop.core.i18n.LocalDesktopLocale
import dev.shuriko.vpn.desktop.core.i18n.LocalDesktopStrings
import dev.shuriko.vpn.desktop.core.platform.DesktopSystemBridge
import dev.shuriko.vpn.desktop.core.platform.JvmDesktopSystemBridge

val LocalShurikoDesktopColors = staticCompositionLocalOf { DarkShurikoDesktopPalette }
val LocalShurikoDesktopDimens = staticCompositionLocalOf { ShurikoDesktopDimens() }

object ShurikoDesktopThemeTokens {
    val colors: ShurikoDesktopColors
        @Composable
        @ReadOnlyComposable
        get() = LocalShurikoDesktopColors.current

    val dimens: ShurikoDesktopDimens
        @Composable
        @ReadOnlyComposable
        get() = LocalShurikoDesktopDimens.current
}

fun resolveDesktopDarkTheme(
    themeMode: DesktopThemeMode,
    systemBridge: DesktopSystemBridge = JvmDesktopSystemBridge(),
): Boolean = when (themeMode) {
    DesktopThemeMode.DARK -> true
    DesktopThemeMode.LIGHT -> false
    DesktopThemeMode.SYSTEM -> systemBridge.isSystemDarkTheme()
}

fun detectSystemDarkTheme(
    systemBridge: DesktopSystemBridge = JvmDesktopSystemBridge(),
): Boolean = systemBridge.isSystemDarkTheme()

@Composable
fun ShurikoDesktopTheme(
    themeMode: DesktopThemeMode = DesktopThemeMode.DARK,
    appLanguage: DesktopAppLanguage = DesktopAppLanguage.SYSTEM,
    content: @Composable () -> Unit,
) {
    val darkTheme = resolveDesktopDarkTheme(themeMode)
    val palette = if (darkTheme) DarkShurikoDesktopPalette else LightShurikoDesktopPalette
    val stringBundle = remember(appLanguage) { DesktopStringsLoader.loadBundle(appLanguage) }
    val effectiveLanguage = stringBundle.effectiveLanguage
    val typography = remember(effectiveLanguage) { buildDesktopTypography(effectiveLanguage) }
    val layoutDirection = if (effectiveLanguage.isRtl) LayoutDirection.Rtl else LayoutDirection.Ltr

    val materialColors = if (darkTheme) {
        darkColorScheme(
            primary = palette.crimson,
            onPrimary = Color.White,
            primaryContainer = palette.crimsonContainer,
            onPrimaryContainer = palette.onCrimsonContainer,
            secondary = palette.emerald,
            onSecondary = Color(0xFF061B12),
            secondaryContainer = palette.emeraldContainer,
            onSecondaryContainer = palette.emerald,
            tertiary = palette.amber,
            onTertiary = Color(0xFF211805),
            background = palette.canvas,
            onBackground = palette.textPrimary,
            surface = palette.surface,
            onSurface = palette.textPrimary,
            surfaceVariant = palette.surfaceHigh,
            onSurfaceVariant = palette.textSecondary,
            outline = palette.border,
            outlineVariant = palette.borderSubtle,
            error = palette.crimsonBright,
            onError = Color.White,
        )
    } else {
        lightColorScheme(
            primary = palette.crimson,
            onPrimary = Color.White,
            primaryContainer = palette.crimsonContainer,
            onPrimaryContainer = palette.onCrimsonContainer,
            secondary = palette.emerald,
            onSecondary = Color.White,
            secondaryContainer = palette.emeraldContainer,
            onSecondaryContainer = palette.emerald,
            tertiary = palette.amber,
            onTertiary = Color.White,
            background = palette.canvas,
            onBackground = palette.textPrimary,
            surface = palette.surface,
            onSurface = palette.textPrimary,
            surfaceVariant = palette.surfaceHigh,
            onSurfaceVariant = palette.textSecondary,
            outline = palette.border,
            outlineVariant = palette.borderSubtle,
            error = palette.crimson,
            onError = Color.White,
        )
    }

    CompositionLocalProvider(
        LocalShurikoDesktopColors provides palette,
        LocalShurikoDesktopDimens provides ShurikoDesktopDimens(),
        LocalDesktopStrings provides stringBundle,
        LocalDesktopLocale provides stringBundle.locale,
        LocalDesktopLanguage provides effectiveLanguage,
        LocalLayoutDirection provides layoutDirection,
    ) {
        MaterialTheme(
            colorScheme = materialColors,
            typography = typography,
            shapes = DesktopShapes,
            content = content,
        )
    }
}
