package dev.shuriko.vpn.feature.onboarding.model

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class OnboardingModelsTest {

    @Test
    fun onboardingStepsAdvanceAndRewindInOrder() {
        assertEquals(5, OnboardingStep.totalSteps)
        assertEquals(1, OnboardingStep.VALUE_PROP.stepNumber)
        assertNull(OnboardingStep.VALUE_PROP.previous())
        assertEquals(OnboardingStep.PERSONALIZATION, OnboardingStep.VALUE_PROP.next())

        assertEquals(OnboardingStep.VALUE_PROP, OnboardingStep.PERSONALIZATION.previous())
        assertEquals(OnboardingStep.TRUST, OnboardingStep.PERSONALIZATION.next())

        assertEquals(OnboardingStep.PERSONALIZATION, OnboardingStep.TRUST.previous())
        assertEquals(OnboardingStep.PERMISSIONS, OnboardingStep.TRUST.next())

        assertEquals(OnboardingStep.TRUST, OnboardingStep.PERMISSIONS.previous())
        assertEquals(OnboardingStep.PAYWALL, OnboardingStep.PERMISSIONS.next())

        assertEquals(OnboardingStep.PERMISSIONS, OnboardingStep.PAYWALL.previous())
        assertNull(OnboardingStep.PAYWALL.next())
        assertEquals(5, OnboardingStep.PAYWALL.stepNumber)
    }

    @Test
    fun vpnUseCasesRoundTripFromStorageKeys() {
        val keys = setOf("streaming", "public_wifi", "gaming", "unknown_key")
        val restored = VpnUseCase.fromKeys(keys)
        assertEquals(
            setOf(VpnUseCase.STREAMING, VpnUseCase.PUBLIC_WIFI, VpnUseCase.GAMING),
            restored,
        )
    }

    @Test
    fun onboardingUiStateDefaultsToValuePropAndLoadingPaywall() {
        val state = OnboardingUiState()
        assertEquals(OnboardingStep.VALUE_PROP, state.currentStep)
        assertTrue(state.selectedUseCases.isEmpty())
        assertEquals(OnboardingPaywallState.Loading, state.paywallState)
    }
}
