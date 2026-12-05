package dev.shuriko.vpn.app

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.revenuecat.purchases.CustomerInfo
import com.revenuecat.purchases.Offering
import com.revenuecat.purchases.PurchasesError
import com.revenuecat.purchases.models.StoreTransaction
import com.revenuecat.purchases.ui.revenuecatui.Paywall
import com.revenuecat.purchases.ui.revenuecatui.PaywallListener
import com.revenuecat.purchases.ui.revenuecatui.PaywallOptions
import com.revenuecat.purchases.ui.revenuecatui.customercenter.CustomerCenter
import com.revenuecat.purchases.ui.revenuecatui.fonts.CustomFontProvider
import dev.shuriko.vpn.BuildConfig
import dev.shuriko.vpn.R
import dev.shuriko.vpn.app.model.AppScreen
import dev.shuriko.vpn.app.model.AppUiState
import dev.shuriko.vpn.core.billing.RevenueCatBilling
import dev.shuriko.vpn.core.billing.StripeBilling
import dev.shuriko.vpn.core.tunnel.VpnConnectionViewModel
import dev.shuriko.vpn.core.ui.components.AppLaunchLoadingScreen
import dev.shuriko.vpn.core.ui.components.HomeLayoutChooserModal
import dev.shuriko.vpn.core.ui.components.QuotaExceededModal
import dev.shuriko.vpn.core.ui.components.ShurikoConfirmModal
import dev.shuriko.vpn.core.ui.components.ShurikoVpnDisclosureModal
import dev.shuriko.vpn.core.ui.components.UpgradeGuestModal
import dev.shuriko.vpn.core.ui.theme.LocalShurikoLocale
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import dev.shuriko.vpn.core.ui.theme.uiFontFamilyForLanguage

@Composable
internal fun AppModalsHost(
    uiState: AppUiState,
    monthlyUsedBytes: Long,
    showVpnDisclosureModal: Boolean,
    showEssentialPermissionsModal: Boolean,
    appViewModel: VpnAppViewModel,
    onOpenPro: () -> Unit,
    onConfirmUpgradeAccount: () -> Unit,
    onConfirmUpgradeWithGoogle: () -> Unit,
    onConfirmVpnDisclosure: () -> Unit,
    onDismissVpnDisclosure: () -> Unit,
    onConfirmEssentialPermissions: () -> Unit,
    onDismissEssentialPermissions: () -> Unit,
) {
    ShurikoVpnDisclosureModal(
        visible = showVpnDisclosureModal,
        legalBaseUrl = BuildConfig.LEGAL_BASE_URL,
        onConfirm = onConfirmVpnDisclosure,
        onDismiss = onDismissVpnDisclosure,
    )

    ShurikoConfirmModal(
        visible = showEssentialPermissionsModal,
        title = stringResource(R.string.permissions_modal_title),
        message = stringResource(R.string.permissions_modal_message),
        confirmText = stringResource(R.string.common_allow),
        dismissText = stringResource(R.string.common_later),
        confirmTestTag = "essential_permissions_confirm_button",
        dismissTestTag = "essential_permissions_dismiss_button",
        onConfirm = onConfirmEssentialPermissions,
        onDismiss = onDismissEssentialPermissions,
    )

    QuotaExceededModal(
        visible = uiState.quotaExceededModalVisible,
        usedBytes = maxOf(uiState.quotaUsedBytes, monthlyUsedBytes),
        limitBytes = uiState.quotaLimitBytes,
        resetsAtMs = uiState.quotaResetsAtMs,
        onUpgradeToPro = {
            appViewModel.dismissQuotaExceededModal()
            onOpenPro()
        },
        onDismiss = appViewModel::dismissQuotaExceededModal,
    )

    UpgradeGuestModal(
        visible = uiState.upgradeDialogVisible,
        title = if (uiState.upgradeModalForPro) {
            stringResource(R.string.pro_upgrade_modal_title)
        } else {
            stringResource(R.string.settings_upgrade_modal_title)
        },
        message = if (uiState.upgradeModalForPro) {
            stringResource(R.string.pro_upgrade_modal_message)
        } else {
            stringResource(R.string.settings_upgrade_modal_message)
        },
        email = uiState.upgradeEmail,
        password = uiState.upgradePassword,
        loading = uiState.upgradeLoading,
        googleLoading = uiState.upgradeGoogleLoading,
        error = uiState.upgradeError,
        onEmailChange = appViewModel::onUpgradeEmailChange,
        onPasswordChange = appViewModel::onUpgradePasswordChange,
        onConfirm = onConfirmUpgradeAccount,
        onConfirmWithGoogle = onConfirmUpgradeWithGoogle,
        onDismiss = appViewModel::dismissUpgradeDialog,
    )

    HomeLayoutChooserModal(
        visible = uiState.screen == AppScreen.HOME && !uiState.homeLayoutChosen && !uiState.isAppLaunching,
        initialMode = uiState.homeViewMode,
        onConfirmSelection = appViewModel::onHomeViewModeChange,
    )
}

@Composable
internal fun PaywallAndLaunchOverlays(
    uiState: AppUiState,
    appViewModel: VpnAppViewModel,
    tunnelViewModel: VpnConnectionViewModel,
    stripeBilling: StripeBilling,
    revenueCatBilling: RevenueCatBilling,
) {
    val rcSnapshot by revenueCatBilling.snapshot.collectAsStateWithLifecycle()
    val showPaywall = uiState.paywallDialogVisible && uiState.plan != "paid" && revenueCatBilling.isConfigured
    val showCustomerCenter = uiState.customerCenterVisible && revenueCatBilling.isConfigured

    val activeLocale = LocalShurikoLocale.current
    val fontProvider = remember(activeLocale) {
        CustomFontProvider(uiFontFamilyForLanguage(activeLocale.toLanguageTag()))
    }
    val liveOffering = rcSnapshot.currentOffering ?: dev.shuriko.vpn.core.billing.RevenueCatPreloadCache.cachedOffering
    var latchedPaywallOffering by remember { mutableStateOf<Offering?>(liveOffering) }
    val paywallOffering = if (showPaywall) {
        latchedPaywallOffering ?: liveOffering
    } else {
        liveOffering ?: latchedPaywallOffering
    }
    SideEffect {
        val next = if (showPaywall) {
            latchedPaywallOffering ?: liveOffering
        } else {
            liveOffering ?: latchedPaywallOffering
        }
        if (next != null && next != latchedPaywallOffering) {
            latchedPaywallOffering = next
        }
    }

    val paywallOptions = remember(fontProvider, revenueCatBilling, stripeBilling, paywallOffering) {
        PaywallOptions.Builder(
            dismissRequest = { appViewModel.dismissPaywallDialog() },
        )
            .setOffering(paywallOffering)
            .setShouldDisplayDismissButton(true)
            .setFontProvider(fontProvider)
            .setListener(
                object : PaywallListener {
                    override fun onPurchaseCompleted(
                        customerInfo: CustomerInfo,
                        storeTransaction: StoreTransaction,
                    ) {
                        appViewModel.onRevenueCatPurchaseCompleted(
                            customerInfo = customerInfo,
                            revenueCatBilling = revenueCatBilling,
                            stripeBilling = stripeBilling,
                            runtimeSync = tunnelViewModel::syncServerQuota,
                        )
                    }

                    override fun onRestoreCompleted(customerInfo: CustomerInfo) {
                        appViewModel.onRevenueCatRestoreCompleted(
                            customerInfo = customerInfo,
                            revenueCatBilling = revenueCatBilling,
                            stripeBilling = stripeBilling,
                            runtimeSync = tunnelViewModel::syncServerQuota,
                        )
                    }

                    override fun onPurchaseError(error: PurchasesError) {
                        appViewModel.onRevenueCatPaywallError(error, revenueCatBilling)
                    }

                    override fun onRestoreError(error: PurchasesError) {
                        appViewModel.onRevenueCatPaywallError(error, revenueCatBilling)
                    }
                },
            )
            .build()
    }

    BackHandler(enabled = showPaywall) {
        appViewModel.dismissPaywallDialog()
    }

    AnimatedVisibility(
        visible = showPaywall,
        enter = pushOverlayEnterTransition(),
        exit = pushOverlayExitTransition(),
        label = "paywall-overlay",
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(ShurikoTheme.colors.canvas)
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    onClick = {},
                )
                .windowInsetsPadding(WindowInsets.safeDrawing),
        ) {
            Paywall(options = paywallOptions)
        }
    }

    BackHandler(enabled = showCustomerCenter) {
        appViewModel.dismissCustomerCenter(
            revenueCatBilling = revenueCatBilling,
            stripeBilling = stripeBilling,
            runtimeSync = tunnelViewModel::syncServerQuota,
        )
    }

    AnimatedVisibility(
        visible = showCustomerCenter,
        enter = pushOverlayEnterTransition(),
        exit = pushOverlayExitTransition(),
        label = "customer-center-overlay",
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(ShurikoTheme.colors.canvas)
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    onClick = {},
                )
                .windowInsetsPadding(WindowInsets.safeDrawing),
        ) {
            CustomerCenter(
                modifier = Modifier.fillMaxSize(),
                onDismiss = {
                    appViewModel.dismissCustomerCenter(
                        revenueCatBilling = revenueCatBilling,
                        stripeBilling = stripeBilling,
                        runtimeSync = tunnelViewModel::syncServerQuota,
                    )
                },
            )
        }
    }

    AnimatedVisibility(
        visible = uiState.isAppLaunching,
        enter = fadeIn(animationSpec = tween(durationMillis = 120)),
        exit = fadeOut(
            animationSpec = tween(
                durationMillis = 320,
                easing = FastOutSlowInEasing,
            ),
        ),
    ) {
        AppLaunchLoadingScreen()
    }
}
