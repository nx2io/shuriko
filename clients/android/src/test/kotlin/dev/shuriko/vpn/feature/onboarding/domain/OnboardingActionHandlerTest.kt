package dev.shuriko.vpn.feature.onboarding.domain

import com.revenuecat.purchases.PurchasesError
import com.revenuecat.purchases.PurchasesErrorCode
import com.revenuecat.purchases.models.Period
import com.revenuecat.purchases.models.Price
import com.revenuecat.purchases.models.PricingPhase
import com.revenuecat.purchases.models.RecurrenceMode
import dev.shuriko.vpn.app.model.AppScreen
import dev.shuriko.vpn.app.model.AppUiState
import dev.shuriko.vpn.core.analytics.OnboardingAnalyticsTracker
import dev.shuriko.vpn.core.billing.BillingCoordinator
import dev.shuriko.vpn.core.billing.RevenueCatBilling
import dev.shuriko.vpn.core.billing.RevenueCatPreloadCache
import dev.shuriko.vpn.core.billing.StripeBilling
import dev.shuriko.vpn.feature.auth.data.AuthRepository
import dev.shuriko.vpn.feature.home.model.HomeViewMode
import dev.shuriko.vpn.feature.onboarding.model.OnboardingPaywallState
import dev.shuriko.vpn.feature.onboarding.model.OnboardingStep
import dev.shuriko.vpn.feature.onboarding.model.VpnUseCase
import dev.shuriko.vpn.testutil.AndroidTestFixtures.createPreferencesStore
import dev.shuriko.vpn.testutil.AndroidTestFixtures.fakeLocalizedString
import dev.shuriko.vpn.testutil.AndroidTestFixtures.makeTestCustomerInfo
import dev.shuriko.vpn.testutil.AndroidTestFixtures.makeTestOffering
import dev.shuriko.vpn.testutil.AndroidTestFixtures.makeTestPackage
import dev.shuriko.vpn.testutil.AndroidTestFixtures.makeTestStoreTransaction
import dev.shuriko.vpn.testutil.AndroidTestFixtures.waitUntil
import dev.shuriko.vpn.testutil.FakeControlApiServer
import dev.shuriko.vpn.testutil.FakeSubscriptionOption
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class OnboardingActionHandlerTest {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Unconfined)

    @AfterTest
    fun tearDown() = scope.cancel()

    private class RecordingAnalytics : OnboardingAnalyticsTracker {
        val events = mutableListOf<String>()
        override fun trackStepViewed(stepName: String, stepIndex: Int) { events += "viewed:$stepName" }
        override fun trackStepCompleted(stepName: String, stepIndex: Int, extras: Map<String, String>) { events += "completed:$stepName" }
        override fun trackStepSkipped(stepName: String, stepIndex: Int) { events += "skipped:$stepName" }
        override fun trackPaywallViewed(offeringId: String?, dismissible: Boolean) { events += "paywall_viewed:$offeringId" }
        override fun trackTrialStarted(productId: String, packageId: String, trialPeriod: String) { events += "trial:$productId" }
        override fun trackPurchaseCompleted(productId: String, packageId: String, hasTrial: Boolean, hasIntroOffer: Boolean, introDiscountPercent: Int?) { events += "purchased:$productId" }
        override fun trackRestoreCompleted(hasActivePro: Boolean, source: String) { events += "restore:$hasActivePro:$source" }
        override fun trackPaywallDismissed(offeringId: String?) { events += "dismissed:$offeringId" }
    }

    @Test
    fun navigatesThroughAllFiveOnboardingStepsPersistsPreferencesAndLogsAnalytics() {
        FakeControlApiServer { req ->
            if (req.path == "/v1/accounts/guest") {
                201 to """{"token":"guest-1","account":{"plan":"free","isGuest":true}}"""
            } else {
                404 to "{}"
            }
        }.use { server ->
            val api = server.createControlApi()
            val prefs = createPreferencesStore()
            val state = MutableStateFlow(AppUiState(screen = AppScreen.ONBOARDING))
            val analytics = RecordingAnalytics()
            val rcBilling = RevenueCatBilling(api)
            val stripeBilling = StripeBilling(api)
            var refreshedServers = 0

            val handler = OnboardingActionHandler(
                scope = scope,
                uiState = state,
                prefs = prefs,
                authRepository = AuthRepository(api, prefs),
                billingCoordinator = BillingCoordinator(api),
                analytics = analytics,
                hasSession = { !api.session.isNullOrBlank() },
                localizedString = fakeLocalizedString(),
                resolveLocale = { java.util.Locale.US },
                onServersRefreshNeeded = { refreshedServers++ },
                onQuotaSnapshot = { _, _ -> },
            )

            // Deduplicates duplicate step displays
            handler.onStepDisplayed(OnboardingStep.VALUE_PROP)
            handler.onStepDisplayed(OnboardingStep.VALUE_PROP)
            assertEquals(1, analytics.events.count { it == "viewed:value_prop" })

            handler.openLoginFromOnboarding()
            assertEquals(AppScreen.AUTH, state.value.screen)
            assertTrue(state.value.authReturnToOnboarding)
            handler.returnToOnboardingFromAuth()
            assertEquals(AppScreen.ONBOARDING, state.value.screen)
            assertFalse(state.value.authReturnToOnboarding)

            handler.advanceFromValueProp()
            assertEquals(OnboardingStep.PERSONALIZATION, state.value.onboarding.currentStep)

            handler.toggleUseCase(VpnUseCase.PRIVACY)
            handler.toggleUseCase(VpnUseCase.STREAMING)
            handler.toggleUseCase(VpnUseCase.STREAMING)
            assertEquals(setOf(VpnUseCase.PRIVACY), state.value.onboarding.selectedUseCases)

            handler.continueFromPersonalization(rcBilling)
            assertEquals(setOf("privacy"), prefs.onboardingUseCases)
            assertEquals(OnboardingStep.TRUST, state.value.onboarding.currentStep)

            handler.continueFromTrust()
            assertEquals(OnboardingStep.PERMISSIONS, state.value.onboarding.currentStep)

            handler.syncInitialPermissionStates(vpnGranted = true, notificationsGranted = false)
            handler.onNotificationPermissionResult(granted = true)
            assertTrue(state.value.onboarding.vpnPermissionGranted)
            assertTrue(state.value.onboarding.notificationPermissionGranted)

            assertTrue(handler.navigateBackStep())
            assertEquals(OnboardingStep.TRUST, state.value.onboarding.currentStep)
            handler.continueFromTrust()

            handler.continueFromPermissions(skipped = false, revenueCatBilling = rcBilling)
            assertEquals(OnboardingStep.PAYWALL, state.value.onboarding.currentStep)
            assertTrue(prefs.vpnDisclosureAccepted)

            handler.dismissPaywallToFree(rcBilling, stripeBilling) { _, _, _ -> }
            waitUntil { state.value.isGuest && refreshedServers == 1 }
            assertEquals(AppScreen.HOME, state.value.screen)
            assertTrue(prefs.onboardingCompleted)
            assertTrue(state.value.isGuest)
            assertEquals(HomeViewMode.MAP, state.value.homeViewMode)
            assertEquals(1, refreshedServers)
        }
    }

    @Test
    fun purchaseAndRestoreCallbacksTransitionToHomeOrSurfaceErrorsCleanly() {
        FakeControlApiServer { req ->
            when (req.path) {
                "/v1/accounts/guest" -> 201 to """{"token":"guest-pro","account":{"plan":"free","isGuest":true}}"""
                "/v1/billing/revenuecat/sync" -> 200 to """{"plan":"paid"}"""
                else -> 404 to "{}"
            }
        }.use { server ->
            val api = server.createControlApi()
            val prefs = createPreferencesStore()
            val state = MutableStateFlow(AppUiState(screen = AppScreen.ONBOARDING))
            val analytics = RecordingAnalytics()
            val rcBilling = RevenueCatBilling(api)
            val stripeBilling = StripeBilling(api)

            val handler = OnboardingActionHandler(
                scope = scope,
                uiState = state,
                prefs = prefs,
                authRepository = AuthRepository(api, prefs),
                billingCoordinator = BillingCoordinator(api),
                analytics = analytics,
                hasSession = { !api.session.isNullOrBlank() },
                localizedString = fakeLocalizedString(),
                resolveLocale = { java.util.Locale.US },
                onServersRefreshNeeded = {},
                onQuotaSnapshot = { _, _ -> },
            )

            // Preloaded offering loads synchronously
            val trialPhase = PricingPhase(
                billingPeriod = Period(7, Period.Unit.DAY, "P7D"),
                recurrenceMode = RecurrenceMode.FINITE_RECURRING,
                billingCycleCount = 1,
                price = Price("$0.00", 0L, "USD"),
            )
            val fullPhase = PricingPhase(
                billingPeriod = Period(1, Period.Unit.YEAR, "P1Y"),
                recurrenceMode = RecurrenceMode.INFINITE_RECURRING,
                billingCycleCount = null,
                price = Price("$49.99", 49_990_000L, "USD"),
            )
            val opt = FakeSubscriptionOption("yearly-trial", listOf(trialPhase, fullPhase))
            val pkg = makeTestPackage(options = listOf(opt), defaultOption = opt)
            val offering = makeTestOffering("default", listOf(pkg))
            RevenueCatPreloadCache.publishOffering(offering)

            handler.loadPaywallOffering(rcBilling, forceRefresh = false)
            assertTrue(state.value.onboarding.paywallState is OnboardingPaywallState.Ready)

            // Cancelled purchase clears busy flag without error
            handler.onPaywallPurchaseStarted(pkg)
            assertTrue(state.value.onboarding.paywallBusy)
            handler.onPaywallPurchaseCancelled()
            assertFalse(state.value.onboarding.paywallBusy)

            // Purchase error shows non-empty message, cancelled error clears message
            handler.onPaywallPurchaseError(PurchasesError(PurchasesErrorCode.NetworkError, "net"), rcBilling)
            assertTrue(state.value.onboarding.paywallStatusIsError)
            assertNotNull(state.value.onboarding.paywallStatusMessage)
            handler.onPaywallPurchaseError(PurchasesError(PurchasesErrorCode.PurchaseCancelledError, "cancel"), rcBilling)
            assertNull(state.value.onboarding.paywallStatusMessage)

            // Restore with no active sub shows informational status
            handler.onPaywallRestoreStarted()
            handler.onPaywallRestoreCompleted(makeTestCustomerInfo(hasActivePro = false), rcBilling, stripeBilling) { _, _, _ -> }
            assertFalse(state.value.onboarding.paywallBusy)
            assertFalse(state.value.onboarding.paywallStatusIsError)
            assertNotNull(state.value.onboarding.paywallStatusMessage)

            // Purchase completion finishes onboarding to Home with paid plan
            handler.onPaywallPurchaseStarted(pkg)
            handler.onPaywallPurchaseCompleted(
                customerInfo = makeTestCustomerInfo(hasActivePro = true),
                storeTransaction = makeTestStoreTransaction(),
                revenueCatBilling = rcBilling,
                stripeBilling = stripeBilling,
                runtimeSync = { _, _, _ -> },
            )
            waitUntil { state.value.screen == AppScreen.HOME && state.value.isGuest }
            assertEquals(AppScreen.HOME, state.value.screen)
            assertEquals("paid", state.value.plan)
            assertTrue(analytics.events.contains("trial:shuriko_pro_yearly"))
            assertTrue(analytics.events.contains("purchased:shuriko_pro_yearly"))
        }
    }
}
