package dev.shuriko.vpn.analytics

import dev.shuriko.vpn.app.model.AppUiState
import dev.shuriko.vpn.core.analytics.DiagnosticsController
import dev.shuriko.vpn.core.storage.VpnPreferencesStore
import dev.shuriko.vpn.core.ui.theme.ThemeMode
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class DiagnosticsAndThemeDefaultsTest {

    @Test
    fun analyticsAndCrashlyticsCollectionAreDisabledByDefault() {
        assertFalse(
            DiagnosticsController.DEFAULT_DIAGNOSTICS_ENABLED,
            "DiagnosticsController must default to opt-in (false)",
        )
        assertFalse(
            DiagnosticsController.isDiagnosticsEnabled(),
            "DiagnosticsController preference must start disabled",
        )
        assertFalse(
            DiagnosticsController.isCrashlyticsActive(),
            "Crashlytics must not be active by default",
        )
        assertFalse(
            DiagnosticsController.isAnySdkInitialized(),
            "Neither Firebase Analytics nor Crashlytics may be initialized by default",
        )
        assertFalse(
            VpnPreferencesStore.DEFAULT_DIAGNOSTICS_ENABLED,
            "VpnPreferencesStore must default diagnosticsEnabled to false",
        )
        assertFalse(
            AppUiState().diagnosticsEnabled,
            "AppUiState must default diagnosticsEnabled to false",
        )
        assertFalse(
            DiagnosticsController.shouldEnableAnalytics(
                userDiagnosticsEnabled = DiagnosticsController.DEFAULT_DIAGNOSTICS_ENABLED,
            ),
            "Analytics collection must be disabled when using default preference",
        )
        assertFalse(
            DiagnosticsController.shouldEnableCrashlytics(
                isDebugBuild = false,
                userDiagnosticsEnabled = DiagnosticsController.DEFAULT_DIAGNOSTICS_ENABLED,
            ),
            "Crashlytics collection must be disabled in release when using default preference",
        )
    }

    @Test
    fun manifestDisablesAnalyticsAndCrashlyticsCollectionByDefault() {
        val manifestFile = listOf(
            File("src/main/AndroidManifest.xml"),
            File("clients/android/src/main/AndroidManifest.xml"),
        ).firstOrNull { it.isFile }
        assertTrue(manifestFile != null, "AndroidManifest.xml must be readable from test working directory")
        val manifest = manifestFile!!.readText()

        val analyticsDisabled = Regex(
            """android:name="firebase_analytics_collection_enabled"\s+android:value="false"""",
        ).containsMatchIn(manifest)
        val crashlyticsDisabled = Regex(
            """android:name="firebase_crashlytics_collection_enabled"\s+android:value="false"""",
        ).containsMatchIn(manifest)

        assertTrue(analyticsDisabled, "Manifest must set firebase_analytics_collection_enabled=false")
        assertTrue(crashlyticsDisabled, "Manifest must set firebase_crashlytics_collection_enabled=false")

        val strippedEntries = listOf(
            "com.google.android.gms.permission.AD_ID",
            "android.permission.ACCESS_ADSERVICES_AD_ID",
            "android.permission.ACCESS_ADSERVICES_ATTRIBUTION",
            "android.adservices.AD_SERVICES_CONFIG",
            "android.ext.adservices",
        )
        for (entry in strippedEntries) {
            val stripped = Regex(
                """android:name="${Regex.escape(entry)}"\s+tools:node="remove"""",
            ).containsMatchIn(manifest)
            assertTrue(stripped, "Manifest must explicitly strip $entry with tools:node=\"remove\"")
        }
        assertFalse(
            manifest.contains("ACCESS_ADSERVICES_TOPICS"),
            "Manifest must not declare ACCESS_ADSERVICES_TOPICS",
        )
    }

    @Test
    fun crashlyticsOnlyEnablesInReleaseWhenUserOptedIn() {
        assertTrue(
            DiagnosticsController.shouldEnableCrashlytics(
                isDebugBuild = false,
                userDiagnosticsEnabled = true,
            ),
        )
        assertFalse(
            DiagnosticsController.shouldEnableCrashlytics(
                isDebugBuild = false,
                userDiagnosticsEnabled = false,
            ),
        )
        assertFalse(
            DiagnosticsController.shouldEnableCrashlytics(
                isDebugBuild = true,
                userDiagnosticsEnabled = true,
            ),
        )
        assertFalse(
            DiagnosticsController.shouldEnableCrashlytics(
                isDebugBuild = true,
                userDiagnosticsEnabled = false,
            ),
        )
    }

    @Test
    fun diagnosticSanitizerStripsEmailsIpsAndBearerTokens() {
        val raw = "Auth failed for user@example.com from 192.168.1.42 with Bearer eyJhbGciOi.test.sig"
        val sanitized = DiagnosticsController.sanitizeDiagnosticMessage(raw)
        assertFalse(sanitized.contains("user@example.com"))
        assertFalse(sanitized.contains("192.168.1.42"))
        assertFalse(sanitized.contains("eyJhbGciOi"))
        assertTrue(sanitized.contains("[redacted-email]"))
        assertTrue(sanitized.contains("[redacted-ip]"))
        assertTrue(sanitized.contains("Bearer [redacted-token]"))
    }

    @Test
    fun themeModeDefaultsToSystemAcrossStateAndKeyParser() {
        assertEquals(ThemeMode.SYSTEM, ThemeMode.fromKey(null))
        assertEquals(ThemeMode.SYSTEM, ThemeMode.fromKey(""))
        assertEquals(ThemeMode.SYSTEM, ThemeMode.fromKey("unexpected"))
        assertEquals(ThemeMode.DARK, ThemeMode.fromKey("dark"))
        assertEquals(ThemeMode.LIGHT, ThemeMode.fromKey("light"))

        val freshState = AppUiState()
        assertEquals(ThemeMode.SYSTEM, freshState.themeMode)
        assertFalse(freshState.diagnosticsEnabled)
    }
}
