package dev.shuriko.vpn.desktop.app.model

import dev.shuriko.vpn.desktop.core.network.DesktopGoogleOAuthPurpose
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DesktopAppModelsTest {

    @Test
    fun showProUpgradeBadgeRequiresCheckedSubscriptionAndNonPaidPlan() {
        assertFalse(DesktopAppUiState(subscriptionChecked = false, plan = "free").showProUpgradeBadge)
        assertTrue(DesktopAppUiState(subscriptionChecked = true, plan = "free").showProUpgradeBadge)
        assertFalse(DesktopAppUiState(subscriptionChecked = true, plan = "paid").showProUpgradeBadge)
    }

    @Test
    fun googleBrowserStateAccessorsFilterByPurpose() {
        val loginState = DesktopAppUiState(
            googleBrowserState = DesktopGoogleBrowserState(DesktopGoogleOAuthPurpose.LOGIN, "https://accounts.google.com/a"),
        )
        assertNotNull(loginState.authGoogleState)
        assertNull(loginState.upgradeGoogleState)
        assertNull(loginState.deleteGoogleState)

        val upgradeState = DesktopAppUiState(
            googleBrowserState = DesktopGoogleBrowserState(DesktopGoogleOAuthPurpose.UPGRADE, "https://accounts.google.com/b"),
        )
        assertNull(upgradeState.authGoogleState)
        assertNotNull(upgradeState.upgradeGoogleState)
        assertNull(upgradeState.deleteGoogleState)

        val deleteState = DesktopAppUiState(
            googleBrowserState = DesktopGoogleBrowserState(DesktopGoogleOAuthPurpose.DELETE, "https://accounts.google.com/c"),
        )
        assertNull(deleteState.authGoogleState)
        assertNull(deleteState.upgradeGoogleState)
        assertNotNull(deleteState.deleteGoogleState)
    }

    @Test
    fun useGoogleReauthForDeleteIsTrueOnlyForPasswordlessNonGuestGoogleAccounts() {
        assertTrue(DesktopAppUiState(isGuest = false, hasPassword = false, googleLinked = true).useGoogleReauthForDelete)
        assertFalse(DesktopAppUiState(isGuest = true, hasPassword = false, googleLinked = true).useGoogleReauthForDelete)
        assertFalse(DesktopAppUiState(isGuest = false, hasPassword = true, googleLinked = true).useGoogleReauthForDelete)
        assertFalse(DesktopAppUiState(isGuest = false, hasPassword = false, googleLinked = false).useGoogleReauthForDelete)
        assertEquals(5, DesktopOnboardingStep.TOTAL_STEPS)
    }
}
