package dev.shuriko.vpn.desktop.core.i18n

import java.util.Locale

enum class DesktopAppLanguage(
    val languageTag: String,
    val nativeLabel: String,
    val englishNameKey: String,
    val resDir: String,
    val isRtl: Boolean,
) {
    SYSTEM(
        languageTag = "",
        nativeLabel = "System Default",
        englishNameKey = "settings_language_system",
        resDir = "",
        isRtl = false,
    ),
    ENGLISH(
        languageTag = "en",
        nativeLabel = "English",
        englishNameKey = "lang_name_en",
        resDir = "values",
        isRtl = false,
    ),
    PORTUGUESE(
        languageTag = "pt",
        nativeLabel = "Português",
        englishNameKey = "lang_name_pt",
        resDir = "values-pt",
        isRtl = false,
    ),
    SPANISH(
        languageTag = "es",
        nativeLabel = "Español",
        englishNameKey = "lang_name_es",
        resDir = "values-es",
        isRtl = false,
    ),
    FRENCH(
        languageTag = "fr",
        nativeLabel = "Français",
        englishNameKey = "lang_name_fr",
        resDir = "values-fr",
        isRtl = false,
    ),
    CHINESE_SIMPLIFIED(
        languageTag = "zh-CN",
        nativeLabel = "简体中文",
        englishNameKey = "lang_name_zh_cn",
        resDir = "values-zh-rCN",
        isRtl = false,
    ),
    RUSSIAN(
        languageTag = "ru",
        nativeLabel = "Русский",
        englishNameKey = "lang_name_ru",
        resDir = "values-ru",
        isRtl = false,
    ),
    JAPANESE(
        languageTag = "ja",
        nativeLabel = "日本語",
        englishNameKey = "lang_name_ja",
        resDir = "values-ja",
        isRtl = false,
    ),
    KOREAN(
        languageTag = "ko",
        nativeLabel = "한국어",
        englishNameKey = "lang_name_ko",
        resDir = "values-ko",
        isRtl = false,
    ),
    ARABIC(
        languageTag = "ar",
        nativeLabel = "العربية",
        englishNameKey = "lang_name_ar",
        resDir = "values-ar",
        isRtl = true,
    ),
    PERSIAN(
        languageTag = "fa",
        nativeLabel = "فارسی",
        englishNameKey = "lang_name_fa",
        resDir = "values-fa",
        isRtl = true,
    ),
    HINDI(
        languageTag = "hi",
        nativeLabel = "हिन्दी",
        englishNameKey = "lang_name_hi",
        resDir = "values-hi",
        isRtl = false,
    );

    fun toLocale(systemLocale: Locale = Locale.getDefault()): Locale {
        if (this == SYSTEM) return systemLocale
        return Locale.forLanguageTag(languageTag)
    }

    companion object {
        fun fromTag(tag: String?): DesktopAppLanguage {
            val normalized = tag?.trim().orEmpty()
            if (normalized.isEmpty()) return SYSTEM
            return entries.firstOrNull {
                it.languageTag.equals(normalized, ignoreCase = true)
            } ?: entries.firstOrNull {
                it.languageTag.isNotEmpty() &&
                    normalized.lowercase(Locale.US).startsWith(it.languageTag.lowercase(Locale.US))
            } ?: SYSTEM
        }

        fun resolveEffective(
            selected: DesktopAppLanguage,
            systemLocale: Locale = Locale.getDefault(),
        ): DesktopAppLanguage {
            if (selected != SYSTEM) return selected
            val lang = systemLocale.language.lowercase(Locale.US)
            return when (lang) {
                "pt" -> PORTUGUESE
                "es" -> SPANISH
                "fr" -> FRENCH
                "zh" -> CHINESE_SIMPLIFIED
                "ru" -> RUSSIAN
                "ja" -> JAPANESE
                "ko" -> KOREAN
                "ar" -> ARABIC
                "fa" -> PERSIAN
                "hi" -> HINDI
                else -> ENGLISH
            }
        }
    }
}
