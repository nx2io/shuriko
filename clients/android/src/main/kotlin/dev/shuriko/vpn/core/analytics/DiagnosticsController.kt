package dev.shuriko.vpn.core.analytics

import android.content.Context
import android.util.Log
import com.google.firebase.FirebaseApp
import com.google.firebase.analytics.FirebaseAnalytics
import com.google.firebase.crashlytics.FirebaseCrashlytics
import dev.shuriko.vpn.BuildConfig

/**
 * Privacy-first coordinator for strictly opt-in Firebase Crashlytics and Firebase Analytics collection.
 *
 * Guarantees:
 * - Disabled by default (`DEFAULT_DIAGNOSTICS_ENABLED = false`) across all build types.
 * - Neither Firebase Analytics nor Firebase Crashlytics is initialized until the user explicitly
 *   enables diagnostics in Settings -> Legal & Privacy -> Optional Analytics & Crash Reports.
 * - Never sets user email, account ID, IP address, VPN server ID, or traffic/DNS payloads.
 * - Crashlytics uploads are enabled only in release builds (`!BuildConfig.DEBUG`) when the
 *   user has explicitly opted in.
 * - Toggling diagnostics off immediately disables both Crashlytics and Analytics and deletes
 *   any unsent local Crashlytics reports.
 * - Degrades safely when `google-services.json` is absent in local unsigned/dev builds.
 */
object DiagnosticsController {
    private const val TAG = "ShurikoDiagnostics"
    const val DEFAULT_DIAGNOSTICS_ENABLED = false
    private val EMAIL_REGEX = Regex("[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}")
    private val IPV4_REGEX = Regex("\\b(?:\\d{1,3}\\.){3}\\d{1,3}\\b")
    private val BEARER_REGEX = Regex("(?i)(bearer\\s+)[A-Za-z0-9._~+/=-]+")

    @Volatile
    private var crashlyticsActive: Boolean = false

    @Volatile
    private var diagnosticsPreference: Boolean = DEFAULT_DIAGNOSTICS_ENABLED

    @Volatile
    private var crashlyticsInitialized: Boolean = false

    @Volatile
    private var analyticsInitialized: Boolean = false

    internal fun isDiagnosticsEnabled(): Boolean = diagnosticsPreference

    internal fun isCrashlyticsActive(): Boolean = crashlyticsActive

    internal fun isAnySdkInitialized(): Boolean = crashlyticsInitialized || analyticsInitialized

    internal fun shouldEnableAnalytics(userDiagnosticsEnabled: Boolean): Boolean =
        userDiagnosticsEnabled

    internal fun shouldEnableCrashlytics(
        isDebugBuild: Boolean,
        userDiagnosticsEnabled: Boolean,
    ): Boolean = !isDebugBuild && userDiagnosticsEnabled

    internal fun sanitizeDiagnosticMessage(raw: String?): String {
        if (raw.isNullOrBlank()) return ""
        return raw
            .replace(EMAIL_REGEX, "[redacted-email]")
            .replace(IPV4_REGEX, "[redacted-ip]")
            .replace(BEARER_REGEX, "$1[redacted-token]")
            .trim()
            .take(240)
    }

    fun initialize(context: Context, diagnosticsEnabled: Boolean = DEFAULT_DIAGNOSTICS_ENABLED) {
        diagnosticsPreference = diagnosticsEnabled
        if (!diagnosticsEnabled) {
            crashlyticsActive = false
            return
        }
        applyUserPreference(context, enabled = true)
    }

    fun applyUserPreference(context: Context, enabled: Boolean) {
        diagnosticsPreference = enabled
        val appContext = context.applicationContext
        val enableCrashlytics = shouldEnableCrashlytics(
            isDebugBuild = BuildConfig.DEBUG,
            userDiagnosticsEnabled = enabled,
        )
        crashlyticsActive = enableCrashlytics

        if (BuildConfig.DEV || BuildConfig.DEBUG) {
            Log.d(
                TAG,
                "diagnosticsEnabled=$enabled crashlyticsCollection=$enableCrashlytics (debug=${BuildConfig.DEBUG})",
            )
        }

        if (!enabled) {
            if (!isFirebaseReady(appContext)) return

            if (crashlyticsInitialized) {
                runCatching {
                    val crashlytics = FirebaseCrashlytics.getInstance()
                    crashlytics.isCrashlyticsCollectionEnabled = false
                    crashlytics.deleteUnsentReports()
                }.onFailure { err ->
                    if (BuildConfig.DEV || BuildConfig.DEBUG) {
                        Log.w(TAG, "Crashlytics disable skipped: ${err.message}")
                    }
                }
            }

            if (analyticsInitialized) {
                runCatching {
                    FirebaseAnalytics.getInstance(appContext).setAnalyticsCollectionEnabled(false)
                }.onFailure { err ->
                    if (BuildConfig.DEV || BuildConfig.DEBUG) {
                        Log.w(TAG, "Analytics disable skipped: ${err.message}")
                    }
                }
            }
            return
        }

        if (!isFirebaseReady(appContext)) return

        if (enableCrashlytics) {
            runCatching {
                val crashlytics = FirebaseCrashlytics.getInstance()
                crashlyticsInitialized = true
                crashlytics.isCrashlyticsCollectionEnabled = true
                crashlytics.setCustomKey("app_flavor", BuildConfig.FLAVOR)
                crashlytics.setCustomKey("app_version", BuildConfig.VERSION_NAME)
                crashlytics.setCustomKey("is_dev_build", BuildConfig.DEV)
            }.onFailure { err ->
                if (BuildConfig.DEV || BuildConfig.DEBUG) {
                    Log.w(TAG, "Crashlytics enable skipped: ${err.message}")
                }
            }
        }

        runCatching {
            val analytics = FirebaseAnalytics.getInstance(appContext)
            analyticsInitialized = true
            analytics.setAnalyticsCollectionEnabled(true)
        }.onFailure { err ->
            if (BuildConfig.DEV || BuildConfig.DEBUG) {
                Log.w(TAG, "Analytics enable skipped: ${err.message}")
            }
        }
    }

    fun logBreadcrumb(subsystem: String, event: String) {
        val safeSubsystem = subsystem.trim().take(32)
        val safeEvent = sanitizeDiagnosticMessage(event)
        if (safeSubsystem.isEmpty() || safeEvent.isEmpty()) return
        if (!crashlyticsActive) return
        runCatching {
            FirebaseCrashlytics.getInstance().log("[$safeSubsystem] $safeEvent")
        }
    }

    fun recordNonFatal(subsystem: String, throwable: Throwable, contextMessage: String? = null) {
        val safeSubsystem = subsystem.trim().take(32)
        val safeMessage = sanitizeDiagnosticMessage(contextMessage)
        if (BuildConfig.DEV || BuildConfig.DEBUG) {
            Log.w(TAG, "non-fatal [$safeSubsystem] $safeMessage", throwable)
        }
        if (!crashlyticsActive) return
        runCatching {
            val crashlytics = FirebaseCrashlytics.getInstance()
            if (safeSubsystem.isNotEmpty()) {
                crashlytics.setCustomKey("last_subsystem", safeSubsystem)
            }
            if (safeMessage.isNotEmpty()) {
                crashlytics.log("[$safeSubsystem] $safeMessage")
            }
            crashlytics.recordException(throwable)
        }
    }

    /**
     * Developer-only helper exposed strictly in debug/dev builds so Crashlytics delivery and
     * symbolication can be verified end-to-end on demand.
     */
    fun triggerTestCrash(context: Context) {
        if (!BuildConfig.DEBUG && !BuildConfig.DEV) return
        val appContext = context.applicationContext
        if (isFirebaseReady(appContext)) {
            runCatching {
                val crashlytics = FirebaseCrashlytics.getInstance()
                crashlytics.isCrashlyticsCollectionEnabled = true
                crashlytics.setCustomKey("test_crash", true)
                crashlytics.setCustomKey("app_flavor", BuildConfig.FLAVOR)
                crashlytics.log("[dev_test] Manual Crashlytics verification triggered from Settings")
            }
        } else {
            Log.w(TAG, "Triggering test crash without google-services.json; report will not upload.")
        }
        throw RuntimeException(
            "Shuriko Crashlytics test crash (${BuildConfig.FLAVOR}/${BuildConfig.VERSION_NAME})",
        )
    }

    private fun isFirebaseReady(context: Context): Boolean = runCatching {
        FirebaseApp.getApps(context.applicationContext).isNotEmpty()
    }.getOrDefault(false)
}
