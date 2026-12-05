package dev.shuriko.vpn.core.ui.theme

import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color

/**
 * Semantic color tokens for the "Sumi-e & Washi" adaptive Japanese craft design system.
 * Restrained, warm palette:
 * - Dark mode ("Sumi-e"): Warm charcoal ink surfaces with Shu-iro vermilion & Hisui jade accents.
 * - Light mode ("Washi"): Tactile unbleached handmade paper surfaces with Hanko vermilion & deep pine jade.
 * - Crisp 1dp shoji-inspired structural hairlines, translucent glass/washi layers, and wagara ink strokes.
 */
@Immutable
data class ShurikoPalette(
    val isDark: Boolean,
    val canvas: Color,
    val surface: Color,
    val surfaceLow: Color,
    val surfaceHigh: Color,
    val surfaceHighest: Color,
    val glassSurface: Color,
    val cardHighlight: Color,
    val selectedRowTint: Color,
    val border: Color,
    val borderSubtle: Color,
    val wagaraStroke: Color,
    val textPrimary: Color,
    val textSecondary: Color,
    val textMuted: Color,
    val textFaint: Color,
    val crimson: Color,
    val crimsonBright: Color,
    val crimsonContainer: Color,
    val onCrimsonContainer: Color,
    val emerald: Color,
    val emeraldContainer: Color,
    val amber: Color,
    val amberContainer: Color,
    val dialRingOuter: Color,
    val dialCoreTop: Color,
    val dialCoreBottom: Color,
    val dialTickActive: Color,
    val dialTickInactive: Color,
    val mapLand: Color,
    val mapCoastline: Color,
    val mapGrid: Color,
)

val DarkShurikoPalette = ShurikoPalette(
    isDark = true,
    canvas = Color(0xFF0E0D0C),
    surfaceLow = Color(0xFF141210),
    surface = Color(0xFF1B1816),
    surfaceHigh = Color(0xFF24201D),
    surfaceHighest = Color(0xFF2F2A26),
    glassSurface = Color(0xFF1B1816).copy(alpha = 0.88f),
    cardHighlight = Color(0xFFF4EFE6).copy(alpha = 0.13f),
    selectedRowTint = Color(0xFFD4382A).copy(alpha = 0.13f),
    border = Color(0xFFF4EFE6).copy(alpha = 0.10f),
    borderSubtle = Color(0xFFF4EFE6).copy(alpha = 0.06f),
    wagaraStroke = Color(0xFFF4EFE6),
    textPrimary = Color(0xFFF4EFE6),
    textSecondary = Color(0xFFC7BFB3),
    textMuted = Color(0xFF948B7E),
    textFaint = Color(0xFF635C52),
    crimson = Color(0xFFD4382A),
    crimsonBright = Color(0xFFF04E3E),
    crimsonContainer = Color(0xFF381410),
    onCrimsonContainer = Color(0xFFFFB8AD),
    emerald = Color(0xFF2ECC8A),
    emeraldContainer = Color(0xFF0D2B1E),
    amber = Color(0xFFE8A838),
    amberContainer = Color(0xFF33250A),
    dialRingOuter = Color(0xFF211D1A),
    dialCoreTop = Color(0xFF25211E),
    dialCoreBottom = Color(0xFF151210),
    dialTickActive = Color(0xFFF04E3E),
    dialTickInactive = Color(0xFFF4EFE6).copy(alpha = 0.13f),
    mapLand = Color(0xFF1D1916),
    mapCoastline = Color(0xFFF4EFE6).copy(alpha = 0.13f),
    mapGrid = Color(0xFFF4EFE6).copy(alpha = 0.042f),
)

val LightShurikoPalette = ShurikoPalette(
    isDark = false,
    canvas = Color(0xFFF5F1E8),
    surfaceLow = Color(0xFFECE6DA),
    surface = Color(0xFFFCFBF7),
    surfaceHigh = Color(0xFFE6DFD2),
    surfaceHighest = Color(0xFFD9D0C0),
    glassSurface = Color(0xFFFCFBF7).copy(alpha = 0.90f),
    cardHighlight = Color(0xFF1C1917).copy(alpha = 0.12f),
    selectedRowTint = Color(0xFFBF2D1F).copy(alpha = 0.09f),
    border = Color(0xFF1C1917).copy(alpha = 0.11f),
    borderSubtle = Color(0xFF1C1917).copy(alpha = 0.06f),
    wagaraStroke = Color(0xFF2B2520),
    textPrimary = Color(0xFF1C1917),
    textSecondary = Color(0xFF47413A),
    textMuted = Color(0xFF6E665C),
    textFaint = Color(0xFF9C9387),
    crimson = Color(0xFFBF2D1F),
    crimsonBright = Color(0xFFD4382A),
    crimsonContainer = Color(0xFFFCE9E6),
    onCrimsonContainer = Color(0xFF7A160D),
    emerald = Color(0xFF15804D),
    emeraldContainer = Color(0xFFE3F5EC),
    amber = Color(0xFFC27803),
    amberContainer = Color(0xFFFDF3DC),
    dialRingOuter = Color(0xFFE2DACB),
    dialCoreTop = Color(0xFFFCFBF7),
    dialCoreBottom = Color(0xFFEFEAE0),
    dialTickActive = Color(0xFFBF2D1F),
    dialTickInactive = Color(0xFF1C1917).copy(alpha = 0.13f),
    mapLand = Color(0xFFE8E1D3),
    mapCoastline = Color(0xFF3E3730).copy(alpha = 0.17f),
    mapGrid = Color(0xFF3E3730).copy(alpha = 0.055f),
)

val LocalShurikoPalette = staticCompositionLocalOf { DarkShurikoPalette }

internal val DarkMaterialColorScheme = darkColorScheme(
    primary = DarkShurikoPalette.crimson,
    onPrimary = Color(0xFFFCFBF7),
    primaryContainer = DarkShurikoPalette.crimsonContainer,
    onPrimaryContainer = DarkShurikoPalette.onCrimsonContainer,
    secondary = DarkShurikoPalette.textSecondary,
    onSecondary = DarkShurikoPalette.canvas,
    secondaryContainer = DarkShurikoPalette.surfaceHigh,
    onSecondaryContainer = DarkShurikoPalette.textPrimary,
    tertiary = DarkShurikoPalette.emerald,
    onTertiary = DarkShurikoPalette.canvas,
    tertiaryContainer = DarkShurikoPalette.emeraldContainer,
    onTertiaryContainer = DarkShurikoPalette.emerald,
    background = DarkShurikoPalette.canvas,
    onBackground = DarkShurikoPalette.textPrimary,
    surface = DarkShurikoPalette.surface,
    onSurface = DarkShurikoPalette.textPrimary,
    surfaceVariant = DarkShurikoPalette.surfaceHigh,
    onSurfaceVariant = DarkShurikoPalette.textMuted,
    outline = DarkShurikoPalette.border,
    outlineVariant = DarkShurikoPalette.borderSubtle,
    error = Color(0xFFFFB4AB),
    onError = Color(0xFF690005),
    errorContainer = Color(0xFF93000A),
    onErrorContainer = Color(0xFFFFDAD6),
)

internal val LightMaterialColorScheme = lightColorScheme(
    primary = LightShurikoPalette.crimson,
    onPrimary = Color(0xFFFCFBF7),
    primaryContainer = LightShurikoPalette.crimsonContainer,
    onPrimaryContainer = LightShurikoPalette.onCrimsonContainer,
    secondary = LightShurikoPalette.textSecondary,
    onSecondary = Color(0xFFFCFBF7),
    secondaryContainer = LightShurikoPalette.surfaceHigh,
    onSecondaryContainer = LightShurikoPalette.textPrimary,
    tertiary = LightShurikoPalette.emerald,
    onTertiary = Color(0xFFFCFBF7),
    tertiaryContainer = LightShurikoPalette.emeraldContainer,
    onTertiaryContainer = LightShurikoPalette.emerald,
    background = LightShurikoPalette.canvas,
    onBackground = LightShurikoPalette.textPrimary,
    surface = LightShurikoPalette.surface,
    onSurface = LightShurikoPalette.textPrimary,
    surfaceVariant = LightShurikoPalette.surfaceLow,
    onSurfaceVariant = LightShurikoPalette.textMuted,
    outline = LightShurikoPalette.border,
    outlineVariant = LightShurikoPalette.borderSubtle,
    error = Color(0xFFBA1A1A),
    onError = Color(0xFFFCFBF7),
    errorContainer = Color(0xFFFFDAD6),
    onErrorContainer = Color(0xFF410002),
)

/**
 * Legacy static accessor preserved for backward compatibility.
 * New UI components read adaptive tokens via `ShurikoTheme.colors`.
 */
object Shuriko {
    val Canvas = DarkShurikoPalette.canvas
    val Surface = DarkShurikoPalette.surface
    val SurfaceLow = DarkShurikoPalette.surfaceLow
    val SurfaceHigh = DarkShurikoPalette.surfaceHigh
    val SurfaceHighest = DarkShurikoPalette.surfaceHighest
    val Border = DarkShurikoPalette.border
    val Text = DarkShurikoPalette.textPrimary
    val Secondary = DarkShurikoPalette.textSecondary
    val Muted = DarkShurikoPalette.textMuted
    val Faint = DarkShurikoPalette.textFaint
    val Crimson = DarkShurikoPalette.crimson
    val CrimsonBright = DarkShurikoPalette.crimsonBright
    val CrimsonText = DarkShurikoPalette.onCrimsonContainer
    val Emerald = DarkShurikoPalette.emerald
    val Amber = DarkShurikoPalette.amber
}
