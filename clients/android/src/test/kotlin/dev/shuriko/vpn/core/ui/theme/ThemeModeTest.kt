package dev.shuriko.vpn.core.ui.theme

import kotlin.test.Test
import kotlin.test.assertEquals

class ThemeModeTest {

    @Test
    fun themeModeDefaultsToSystemAcrossStateAndKeyParser() {
        assertEquals(ThemeMode.SYSTEM, ThemeMode.fromKey(null))
        assertEquals(ThemeMode.SYSTEM, ThemeMode.fromKey(""))
        assertEquals(ThemeMode.SYSTEM, ThemeMode.fromKey("unexpected"))
        assertEquals(ThemeMode.DARK, ThemeMode.fromKey("dark"))
        assertEquals(ThemeMode.LIGHT, ThemeMode.fromKey("light"))
        assertEquals(ThemeMode.SYSTEM, ThemeMode.fromKey("system"))
        assertEquals(3, ThemeMode.entries.size)
        for (mode in ThemeMode.entries) {
            assertEquals(mode, ThemeMode.fromKey(mode.storageKey))
        }
    }
}
