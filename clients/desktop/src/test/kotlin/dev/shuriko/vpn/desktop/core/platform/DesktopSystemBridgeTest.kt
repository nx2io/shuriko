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

        // Non-macOS targets default to dark theme regardless of the test runner OS.
        assertTrue(bridge.isSystemDarkTheme())
        assertTrue(JvmDesktopSystemBridge(hostOs = TargetOs.WINDOWS).isSystemDarkTheme())

        val minimalBridge = object : DesktopSystemBridge {
            override val hostOs: TargetOs = TargetOs.LINUX
            override fun openUrlInBrowser(url: String): Boolean = false
            override fun isSystemDarkTheme(): Boolean = false
        }
        assertFalse(minimalBridge.copyToClipboard("abc"))
    }

    @Test
    fun detectsMacOsThemeDeterministicallyFromInjectedReader() {
        val darkBridge = JvmDesktopSystemBridge(
            hostOs = TargetOs.MACOS,
            macOsThemeReader = { "Dark\n" },
        )
        assertTrue(darkBridge.isSystemDarkTheme())

        val lightBridge = JvmDesktopSystemBridge(
            hostOs = TargetOs.MACOS,
            macOsThemeReader = {
                "2026-01-01 defaults[1:1] The domain/default pair of (kCFPreferencesAnyApplication, AppleInterfaceStyle) does not exist\n"
            },
        )
        assertFalse(lightBridge.isSystemDarkTheme())

        val nullBridge = JvmDesktopSystemBridge(
            hostOs = TargetOs.MACOS,
            macOsThemeReader = { null },
        )
        assertTrue(nullBridge.isSystemDarkTheme())

        val failingBridge = JvmDesktopSystemBridge(
            hostOs = TargetOs.MACOS,
            macOsThemeReader = { error("defaults unavailable") },
        )
        assertTrue(failingBridge.isSystemDarkTheme())
    }
}
