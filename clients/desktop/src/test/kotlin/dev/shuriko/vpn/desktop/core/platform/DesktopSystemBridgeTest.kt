package dev.shuriko.vpn.desktop.core.platform

import dev.shuriko.vpn.connect.TargetOs
import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class DesktopSystemBridgeTest {

    @Test
    fun rejectsUnsafeUrlSchemesAndDetectsSystemThemeWithoutCrashing() {
        val bridge = JvmDesktopSystemBridge(hostOs = TargetOs.LINUX)
        assertFalse(bridge.openUrlInBrowser("file:///etc/passwd"))
        assertFalse(bridge.openUrlInBrowser("javascript:alert(1)"))
        assertFalse(bridge.openUrlInBrowser("ftp://example.com/file"))
        assertFalse(bridge.openUrlInBrowser("not a valid uri with spaces"))
        assertFalse(bridge.openUrlInBrowser(""))

        // On Linux returns true cleanly
        assertTrue(bridge.isSystemDarkTheme())

        val minimalBridge = object : DesktopSystemBridge {
            override val hostOs: TargetOs = TargetOs.LINUX
            override fun openUrlInBrowser(url: String): Boolean = false
            override fun isSystemDarkTheme(): Boolean = false
        }
        assertFalse(minimalBridge.copyToClipboard("abc"))
    }
}
