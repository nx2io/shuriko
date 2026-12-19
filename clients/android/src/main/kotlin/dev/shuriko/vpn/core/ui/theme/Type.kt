package dev.shuriko.vpn.core.ui.theme

import androidx.compose.material3.Typography
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import java.util.Locale

/**
 * Builds a script-aware [Typography] for [languageCode].
 * - Latin locales (en, pt, es, fr) use Space Grotesk for display headers and Plus Jakarta Sans for UI.
 * - Cyrillic (ru), Arabic (ar), Persian/Parsee (fa), Hindi (hi), Simplified Chinese (zh-CN),
 *   Japanese (ja), and Korean (ko) use their dedicated bundled variable font family with safe line
 *   heights, font padding, and zero letter-spacing.
 *
 * Font padding strategy:
 * - Arabic/Persian/Hindi: includeFontPadding = true — diacritics (tashkeel, matras) live outside the
 *   glyph body and are clipped without the extra ascender/descender room.
 * - CJK (Japanese/Korean/Chinese) + Russian: includeFontPadding = false — these fonts ship with a
 *   very tall internal bounding box that creates 2–3× the visual line gap of Latin text when font
 *   padding is included. The explicit lineHeight values in each TextStyle are sufficient.
 * - Latin: includeFontPadding = false (Material3 default).
 */
fun shurikoTypographyForLanguage(languageCode: String): Typography {
    val uiFont = uiFontFamilyForLanguage(languageCode)
    val nonLatin = isNonLatinScriptLanguage(languageCode)
    val displayFont = if (nonLatin) uiFont else SpaceGroteskFontFamily
    val lang = languageCode.lowercase(Locale.ROOT).substringBefore('-').substringBefore('_')
    // Only scripts with above-line diacritics need font padding; CJK does not.
    val needsDiacriticPadding = lang in setOf("ar", "fa", "hi")
    val platformTextStyle = PlatformTextStyle(includeFontPadding = needsDiacriticPadding)

    return Typography(
        displayLarge = TextStyle(
            fontFamily = displayFont,
            fontWeight = FontWeight.Bold,
            fontSize = 40.sp,
            lineHeight = 46.sp,
            letterSpacing = if (nonLatin) 0.sp else (-0.5).sp,
            platformStyle = platformTextStyle,
        ),
        displayMedium = TextStyle(
            fontFamily = displayFont,
            fontWeight = FontWeight.Bold,
            fontSize = 30.sp,
            lineHeight = 38.sp,
            letterSpacing = if (nonLatin) 0.sp else (-0.4).sp,
            platformStyle = platformTextStyle,
        ),
        displaySmall = TextStyle(
            fontFamily = displayFont,
            fontWeight = FontWeight.Bold,
            fontSize = 24.sp,
            lineHeight = 32.sp,
            letterSpacing = if (nonLatin) 0.sp else (-0.25).sp,
            platformStyle = platformTextStyle,
        ),
        headlineLarge = TextStyle(
            fontFamily = displayFont,
            fontWeight = FontWeight.Bold,
            fontSize = 22.sp,
            lineHeight = 30.sp,
            letterSpacing = if (nonLatin) 0.sp else (-0.25).sp,
            platformStyle = platformTextStyle,
        ),
        headlineMedium = TextStyle(
            fontFamily = uiFont,
            fontWeight = FontWeight.Bold,
            fontSize = 20.sp,
            lineHeight = 28.sp,
            letterSpacing = if (nonLatin) 0.sp else (-0.2).sp,
            platformStyle = platformTextStyle,
        ),
        headlineSmall = TextStyle(
            fontFamily = uiFont,
            fontWeight = FontWeight.SemiBold,
            fontSize = 20.sp,
            lineHeight = 28.sp,
            letterSpacing = if (nonLatin) 0.sp else (-0.2).sp,
            platformStyle = platformTextStyle,
        ),
        titleLarge = TextStyle(
            fontFamily = uiFont,
            fontWeight = FontWeight.SemiBold,
            fontSize = 16.sp,
            lineHeight = 23.sp,
            letterSpacing = if (nonLatin) 0.sp else (-0.1).sp,
            platformStyle = platformTextStyle,
        ),
        titleMedium = TextStyle(
            fontFamily = uiFont,
            fontWeight = FontWeight.SemiBold,
            fontSize = 14.sp,
            lineHeight = 21.sp,
            letterSpacing = 0.sp,
            platformStyle = platformTextStyle,
        ),
        titleSmall = TextStyle(
            fontFamily = uiFont,
            fontWeight = FontWeight.SemiBold,
            fontSize = 13.sp,
            lineHeight = 19.sp,
            letterSpacing = 0.sp,
            platformStyle = platformTextStyle,
        ),
        bodyLarge = TextStyle(
            fontFamily = uiFont,
            fontWeight = FontWeight.Normal,
            fontSize = 14.sp,
            lineHeight = 21.sp,
            letterSpacing = 0.sp,
            platformStyle = platformTextStyle,
        ),
        bodyMedium = TextStyle(
            fontFamily = uiFont,
            fontWeight = FontWeight.Normal,
            fontSize = 14.sp,
            lineHeight = 21.sp,
            letterSpacing = 0.sp,
            platformStyle = platformTextStyle,
        ),
        bodySmall = TextStyle(
            fontFamily = uiFont,
            fontWeight = FontWeight.Medium,
            fontSize = 12.sp,
            lineHeight = 17.sp,
            letterSpacing = 0.sp,
            platformStyle = platformTextStyle,
        ),
        labelLarge = TextStyle(
            fontFamily = uiFont,
            fontWeight = FontWeight.SemiBold,
            fontSize = 12.sp,
            lineHeight = 17.sp,
            letterSpacing = if (nonLatin) 0.sp else 0.2.sp,
            platformStyle = platformTextStyle,
        ),
        labelMedium = TextStyle(
            fontFamily = uiFont,
            fontWeight = FontWeight.SemiBold,
            fontSize = 11.sp,
            lineHeight = 15.sp,
            letterSpacing = if (nonLatin) 0.sp else 0.3.sp,
            platformStyle = platformTextStyle,
        ),
        labelSmall = TextStyle(
            fontFamily = uiFont,
            fontWeight = FontWeight.SemiBold,
            fontSize = 11.sp,
            lineHeight = 15.sp,
            letterSpacing = if (nonLatin) 0.sp else 0.4.sp,
            platformStyle = platformTextStyle,
        ),
    )
}

val ShurikoTypography = shurikoTypographyForLanguage("en")

/**
 * Specialized text styles for brand wordmark and tabular telemetry readouts.
 */
object ShurikoTextStyles {
    val wordmark = TextStyle(
        fontFamily = SpaceGroteskFontFamily,
        fontWeight = FontWeight.Bold,
        fontSize = 22.sp,
        lineHeight = 26.sp,
        letterSpacing = 0.5.sp,
    )

    val wordmarkLarge = TextStyle(
        fontFamily = SpaceGroteskFontFamily,
        fontWeight = FontWeight.Bold,
        fontSize = 27.sp,
        lineHeight = 32.sp,
        letterSpacing = 0.6.sp,
    )

    val wordmarkBadge = TextStyle(
        fontFamily = PlusJakartaSansFontFamily,
        fontWeight = FontWeight.Medium,
        fontSize = 8.sp,
        lineHeight = 10.sp,
        letterSpacing = 0.6.sp,
    )

    val heroTimer = TextStyle(
        fontFamily = SpaceGroteskFontFamily,
        fontWeight = FontWeight.Bold,
        fontSize = 40.sp,
        lineHeight = 44.sp,
        letterSpacing = 0.5.sp,
        fontFeatureSettings = "tnum",
    )

    val telemetryValue = TextStyle(
        fontFamily = SpaceGroteskFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 15.sp,
        lineHeight = 19.sp,
        letterSpacing = (-0.2).sp,
        fontFeatureSettings = "tnum",
    )

    val metricBadge = TextStyle(
        fontFamily = SpaceGroteskFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 11.sp,
        lineHeight = 14.sp,
        letterSpacing = 0.2.sp,
        fontFeatureSettings = "tnum",
    )

    val inputField = TextStyle(
        fontFamily = PlusJakartaSansFontFamily,
        fontWeight = FontWeight.Medium,
        fontSize = 15.sp,
        lineHeight = 20.sp,
    )
}
