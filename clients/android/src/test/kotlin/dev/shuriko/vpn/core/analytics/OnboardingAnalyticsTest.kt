package dev.shuriko.vpn.core.analytics

import android.util.Log
import dev.shuriko.vpn.testutil.AndroidTestFixtures.createFakeContext
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class OnboardingAnalyticsTest {

    @AfterTest
    fun stopRecording() {
        Log.stopRecording()
    }

    @Test
    fun suppressesFunnelPayloadsWhenDiagnosticsDisabled() {
        val context = createFakeContext()
        val tracker = FirebaseOnboardingAnalytics(context, diagnosticsEnabledProvider = { false })

        Log.startRecording()
        exerciseAllEvents(tracker)
        val entries = Log.recordedEntries().filter { it.tag == "ShurikoAnalytics" }

        assertEquals(11, entries.size)
        assertTrue(entries.all { it.msg.startsWith("suppressed (diagnostics off) event=") })
        assertTrue(entries.none { it.msg.contains("params=") })
        assertEquals(
            listOf(
                "suppressed (diagnostics off) event=onboarding_step_viewed",
                "suppressed (diagnostics off) event=onboarding_step_completed",
                "suppressed (diagnostics off) event=onboarding_step_skipped",
                "suppressed (diagnostics off) event=paywall_viewed",
                "suppressed (diagnostics off) event=paywall_viewed",
                "suppressed (diagnostics off) event=paywall_trial_started",
                "suppressed (diagnostics off) event=paywall_purchase_completed",
                "suppressed (diagnostics off) event=paywall_purchase_completed",
                "suppressed (diagnostics off) event=paywall_restore_completed",
                "suppressed (diagnostics off) event=paywall_dismissed",
                "suppressed (diagnostics off) event=paywall_dismissed",
            ),
            entries.map { it.msg },
        )
    }

    @Test
    fun emitsStructuredEventNamesAndParametersWhenDiagnosticsEnabled() {
        val context = createFakeContext()
        val tracker = FirebaseOnboardingAnalytics(context, diagnosticsEnabledProvider = { true })

        Log.startRecording()
        exerciseAllEvents(tracker)
        val messages = Log.recordedEntries()
            .filter { it.tag == "ShurikoAnalytics" && it.msg.startsWith("event=") }
            .map { it.msg }

        assertEquals(11, messages.size)
        assertTrue(messages[0].contains("event=onboarding_step_viewed"))
        assertTrue(messages[0].contains("step_name=value_prop"))
        assertTrue(messages[0].contains("step_index=1"))

        assertTrue(messages[1].contains("event=onboarding_step_completed"))
        assertTrue(messages[1].contains("use_cases=privacy,streaming"))

        assertTrue(messages[2].contains("event=onboarding_step_skipped"))
        assertTrue(messages[2].contains("step_index=4"))

        assertTrue(messages[3].contains("event=paywall_viewed"))
        assertTrue(messages[3].contains("offering_id=default"))
        assertTrue(messages[3].contains("dismissible=true"))

        assertTrue(messages[4].contains("offering_id=unavailable"))
        assertTrue(messages[4].contains("dismissible=false"))

        assertTrue(messages[5].contains("event=paywall_trial_started"))
        assertTrue(messages[5].contains("trial_period=7_day"))

        assertTrue(messages[6].contains("event=paywall_purchase_completed"))
        assertTrue(messages[6].contains("has_intro_offer=true"))
        assertTrue(messages[6].contains("intro_discount_percent=50"))

        assertTrue(messages[7].contains("event=paywall_purchase_completed"))
        assertTrue(messages[7].contains("has_intro_offer=false"))
        assertFalse(messages[7].contains("intro_discount_percent"))

        assertTrue(messages[8].contains("event=paywall_restore_completed"))
        assertTrue(messages[8].contains("has_active_pro=true"))
        assertTrue(messages[8].contains("source=onboarding_paywall"))

        assertTrue(messages[9].contains("event=paywall_dismissed"))
        assertTrue(messages[9].contains("offering_id=default"))
        assertTrue(messages[10].contains("offering_id=unavailable"))
    }

    private fun exerciseAllEvents(tracker: OnboardingAnalyticsTracker) {
        tracker.trackStepViewed("value_prop", 1)
        tracker.trackStepCompleted("personalization", 2, mapOf("use_cases" to "privacy,streaming"))
        tracker.trackStepSkipped("permissions", 4)
        tracker.trackPaywallViewed("default", dismissible = true)
        tracker.trackPaywallViewed(null, dismissible = false)
        tracker.trackTrialStarted("shuriko_pro_yearly", "\$rc_annual", "7_day")
        tracker.trackPurchaseCompleted(
            productId = "shuriko_pro_yearly",
            packageId = "\$rc_annual",
            hasTrial = true,
            hasIntroOffer = true,
            introDiscountPercent = 50,
        )
        tracker.trackPurchaseCompleted(
            productId = "shuriko_pro_monthly",
            packageId = "\$rc_monthly",
            hasTrial = false,
            hasIntroOffer = false,
            introDiscountPercent = null,
        )
        tracker.trackRestoreCompleted(hasActivePro = true, source = "onboarding_paywall")
        tracker.trackPaywallDismissed("default")
        tracker.trackPaywallDismissed(null)
    }
}
