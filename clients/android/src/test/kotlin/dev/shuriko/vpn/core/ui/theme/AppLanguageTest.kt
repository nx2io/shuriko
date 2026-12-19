package dev.shuriko.vpn.core.ui.theme

import java.util.Locale
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class AppLanguageTest {

    @Test
    fun appLanguageSupportsAllElevenLanguagesRtlAndMultiScriptTypography() {
        val languages = AppLanguage.entries
        assertEquals(12, languages.size) // SYSTEM + 11 languages

        // Round-trip key parsing for all 11 languages + SYSTEM
        for (lang in languages) {
            assertEquals(lang, AppLanguage.fromKey(lang.storageKey))
        }
        assertEquals(AppLanguage.SYSTEM, AppLanguage.fromKey("unknown"))

        // RTL detection for Arabic (ar) and Persian/Parsee (fa)
        assertTrue(AppLanguage.AR.isRtl())
        assertTrue(AppLanguage.FA.isRtl())
        assertFalse(AppLanguage.EN.isRtl())
        assertFalse(AppLanguage.PT.isRtl())
        assertFalse(AppLanguage.ES.isRtl())
        assertFalse(AppLanguage.FR.isRtl())
        assertFalse(AppLanguage.ZH_CN.isRtl())
        assertFalse(AppLanguage.RU.isRtl())
        assertFalse(AppLanguage.JA.isRtl())
        assertFalse(AppLanguage.KO.isRtl())
        assertFalse(AppLanguage.HI.isRtl())

        // Script-specific font families for all 11 languages
        assertEquals(NotoSansFontFamily, uiFontFamilyForLanguage("ru"))
        assertEquals(IbmPlexSansArabicFontFamily, uiFontFamilyForLanguage("ar"))
        assertEquals(VazirmatnFontFamily, uiFontFamilyForLanguage("fa"))
        assertEquals(NotoSansDevanagariFontFamily, uiFontFamilyForLanguage("hi"))
        assertEquals(NotoSansScFontFamily, uiFontFamilyForLanguage("zh"))
        assertEquals(NotoSansScFontFamily, uiFontFamilyForLanguage("zh-CN"))
        assertEquals(NotoSansJpFontFamily, uiFontFamilyForLanguage("ja"))
        assertEquals(NotoSansKrFontFamily, uiFontFamilyForLanguage("ko"))
        assertEquals(PlusJakartaSansFontFamily, uiFontFamilyForLanguage("en"))
        assertEquals(PlusJakartaSansFontFamily, uiFontFamilyForLanguage("fr"))
        assertEquals(PlusJakartaSansFontFamily, uiFontFamilyForLanguage("pt"))
        assertEquals(PlusJakartaSansFontFamily, uiFontFamilyForLanguage("es"))

        // Verify typography resolves script-dedicated bundled font family for display and body
        val arTypo = shurikoTypographyForLanguage("ar")
        assertEquals(IbmPlexSansArabicFontFamily, arTypo.displayLarge.fontFamily)
        assertEquals(IbmPlexSansArabicFontFamily, arTypo.bodyLarge.fontFamily)

        val faTypo = shurikoTypographyForLanguage("fa")
        assertEquals(VazirmatnFontFamily, faTypo.displayLarge.fontFamily)
        assertEquals(VazirmatnFontFamily, faTypo.bodyLarge.fontFamily)

        val jaTypo = shurikoTypographyForLanguage("ja")
        assertEquals(NotoSansJpFontFamily, jaTypo.displayLarge.fontFamily)
        assertEquals(NotoSansJpFontFamily, jaTypo.bodyLarge.fontFamily)

        val zhTypo = shurikoTypographyForLanguage("zh-CN")
        assertEquals(NotoSansScFontFamily, zhTypo.displayLarge.fontFamily)
        assertEquals(NotoSansScFontFamily, zhTypo.bodyLarge.fontFamily)

        val koTypo = shurikoTypographyForLanguage("ko")
        assertEquals(NotoSansKrFontFamily, koTypo.displayLarge.fontFamily)
        assertEquals(NotoSansKrFontFamily, koTypo.bodyLarge.fontFamily)
    }

    @Test
    fun connectHintAndStatusSlotsProvideUnclippedHeightForBodySmallTypography() {
        val dimens = ShurikoDimens()
        assertTrue(dimens.connectHintMinHeight.value >= 24f)
        assertTrue(dimens.statusMessageMinHeight.value >= 24f)
        assertTrue(dimens.dialViewportAllowance.value >= 280f)
    }

    @Test
    fun fromKeyResolvesRegionalLanguageTagsAndSystemResolvesDeviceLocale() {
        assertEquals(AppLanguage.SYSTEM, AppLanguage.fromKey(null))
        assertEquals(AppLanguage.SYSTEM, AppLanguage.fromKey("  "))
        assertEquals(AppLanguage.ZH_CN, AppLanguage.fromKey("zh-Hans-CN"))
        assertEquals(AppLanguage.PT, AppLanguage.fromKey("pt-BR"))
        assertEquals(AppLanguage.ES, AppLanguage.fromKey("es-MX"))
        assertEquals(AppLanguage.FR, AppLanguage.fromKey("fr-CA"))
        assertEquals(AppLanguage.EN, AppLanguage.fromKey("EN-US"))

        val rtlSystem = Locale.forLanguageTag("ar-EG")
        assertEquals(rtlSystem, AppLanguage.SYSTEM.resolveLocale(rtlSystem))
        assertTrue(AppLanguage.SYSTEM.isRtl(rtlSystem))
        assertFalse(AppLanguage.SYSTEM.isRtl(Locale.US))
        assertEquals(Locale.forLanguageTag("zh-CN"), AppLanguage.ZH_CN.resolveLocale(Locale.US))
    }
}
