package dev.shuriko.vpn.desktop.core.i18n

import java.util.Locale
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class DesktopAppLanguageTest {

    @Test
    fun fromTagResolvesExactPrefixAndUnknownTags() {
        assertEquals(DesktopAppLanguage.SYSTEM, DesktopAppLanguage.fromTag(null))
        assertEquals(DesktopAppLanguage.SYSTEM, DesktopAppLanguage.fromTag("   "))
        assertEquals(DesktopAppLanguage.ENGLISH, DesktopAppLanguage.fromTag("en"))
        assertEquals(DesktopAppLanguage.ENGLISH, DesktopAppLanguage.fromTag("en-US"))
        assertEquals(DesktopAppLanguage.CHINESE_SIMPLIFIED, DesktopAppLanguage.fromTag("zh-cn"))
        assertEquals(DesktopAppLanguage.PORTUGUESE, DesktopAppLanguage.fromTag("pt-BR"))
        assertEquals(DesktopAppLanguage.SYSTEM, DesktopAppLanguage.fromTag("xx-UNKNOWN"))
    }

    @Test
    fun resolveEffectiveMapsSystemLocaleAndVerifiesRtlFlags() {
        assertEquals(DesktopAppLanguage.JAPANESE, DesktopAppLanguage.resolveEffective(DesktopAppLanguage.JAPANESE, Locale.ENGLISH))
        assertEquals(DesktopAppLanguage.JAPANESE, DesktopAppLanguage.resolveEffective(DesktopAppLanguage.SYSTEM, Locale.JAPANESE))
        assertEquals(DesktopAppLanguage.RUSSIAN, DesktopAppLanguage.resolveEffective(DesktopAppLanguage.SYSTEM, Locale.forLanguageTag("ru-RU")))
        assertEquals(DesktopAppLanguage.ARABIC, DesktopAppLanguage.resolveEffective(DesktopAppLanguage.SYSTEM, Locale.forLanguageTag("ar-SA")))
        assertEquals(DesktopAppLanguage.ENGLISH, DesktopAppLanguage.resolveEffective(DesktopAppLanguage.SYSTEM, Locale.forLanguageTag("sv-SE")))

        assertEquals(Locale.FRENCH, DesktopAppLanguage.SYSTEM.toLocale(Locale.FRENCH))
        assertEquals("ja", DesktopAppLanguage.JAPANESE.toLocale(Locale.ENGLISH).language)

        assertTrue(DesktopAppLanguage.ARABIC.isRtl)
        assertTrue(DesktopAppLanguage.PERSIAN.isRtl)
        assertFalse(DesktopAppLanguage.ENGLISH.isRtl)
        assertFalse(DesktopAppLanguage.JAPANESE.isRtl)
    }
}
