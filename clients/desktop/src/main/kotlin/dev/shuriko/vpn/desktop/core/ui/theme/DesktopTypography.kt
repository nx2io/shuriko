package dev.shuriko.vpn.desktop.core.ui.theme

import androidx.compose.material3.Typography
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.platform.Font
import androidx.compose.ui.unit.sp
import dev.shuriko.vpn.desktop.core.i18n.DesktopAppLanguage
import dev.shuriko.vpn.desktop.core.i18n.DesktopStringsLoader

private fun safeFont(resource: String, weight: FontWeight): androidx.compose.ui.text.font.Font? {
    return runCatching {
        val exists = Thread.currentThread().contextClassLoader?.getResource(resource) != null ||
            DesktopStringsLoader::class.java.classLoader?.getResource(resource) != null
        if (exists) Font(resource = resource, weight = weight) else null
    }.getOrNull()
}

private val LatinDisplayFontFamily: FontFamily by lazy {
    val fonts = listOfNotNull(
        safeFont("font/space_grotesk.ttf", FontWeight.Normal),
        safeFont("font/space_grotesk_medium.ttf", FontWeight.Medium),
        safeFont("font/space_grotesk_semibold.ttf", FontWeight.SemiBold),
        safeFont("font/space_grotesk_bold.ttf", FontWeight.Bold),
    )
    if (fonts.isNotEmpty()) FontFamily(fonts) else FontFamily.SansSerif
}

private val LatinBodyFontFamily: FontFamily by lazy {
    val fonts = listOfNotNull(
        safeFont("font/plus_jakarta_sans.ttf", FontWeight.Normal),
        safeFont("font/plus_jakarta_sans_medium.ttf", FontWeight.Medium),
        safeFont("font/plus_jakarta_sans_semibold.ttf", FontWeight.SemiBold),
        safeFont("font/plus_jakarta_sans_bold.ttf", FontWeight.Bold),
    )
    if (fonts.isNotEmpty()) FontFamily(fonts) else FontFamily.SansSerif
}

private fun singleScriptFontFamily(resource: String): FontFamily {
    val fonts = listOfNotNull(
        safeFont(resource, FontWeight.Normal),
        safeFont(resource, FontWeight.Medium),
        safeFont(resource, FontWeight.SemiBold),
        safeFont(resource, FontWeight.Bold),
    )
    return if (fonts.isNotEmpty()) FontFamily(fonts) else FontFamily.SansSerif
}

private val CyrillicFontFamily: FontFamily by lazy { singleScriptFontFamily("font/noto_sans.ttf") }
private val JapaneseFontFamily: FontFamily by lazy { singleScriptFontFamily("font/noto_sans_jp.ttf") }
private val KoreanFontFamily: FontFamily by lazy { singleScriptFontFamily("font/noto_sans_kr.ttf") }
private val ChineseScFontFamily: FontFamily by lazy { singleScriptFontFamily("font/noto_sans_sc.ttf") }
private val ArabicFontFamily: FontFamily by lazy { singleScriptFontFamily("font/noto_sans_arabic.ttf") }
private val PersianFontFamily: FontFamily by lazy { singleScriptFontFamily("font/vazirmatn.ttf") }
private val HindiFontFamily: FontFamily by lazy { singleScriptFontFamily("font/noto_sans_devanagari.ttf") }

internal fun buildDesktopTypography(effectiveLanguage: DesktopAppLanguage): Typography {
    val (displayFamily, bodyFamily) = when (effectiveLanguage) {
        DesktopAppLanguage.RUSSIAN -> CyrillicFontFamily to CyrillicFontFamily
        DesktopAppLanguage.JAPANESE -> JapaneseFontFamily to JapaneseFontFamily
        DesktopAppLanguage.KOREAN -> KoreanFontFamily to KoreanFontFamily
        DesktopAppLanguage.CHINESE_SIMPLIFIED -> ChineseScFontFamily to ChineseScFontFamily
        DesktopAppLanguage.ARABIC -> ArabicFontFamily to ArabicFontFamily
        DesktopAppLanguage.PERSIAN -> PersianFontFamily to PersianFontFamily
        DesktopAppLanguage.HINDI -> HindiFontFamily to HindiFontFamily
        else -> LatinDisplayFontFamily to LatinBodyFontFamily
    }
    return Typography(
        displayLarge = TextStyle(
            fontFamily = displayFamily,
            fontWeight = FontWeight.Bold,
            fontSize = 36.sp,
            lineHeight = 42.sp,
            letterSpacing = (-0.8).sp,
        ),
        displayMedium = TextStyle(
            fontFamily = displayFamily,
            fontWeight = FontWeight.Bold,
            fontSize = 30.sp,
            lineHeight = 36.sp,
            letterSpacing = (-0.5).sp,
        ),
        headlineLarge = TextStyle(
            fontFamily = displayFamily,
            fontWeight = FontWeight.Bold,
            fontSize = 24.sp,
            lineHeight = 30.sp,
            letterSpacing = (-0.3).sp,
        ),
        headlineMedium = TextStyle(
            fontFamily = displayFamily,
            fontWeight = FontWeight.SemiBold,
            fontSize = 20.sp,
            lineHeight = 26.sp,
            letterSpacing = (-0.2).sp,
        ),
        titleLarge = TextStyle(
            fontFamily = displayFamily,
            fontWeight = FontWeight.SemiBold,
            fontSize = 18.sp,
            lineHeight = 24.sp,
        ),
        titleMedium = TextStyle(
            fontFamily = bodyFamily,
            fontWeight = FontWeight.SemiBold,
            fontSize = 15.sp,
            lineHeight = 21.sp,
        ),
        titleSmall = TextStyle(
            fontFamily = bodyFamily,
            fontWeight = FontWeight.SemiBold,
            fontSize = 13.5.sp,
            lineHeight = 19.sp,
        ),
        bodyLarge = TextStyle(
            fontFamily = bodyFamily,
            fontWeight = FontWeight.Normal,
            fontSize = 15.sp,
            lineHeight = 22.sp,
        ),
        bodyMedium = TextStyle(
            fontFamily = bodyFamily,
            fontWeight = FontWeight.Normal,
            fontSize = 13.5.sp,
            lineHeight = 19.sp,
        ),
        bodySmall = TextStyle(
            fontFamily = bodyFamily,
            fontWeight = FontWeight.Normal,
            fontSize = 12.sp,
            lineHeight = 16.sp,
        ),
        labelLarge = TextStyle(
            fontFamily = bodyFamily,
            fontWeight = FontWeight.SemiBold,
            fontSize = 13.sp,
            lineHeight = 18.sp,
            letterSpacing = 0.2.sp,
        ),
        labelMedium = TextStyle(
            fontFamily = displayFamily,
            fontWeight = FontWeight.SemiBold,
            fontSize = 11.sp,
            lineHeight = 15.sp,
            letterSpacing = 0.9.sp,
        ),
        labelSmall = TextStyle(
            fontFamily = displayFamily,
            fontWeight = FontWeight.Bold,
            fontSize = 10.sp,
            lineHeight = 13.sp,
            letterSpacing = 0.8.sp,
        ),
    )
}
