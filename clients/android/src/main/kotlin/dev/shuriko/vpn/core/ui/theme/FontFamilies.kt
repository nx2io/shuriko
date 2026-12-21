package dev.shuriko.vpn.core.ui.theme

import androidx.annotation.FontRes
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import dev.shuriko.vpn.R
import java.util.Locale

@OptIn(ExperimentalTextApi::class)
private fun variableFontFamily(@FontRes resId: Int): FontFamily = FontFamily(
    Font(
        resId = resId,
        weight = FontWeight.Normal,
        variationSettings = FontVariation.Settings(FontVariation.weight(FontWeight.Normal.weight)),
    ),
    Font(
        resId = resId,
        weight = FontWeight.Medium,
        variationSettings = FontVariation.Settings(FontVariation.weight(FontWeight.Medium.weight)),
    ),
    Font(
        resId = resId,
        weight = FontWeight.SemiBold,
        variationSettings = FontVariation.Settings(FontVariation.weight(FontWeight.SemiBold.weight)),
    ),
    Font(
        resId = resId,
        weight = FontWeight.Bold,
        variationSettings = FontVariation.Settings(FontVariation.weight(FontWeight.Bold.weight)),
    ),
)

/**
 * Distinctive display & telemetry font: Space Grotesk (full-glyph variable Regular + static 500/600/700).
 * Used for the SHURIKO wordmark, connection timer, and live network telemetry.
 */
@OptIn(ExperimentalTextApi::class)
val SpaceGroteskFontFamily = FontFamily(
    Font(
        resId = R.font.space_grotesk,
        weight = FontWeight.Normal,
        variationSettings = FontVariation.Settings(FontVariation.weight(FontWeight.Normal.weight)),
    ),
    Font(R.font.space_grotesk_medium, FontWeight.Medium),
    Font(R.font.space_grotesk_semibold, FontWeight.SemiBold),
    Font(R.font.space_grotesk_bold, FontWeight.Bold),
)

/**
 * High-legibility UI font for Latin languages (English, Portuguese, Spanish, French):
 * Plus Jakarta Sans (full Latin-Extended coverage across 400/500/600/700 weights).
 */
@OptIn(ExperimentalTextApi::class)
val PlusJakartaSansFontFamily = FontFamily(
    Font(
        resId = R.font.plus_jakarta_sans,
        weight = FontWeight.Normal,
        variationSettings = FontVariation.Settings(FontVariation.weight(FontWeight.Normal.weight)),
    ),
    Font(R.font.plus_jakarta_sans_medium, FontWeight.Medium),
    Font(R.font.plus_jakarta_sans_semibold, FontWeight.SemiBold),
    Font(R.font.plus_jakarta_sans_bold, FontWeight.Bold),
)

/** Bundled full variable Noto Sans for Cyrillic (Russian) and extended pan-European scripts. */
val NotoSansFontFamily = variableFontFamily(R.font.noto_sans)

/** IBM Plex Sans Arabic — crisp geometric Arabic with full weight coverage for the `ar` locale. */
val IbmPlexSansArabicFontFamily: FontFamily = FontFamily(
    Font(R.font.ibm_plex_sans_arabic, FontWeight.Normal),
    Font(R.font.ibm_plex_sans_arabic_medium, FontWeight.Medium),
    Font(R.font.ibm_plex_sans_arabic_semibold, FontWeight.SemiBold),
    Font(R.font.ibm_plex_sans_arabic_bold, FontWeight.Bold),
)

/** Bundled full variable Vazirmatn for Persian / Parsee (`fa`) script. */
val VazirmatnFontFamily = variableFontFamily(R.font.vazirmatn)

/** Bundled full variable Noto Sans Devanagari for Hindi (`hi`) script. */
val NotoSansDevanagariFontFamily = variableFontFamily(R.font.noto_sans_devanagari)

/** Bundled full variable Noto Sans SC for Simplified Chinese (`zh-CN`). */
val NotoSansScFontFamily = variableFontFamily(R.font.noto_sans_sc)

/** Bundled full variable Noto Sans JP for Japanese (`ja`). */
val NotoSansJpFontFamily = variableFontFamily(R.font.noto_sans_jp)

/** Bundled full variable Noto Sans KR for Korean (`ko`). */
val NotoSansKrFontFamily = variableFontFamily(R.font.noto_sans_kr)

/**
 * Returns the appropriate bundled UI [FontFamily] for [languageCode]
 * so all 11 supported languages (en, pt, es, fr, zh-CN, ru, ja, ko, ar, fa, hi)
 * render with full native glyph coverage and script-harmonized variable weights.
 */
fun uiFontFamilyForLanguage(languageCode: String): FontFamily {
    val normalized = languageCode.lowercase(Locale.ROOT).substringBefore('-').substringBefore('_')
    return when (normalized) {
        "ru" -> NotoSansFontFamily
        "ar" -> IbmPlexSansArabicFontFamily
        "fa" -> VazirmatnFontFamily
        "hi" -> NotoSansDevanagariFontFamily
        "zh" -> NotoSansScFontFamily
        "ja" -> NotoSansJpFontFamily
        "ko" -> NotoSansKrFontFamily
        else -> PlusJakartaSansFontFamily
    }
}

/**
 * Returns true if [languageCode] uses a non-Latin script where non-zero letter-spacing
 * or tight font padding can disrupt ligatures (Arabic/Persian) or diacritics (Devanagari/CJK).
 */
fun isNonLatinScriptLanguage(languageCode: String): Boolean {
    val normalized = languageCode.lowercase(Locale.ROOT).substringBefore('-').substringBefore('_')
    return normalized in setOf("ru", "ar", "fa", "hi", "zh", "ja", "ko")
}
