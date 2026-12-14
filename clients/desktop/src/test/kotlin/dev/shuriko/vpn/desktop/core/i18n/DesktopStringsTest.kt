package dev.shuriko.vpn.desktop.core.i18n

import java.io.ByteArrayInputStream
import java.nio.charset.StandardCharsets
import java.util.Locale
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertTrue

class DesktopStringsTest {

    @Test
    fun allElevenLocalizedStringBundlesLoadAndFormat() {
        val concreteLanguages = DesktopAppLanguage.entries.filter { it != DesktopAppLanguage.SYSTEM }
        assertEquals(11, concreteLanguages.size)

        for (lang in concreteLanguages) {
            val bundle = DesktopStringsLoader.loadBundle(lang)
            assertEquals(lang, bundle.effectiveLanguage)
            assertTrue(bundle.hasKey("app_name"), "Missing app_name for $lang")
            assertTrue(bundle.hasKey("settings_title"), "Missing settings_title for $lang")
            val formatted = bundle.get("home_quota_usage_label", "1.20 GB", "2 GB")
            assertTrue(formatted.contains("1.20 GB") && formatted.contains("2 GB"), "Bad formatting for $lang: $formatted")
        }

        // Verify localized Japanese string differs from English
        val en = DesktopStringsLoader.loadBundle(DesktopAppLanguage.ENGLISH)
        val ja = DesktopStringsLoader.loadBundle(DesktopAppLanguage.JAPANESE)
        assertNotEquals(en.get("settings_title"), ja.get("settings_title"))
    }

    @Test
    fun xmlUnescapingHandlesApostrophesAndNewlines() {
        assertEquals(
            "Matches your device's default theme\nNext line",
            DesktopStringsLoader.unescapeAndroidString("Matches your device\\'s default theme\\nNext line"),
        )
        assertEquals(
            "Quoted\t\"text\"\\",
            DesktopStringsLoader.unescapeAndroidString("\"Quoted\\t\\\"text\\\"\\\\\""),
        )
    }

    @Test
    fun stringBundleFallsBackToEnglishAndLiteralKeysSafely() {
        val bundle = DesktopStringBundle(
            effectiveLanguage = DesktopAppLanguage.FRENCH,
            locale = Locale.FRENCH,
            localized = mapOf("greeting" to "Bonjour %s"),
            fallbackEnglish = mapOf("greeting" to "Hello %s", "only_en" to "English Only"),
        )
        assertTrue(bundle.hasKey("only_en"))
        assertFalse(bundle.hasKey("missing_key"))
        assertEquals("Bonjour Alice", bundle.get("greeting", "Alice"))
        assertEquals("English Only", bundle.get("only_en"))
        assertEquals("missing_key", bundle.get("missing_key"))
        assertEquals("English Only", bundle.getOrLiteral("only_en"))
        assertEquals("Custom literal text", bundle.getOrLiteral("Custom literal text"))
    }

    @Test
    fun parseAndroidStringsXmlParsesEntriesAndRejectsMalformedXmlGracefully() {
        val xml = """
            <resources>
              <string name="hello">World\'s best\nVPN</string>
              <string name="">ignored</string>
            </resources>
        """.trimIndent()
        val parsed = DesktopStringsLoader.parseAndroidStringsXml(ByteArrayInputStream(xml.toByteArray(StandardCharsets.UTF_8)))
        assertEquals("World's best\nVPN", parsed["hello"])
        assertFalse(parsed.containsKey(""))

        val broken = DesktopStringsLoader.parseAndroidStringsXml(ByteArrayInputStream("<unclosed".toByteArray()))
        assertTrue(broken.isEmpty())
    }
}
