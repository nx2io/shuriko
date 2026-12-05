package dev.shuriko.vpn.feature.onboarding.ui

import android.app.Activity
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import com.revenuecat.purchases.CustomerInfo
import com.revenuecat.purchases.Package
import com.revenuecat.purchases.PurchasesError
import com.revenuecat.purchases.models.StoreTransaction
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.ui.components.WagaraMask
import dev.shuriko.vpn.core.ui.components.WagaraPattern
import dev.shuriko.vpn.core.ui.components.wagaraBackground
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import dev.shuriko.vpn.core.ui.theme.SpaceGroteskFontFamily
import dev.shuriko.vpn.feature.onboarding.model.OnboardingPaywallState
import dev.shuriko.vpn.feature.onboarding.model.OnboardingStep
import dev.shuriko.vpn.feature.onboarding.model.OnboardingUiState
import dev.shuriko.vpn.feature.onboarding.model.VpnUseCase

@Composable
fun OnboardingFlowScreen(
    activity: Activity,
    state: OnboardingUiState,
    hapticFeedback: Boolean = true,
    onStepDisplayed: (OnboardingStep) -> Unit,
    onBackStep: () -> Unit,
    onAdvanceValueProp: () -> Unit,
    onOpenLogin: () -> Unit,
    onToggleUseCase: (VpnUseCase) -> Unit,
    onContinuePersonalization: () -> Unit,
    onSkipPersonalization: () -> Unit,
    onContinueTrust: () -> Unit,
    onSyncInitialPermissions: (vpnGranted: Boolean, notificationsGranted: Boolean) -> Unit,
    onVpnPermissionResult: (Boolean) -> Unit,
    onNotificationPermissionResult: (Boolean) -> Unit,
    onContinuePermissions: (skipped: Boolean) -> Unit,
    onRetryPaywallOfferings: () -> Unit,
    onPaywallPurchaseStarted: (Package) -> Unit,
    onPaywallPurchaseCompleted: (CustomerInfo, StoreTransaction) -> Unit,
    onPaywallPurchaseCancelled: () -> Unit,
    onPaywallPurchaseError: (PurchasesError) -> Unit,
    onPaywallRestoreStarted: () -> Unit,
    onPaywallRestoreCompleted: (CustomerInfo) -> Unit,
    onPaywallRestoreError: (PurchasesError) -> Unit,
    onRestorePurchasesFallback: () -> Unit,
    onDismissPaywall: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val step = state.currentStep

    LaunchedEffect(step) {
        onStepDisplayed(step)
    }

    val allowBackNavigation = when (step) {
        OnboardingStep.VALUE_PROP -> false
        OnboardingStep.PAYWALL -> state.paywallDismissible && !state.paywallBusy
        else -> true
    }

    BackHandler(enabled = allowBackNavigation || (step == OnboardingStep.PAYWALL && !state.paywallDismissible)) {
        if (allowBackNavigation) {
            onBackStep()
        }
    }

    val isFullScreenPaywall = step == OnboardingStep.PAYWALL && state.paywallState is OnboardingPaywallState.Ready

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.canvas)
            .then(
                if (isFullScreenPaywall) {
                    Modifier
                } else {
                    Modifier.wagaraBackground(
                        pattern = WagaraPattern.ASANOHA,
                        strokeColor = colors.wagaraStroke,
                        mask = WagaraMask.TOP_FADE,
                        maxAlpha = if (colors.isDark) 0.042f else 0.050f,
                        tileSize = 42.dp,
                    )
                },
            ),
        contentAlignment = Alignment.TopCenter,
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .windowInsetsPadding(WindowInsets.safeDrawing)
                .then(
                    if (isFullScreenPaywall) {
                        Modifier
                    } else {
                        Modifier.widthIn(max = dimens.maxContentWidth)
                    },
                ),
        ) {
            if (!isFullScreenPaywall) {
                OnboardingTopChrome(
                    step = step,
                    canGoBack = allowBackNavigation,
                    showPaywallClose = step == OnboardingStep.PAYWALL && state.paywallDismissible,
                    isBusy = state.paywallBusy,
                    onBack = onBackStep,
                    onDismissPaywall = onDismissPaywall,
                )
            }

            AnimatedContent(
                targetState = step,
                transitionSpec = {
                    val forward = targetState.ordinal >= initialState.ordinal
                    val slideSpec = tween<androidx.compose.ui.unit.IntOffset>(
                        durationMillis = 280,
                        easing = FastOutSlowInEasing,
                    )
                    val fadeSpec = tween<Float>(durationMillis = 220, easing = FastOutSlowInEasing)
                    if (forward) {
                        (slideInHorizontally(slideSpec) { it / 3 } + fadeIn(fadeSpec)) togetherWith
                            (slideOutHorizontally(slideSpec) { -it / 4 } + fadeOut(fadeSpec))
                    } else {
                        (slideInHorizontally(slideSpec) { -it / 3 } + fadeIn(fadeSpec)) togetherWith
                            (slideOutHorizontally(slideSpec) { it / 4 } + fadeOut(fadeSpec))
                    }
                },
                label = "onboarding-step-transition",
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
            ) { currentStep ->
                when (currentStep) {
                    OnboardingStep.VALUE_PROP -> ValuePropStep(
                        onGetStarted = onAdvanceValueProp,
                        onOpenLogin = onOpenLogin,
                    )

                    OnboardingStep.PERSONALIZATION -> PersonalizationStep(
                        selectedUseCases = state.selectedUseCases,
                        hapticFeedback = hapticFeedback,
                        onToggleUseCase = onToggleUseCase,
                        onContinue = onContinuePersonalization,
                        onSkip = onSkipPersonalization,
                    )

                    OnboardingStep.TRUST -> TrustStep(
                        onContinue = onContinueTrust,
                    )

                    OnboardingStep.PERMISSIONS -> OnboardingPermissionsStep(
                        activity = activity,
                        vpnGranted = state.vpnPermissionGranted,
                        vpnDeclined = state.vpnPermissionDeclined,
                        notificationsGranted = state.notificationPermissionGranted,
                        notificationsDeclined = state.notificationPermissionDeclined,
                        onSyncInitialPermissions = onSyncInitialPermissions,
                        onVpnPermissionResult = onVpnPermissionResult,
                        onNotificationPermissionResult = onNotificationPermissionResult,
                        onContinue = { onContinuePermissions(false) },
                        onSkip = { onContinuePermissions(true) },
                    )

                    OnboardingStep.PAYWALL -> OnboardingPaywallStep(
                        state = state,
                        onRetry = onRetryPaywallOfferings,
                        onPurchaseStarted = onPaywallPurchaseStarted,
                        onPurchaseCompleted = onPaywallPurchaseCompleted,
                        onPurchaseCancelled = onPaywallPurchaseCancelled,
                        onPurchaseError = onPaywallPurchaseError,
                        onRestoreStarted = onPaywallRestoreStarted,
                        onRestoreCompleted = onPaywallRestoreCompleted,
                        onRestoreError = onPaywallRestoreError,
                        onRestoreFallback = onRestorePurchasesFallback,
                        onDismiss = onDismissPaywall,
                    )
                }
            }
        }
    }
}

@Composable
private fun OnboardingTopChrome(
    step: OnboardingStep,
    canGoBack: Boolean,
    showPaywallClose: Boolean,
    isBusy: Boolean,
    onBack: () -> Unit,
    onDismissPaywall: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val isPaywallStep = step == OnboardingStep.PAYWALL

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(
                horizontal = dimens.screenHorizontal,
                vertical = if (isPaywallStep) dimens.xs else dimens.sm,
            ),
        verticalArrangement = Arrangement.spacedBy(if (isPaywallStep) 0.dp else dimens.md),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Box(
                modifier = Modifier.size(dimens.headerIconSize),
                contentAlignment = Alignment.CenterStart,
            ) {
                androidx.compose.animation.AnimatedVisibility(
                    visible = canGoBack,
                    enter = fadeIn(tween(180)),
                    exit = fadeOut(tween(160)),
                ) {
                    val backCd = stringResource(R.string.cd_navigate_back)
                    Box(
                        modifier = Modifier
                            .minimumInteractiveComponentSize()
                            .size(dimens.headerIconSize)
                            .clip(MaterialTheme.shapes.small)
                            .background(colors.surface)
                            .border(
                                width = dimens.hairlineBorder,
                                color = colors.cardHighlight,
                                shape = MaterialTheme.shapes.small,
                            )
                            .clickable(
                                enabled = !isBusy,
                                role = Role.Button,
                                onClickLabel = backCd,
                                onClick = onBack,
                            )
                            .testTag("onboarding_back_button"),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                            contentDescription = backCd,
                            tint = colors.textPrimary,
                            modifier = Modifier.size(dimens.headerIconGlyph),
                        )
                    }
                }
            }

            if (!isPaywallStep) {
                Text(
                    text = stringResource(
                        R.string.onboarding_step_indicator,
                        step.stepNumber,
                        OnboardingStep.totalSteps,
                    ),
                    style = MaterialTheme.typography.labelMedium.copy(
                        fontFamily = SpaceGroteskFontFamily,
                        fontFeatureSettings = "tnum",
                    ),
                    color = colors.textMuted,
                    modifier = Modifier.testTag("onboarding_step_counter"),
                )
            } else {
                Spacer(Modifier.weight(1f))
            }

            Box(
                modifier = Modifier.size(dimens.headerIconSize),
                contentAlignment = Alignment.CenterEnd,
            ) {
                androidx.compose.animation.AnimatedVisibility(
                    visible = showPaywallClose,
                    enter = fadeIn(tween(180)),
                    exit = fadeOut(tween(160)),
                ) {
                    val closeCd = stringResource(R.string.onboarding_cd_close_paywall)
                    Box(
                        modifier = Modifier
                            .minimumInteractiveComponentSize()
                            .size(dimens.headerIconSize)
                            .clip(MaterialTheme.shapes.small)
                            .background(colors.surface)
                            .border(
                                width = dimens.hairlineBorder,
                                color = colors.cardHighlight,
                                shape = MaterialTheme.shapes.small,
                            )
                            .clickable(
                                enabled = !isBusy,
                                role = Role.Button,
                                onClickLabel = closeCd,
                                onClick = onDismissPaywall,
                            )
                            .testTag("onboarding_paywall_close_button"),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = Icons.Filled.Close,
                            contentDescription = closeCd,
                            tint = colors.textSecondary,
                            modifier = Modifier.size(dimens.headerIconGlyph),
                        )
                    }
                }
            }
        }

        if (!isPaywallStep) {
            // Segmented 5-step progress indicator (Steps 1–4 only)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("onboarding_progress_bar"),
                horizontalArrangement = Arrangement.spacedBy(dimens.sm),
            ) {
                OnboardingStep.entries.forEach { item ->
                    val filledTarget = if (item.ordinal <= step.ordinal) 1f else 0f
                    val fillProgress by animateFloatAsState(
                        targetValue = filledTarget,
                        animationSpec = tween(durationMillis = 260, easing = FastOutSlowInEasing),
                        label = "onboarding-segment-${item.stepNumber}",
                    )
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .height(4.dp)
                            .clip(CircleShape)
                            .background(colors.surfaceHigh),
                    ) {
                        if (fillProgress > 0.01f) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth(fillProgress)
                                    .height(4.dp)
                                    .clip(CircleShape)
                                    .background(
                                        if (item.ordinal == step.ordinal) colors.crimsonBright else colors.crimson,
                                    ),
                            )
                        }
                    }
                }
            }
        }
    }
}
