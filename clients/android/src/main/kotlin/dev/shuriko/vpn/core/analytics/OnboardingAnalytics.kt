package dev.shuriko.vpn.core.analytics

import android.content.Context
import android.os.Bundle
import android.util.Log
import com.google.firebase.FirebaseApp
import com.google.firebase.analytics.FirebaseAnalytics
import dev.shuriko.vpn.BuildConfig

/**
 * Structured analytics contract for the first-launch onboarding and paywall funnel.
 */
interface OnboardingAnalyticsTracker {
    fun trackStepViewed(stepName: String, stepIndex: Int)
    fun trackStepCompleted(stepName: String, stepIndex: Int, extras: Map<String, String> = emptyMap())
    fun trackStepSkipped(stepName: String, stepIndex: Int)
    fun trackPaywallViewed(offeringId: String?, dismissible: Boolean)
    fun trackTrialStarted(productId: String, packageId: String, trialPeriod: String)
    fun trackPurchaseCompleted(
        productId: String,
        packageId: String,
        hasTrial: Boolean,
        hasIntroOffer: Boolean = false,
        introDiscountPercent: Int? = null,
    )
    fun trackRestoreCompleted(hasActivePro: Boolean, source: String)
    fun trackPaywallDismissed(offeringId: String?)
}

/**
 * Firebase Analytics implementation that degrades gracefully to structured Logcat logging
 * when `google-services.json` is absent in local unsigned/dev builds.
 */
class FirebaseOnboardingAnalytics(
    context: Context,
    private val diagnosticsEnabledProvider: () -> Boolean = { DiagnosticsController.DEFAULT_DIAGNOSTICS_ENABLED },
) : OnboardingAnalyticsTracker {
    private val appContext = context.applicationContext

    override fun trackStepViewed(stepName: String, stepIndex: Int) {
        logEvent(
            name = "onboarding_step_viewed",
            params = mapOf(
                "step_name" to stepName,
                "step_index" to stepIndex.toString(),
            ),
        )
    }

    override fun trackStepCompleted(
        stepName: String,
        stepIndex: Int,
        extras: Map<String, String>,
    ) {
        logEvent(
            name = "onboarding_step_completed",
            params = buildMap {
                put("step_name", stepName)
                put("step_index", stepIndex.toString())
                putAll(extras)
            },
        )
    }

    override fun trackStepSkipped(stepName: String, stepIndex: Int) {
        logEvent(
            name = "onboarding_step_skipped",
            params = mapOf(
                "step_name" to stepName,
                "step_index" to stepIndex.toString(),
            ),
        )
    }

    override fun trackPaywallViewed(offeringId: String?, dismissible: Boolean) {
        logEvent(
            name = "paywall_viewed",
            params = mapOf(
                "offering_id" to (offeringId ?: "unavailable"),
                "dismissible" to dismissible.toString(),
            ),
        )
    }

    override fun trackTrialStarted(productId: String, packageId: String, trialPeriod: String) {
        logEvent(
            name = "paywall_trial_started",
            params = mapOf(
                "product_id" to productId,
                "package_id" to packageId,
                "trial_period" to trialPeriod,
            ),
        )
    }

    override fun trackPurchaseCompleted(
        productId: String,
        packageId: String,
        hasTrial: Boolean,
        hasIntroOffer: Boolean,
        introDiscountPercent: Int?,
    ) {
        logEvent(
            name = "paywall_purchase_completed",
            params = buildMap {
                put("product_id", productId)
                put("package_id", packageId)
                put("has_trial", hasTrial.toString())
                put("has_intro_offer", hasIntroOffer.toString())
                introDiscountPercent?.let { put("intro_discount_percent", it.toString()) }
            },
        )
    }

    override fun trackRestoreCompleted(hasActivePro: Boolean, source: String) {
        logEvent(
            name = "paywall_restore_completed",
            params = mapOf(
                "has_active_pro" to hasActivePro.toString(),
                "source" to source,
            ),
        )
    }

    override fun trackPaywallDismissed(offeringId: String?) {
        logEvent(
            name = "paywall_dismissed",
            params = mapOf(
                "offering_id" to (offeringId ?: "unavailable"),
            ),
        )
    }

    private fun logEvent(name: String, params: Map<String, String>) {
        if (!diagnosticsEnabledProvider()) {
            if (BuildConfig.DEV || BuildConfig.DEBUG) {
                Log.d(TAG, "suppressed (diagnostics off) event=$name")
            }
            return
        }
        if (BuildConfig.DEV || BuildConfig.DEBUG) {
            Log.d(TAG, "event=$name params=$params")
        }
        runCatching {
            if (FirebaseApp.getApps(appContext).isNotEmpty()) {
                val bundle = Bundle().apply {
                    params.forEach { (key, value) ->
                        putString(key.take(40), value.take(100))
                    }
                }
                FirebaseAnalytics.getInstance(appContext).logEvent(name, bundle)
            }
        }.onFailure { err ->
            if (BuildConfig.DEV || BuildConfig.DEBUG) {
                Log.w(TAG, "FirebaseAnalytics unavailable for $name: ${err.message}")
            }
        }
    }

    companion object {
        private const val TAG = "ShurikoAnalytics"
    }
}
