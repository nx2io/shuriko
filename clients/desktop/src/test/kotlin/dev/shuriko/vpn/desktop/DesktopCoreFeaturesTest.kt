package dev.shuriko.vpn.desktop

import dev.shuriko.vpn.desktop.app.model.DesktopDnsServerOption
import dev.shuriko.vpn.desktop.app.model.DesktopHomeViewMode
import dev.shuriko.vpn.desktop.app.model.DesktopServerNode
import dev.shuriko.vpn.desktop.core.i18n.DesktopAppLanguage
import dev.shuriko.vpn.desktop.core.network.DesktopServersApi
import dev.shuriko.vpn.desktop.core.i18n.DesktopStringsLoader
import dev.shuriko.vpn.desktop.feature.home.map.DesktopWorldGeoJson
import java.util.Locale
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

class DesktopCoreFeaturesTest {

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

        // Verify RTL flags
        assertTrue(DesktopAppLanguage.ARABIC.isRtl)
        assertTrue(DesktopAppLanguage.PERSIAN.isRtl)
        assertFalse(DesktopAppLanguage.ENGLISH.isRtl)
        assertFalse(DesktopAppLanguage.JAPANESE.isRtl)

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
    }

    @Test
    fun bundledWorldGeoJsonParsesAndHitTestsMajorCountries() {
        val countries = DesktopWorldGeoJson.countries()
        assertTrue(countries.size >= 150, "Expected >= 150 countries, got ${countries.size}")
        assertTrue(countries.none { it.iso == "AQ" }, "Antarctica should be excluded from map")

        // Tokyo, Japan (lat 35.68, lng 139.65)
        val jpX = DesktopWorldGeoJson.projectLng(139.65)
        val jpY = DesktopWorldGeoJson.projectLat(35.68)
        assertEquals("JP", DesktopWorldGeoJson.findCountryAt(jpX, jpY, countries))

        // Central USA (lat 39.83, lng -98.58)
        val usX = DesktopWorldGeoJson.projectLng(-98.58)
        val usY = DesktopWorldGeoJson.projectLat(39.83)
        assertEquals("US", DesktopWorldGeoJson.findCountryAt(usX, usY, countries))

        // Open Pacific Ocean should return null
        val oceanX = DesktopWorldGeoJson.projectLng(-140.0)
        val oceanY = DesktopWorldGeoJson.projectLat(0.0)
        assertEquals(null, DesktopWorldGeoJson.findCountryAt(oceanX, oceanY, countries))
    }

    @Test
    fun dnsDefaultsToShurikoPrivateUnboundAndModesParseCorrectly() {
        assertEquals(DesktopDnsServerOption.NODE_UNBOUND, DesktopDnsServerOption.fromKey(null))
        assertEquals("", DesktopDnsServerOption.NODE_UNBOUND.dnsValue)
        assertEquals(DesktopDnsServerOption.NODE_UNBOUND, DesktopDnsServerOption.fromDnsValue(""))
        assertEquals(DesktopDnsServerOption.CLOUDFLARE, DesktopDnsServerOption.fromDnsValue("1.1.1.1, 1.0.0.1"))

        assertEquals(DesktopHomeViewMode.MAP, DesktopHomeViewMode.fromKey(null))
        assertEquals(DesktopHomeViewMode.SIMPLE, DesktopHomeViewMode.fromKey("simple"))
    }

    @Test
    fun serverNodeAutoScoreAndLocalizationWork() {
        val fastNode = DesktopServerNode(
            id = "jp-tyo-1",
            region = "tokyo",
            country = "JP",
            endpoint = "203.0.113.10:51820",
            publicKey = "pub1",
            load = 12,
            freeTier = true,
            agentUrl = "https://jp1.example.com",
            pingMs = 25,
        )
        val heavyNode = fastNode.copy(id = "jp-tyo-2", load = 88, pingMs = 190)
        assertTrue(fastNode.autoScore < heavyNode.autoScore)
        assertNotNull(fastNode.flagCode)
        assertEquals("jp", fastNode.flagCode)
        assertEquals("Japan", fastNode.localizedCountryName(Locale.ENGLISH, "Local Relay"))
        assertEquals("日本", fastNode.localizedCountryName(Locale.JAPANESE, "Local Relay"))
        assertEquals("jp-tyo-1", fastNode.displayName)
        assertEquals("Tokyo · jp-tyo-1", fastNode.locationDetail)

        val named = fastNode.copy(label = "No-Log")
        assertEquals("No-Log", named.displayName)
        assertEquals("Tokyo · No-Log", named.locationDetail)
        assertEquals("No-Log", named.copy(region = "local").locationDetail)
    }

    @Test
    fun serverListParsesOptionalLabel() {
        val parsed = DesktopServersApi.parseServerNodes(
            """{"servers":[{"id":"us-dal-01","label":"No-Log","region":"us-central","country":"US","endpoint":"203.0.113.10:51820","publicKey":"k","load":4,"freeTier":true,"agentUrl":"https://node.example"}]}""",
        )
        assertEquals(1, parsed.size)
        assertEquals("No-Log", parsed[0].displayName)
        assertEquals("Us-central · No-Log", parsed[0].locationDetail)

        val unlabeled = DesktopServersApi.parseServerNodes(
            """{"servers":[{"id":"us-dal-01","region":"us-central","country":"US","endpoint":"203.0.113.10:51820","publicKey":"k","load":4,"freeTier":true,"agentUrl":"https://node.example"}]}""",
        )
        assertEquals("us-dal-01", unlabeled[0].displayName)
    }
}
