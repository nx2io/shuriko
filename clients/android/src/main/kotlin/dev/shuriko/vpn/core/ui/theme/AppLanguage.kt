package dev.shuriko.vpn.core.ui.theme

import android.app.LocaleManager
import android.content.Context
import android.content.ContextWrapper
import android.content.res.Configuration
import android.content.res.Resources
import android.os.Build
import android.os.LocaleList
import androidx.annotation.StringRes
import dev.shuriko.vpn.R
import java.util.Locale

enum class AppLanguage(
    val storageKey: String,
    val languageTag: String,
    val nativeLabel: String,
    @StringRes val localizedNameResId: Int,
) {
    SYSTEM("system", "", "System Default", R.string.settings_language_system),
    EN("en", "en", "English", R.string.lang_name_en),
    PT("pt", "pt", "Português", R.string.lang_name_pt),
    ES("es", "es", "Español", R.string.lang_name_es),
    FR("fr", "fr", "Français", R.string.lang_name_fr),
    ZH_CN("zh-CN", "zh-CN", "简体中文", R.string.lang_name_zh_cn),
    RU("ru", "ru", "Русский", R.string.lang_name_ru),
    JA("ja", "ja", "日本語", R.string.lang_name_ja),
    KO("ko", "ko", "한국어", R.string.lang_name_ko),
    AR("ar", "ar", "العربية", R.string.lang_name_ar),
    FA("fa", "fa", "فارسی (پارسی)", R.string.lang_name_fa),
    HI("hi", "hi", "हिन्दी", R.string.lang_name_hi);

    fun resolveLocale(systemLocale: Locale = resolveDeviceSystemLocale()): Locale {
        if (this == SYSTEM || languageTag.isBlank()) {
            return systemLocale
        }
        return Locale.forLanguageTag(languageTag)
    }

    fun isRtl(systemLocale: Locale = resolveDeviceSystemLocale()): Boolean {
        val lang = resolveLocale(systemLocale).language.lowercase(Locale.ROOT)
        return lang == "ar" || lang == "fa" || lang == "he" || lang == "iw" || lang == "ur"
    }

    companion object {
        fun resolveDeviceSystemLocale(fallback: Locale = Locale.getDefault()): Locale {
            return runCatching {
                val systemLocales = Resources.getSystem()?.configuration?.locales
                if (systemLocales != null && !systemLocales.isEmpty) {
                    systemLocales[0]
                } else {
                    fallback
                }
            }.getOrDefault(fallback)
        }

        fun fromKey(key: String?): AppLanguage {
            if (key.isNullOrBlank()) return SYSTEM
            entries.firstOrNull { it.storageKey.equals(key, ignoreCase = true) }?.let { return it }
            val normalized = key.lowercase(Locale.ROOT)
            return when {
                normalized.startsWith("zh") -> ZH_CN
                normalized.startsWith("pt") -> PT
                normalized.startsWith("es") -> ES
                normalized.startsWith("fr") -> FR
                normalized.startsWith("ru") -> RU
                normalized.startsWith("ja") -> JA
                normalized.startsWith("ko") -> KO
                normalized.startsWith("ar") -> AR
                normalized.startsWith("fa") -> FA
                normalized.startsWith("hi") -> HI
                normalized.startsWith("en") -> EN
                else -> SYSTEM
            }
        }

        fun createLocalizedContext(
            baseContext: Context,
            appLanguage: AppLanguage,
            useDarkTheme: Boolean? = null,
        ): Context {
            val baseLocale = baseContext.resources.configuration.locales.takeIf { !it.isEmpty }?.get(0)
                ?: Locale.getDefault()
            val systemLocale = resolveDeviceSystemLocale(fallback = baseLocale)
            val targetLocale = appLanguage.resolveLocale(systemLocale)
            val config = Configuration(baseContext.resources.configuration).apply {
                setLocale(targetLocale)
                setLayoutDirection(targetLocale)
                if (useDarkTheme != null) {
                    val nightMask = if (useDarkTheme) {
                        Configuration.UI_MODE_NIGHT_YES
                    } else {
                        Configuration.UI_MODE_NIGHT_NO
                    }
                    uiMode = (uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or nightMask
                }
            }
            val configContext = baseContext.createConfigurationContext(config)
            return object : ContextWrapper(baseContext) {
                override fun getResources() = configContext.resources
                override fun getAssets() = configContext.assets
            }
        }

        fun syncSystemAppLocale(context: Context, appLanguage: AppLanguage) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                runCatching {
                    val localeManager = context.getSystemService(LocaleManager::class.java)
                    if (localeManager != null) {
                        val targetLocales = if (appLanguage == SYSTEM) {
                            LocaleList.getEmptyLocaleList()
                        } else {
                            LocaleList.forLanguageTags(appLanguage.languageTag)
                        }
                        if (localeManager.applicationLocales != targetLocales) {
                            localeManager.applicationLocales = targetLocales
                        }
                    }
                }
            }
        }
    }
}
