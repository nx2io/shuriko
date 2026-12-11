package dev.shuriko.vpn.desktop.feature.onboarding.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Close
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.connect.BillingInterval
import dev.shuriko.vpn.connect.TargetOs
import dev.shuriko.vpn.desktop.app.model.DesktopAppUiState
import dev.shuriko.vpn.desktop.app.model.DesktopOnboardingStep
import dev.shuriko.vpn.desktop.app.model.DesktopVpnUseCase
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.ui.components.DesktopCircleIconButton
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopWagaraMask
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopWagaraPattern
import dev.shuriko.vpn.desktop.core.ui.craft.desktopWagaraBackground
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens

@Composable
fun DesktopOnboardingScreen(
    uiState: DesktopAppUiState,
    hostOs: TargetOs,
    onStepChange: (DesktopOnboardingStep) -> Unit,
    onToggleUseCase: (DesktopVpnUseCase) -> Unit,
    onInstallWireGuard: () -> Unit,
    onRecheckWireGuard: () -> Unit,
    onSelectInterval: (BillingInterval) -> Unit,
    onRetryPlans: () -> Unit,
    onSubscribeWeb: () -> Unit,
    onOpenCheckoutLink: () -> Unit = onSubscribeWeb,
    onCopyCheckoutLink: () -> Boolean = { false },
    onVerifySubscription: () -> Unit,
    onCompleteOnboardingFree: () -> Unit,
    onOpenLogin: () -> Unit,
    onOpenTerms: () -> Unit,
    onOpenPrivacy: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    val step = uiState.onboardingStep

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(colors.canvas)
            .desktopWagaraBackground(
                pattern = DesktopWagaraPattern.ASANOHA,
                strokeColor = colors.wagaraStroke,
                mask = DesktopWagaraMask.TOP_FADE,
                maxAlpha = if (colors.isDark) 0.040f else 0.050f,
                tileSize = 44.dp,
            ),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        // Top header: back button, segmented progress bar, close/skip button
        Row(
            modifier = Modifier
                .widthIn(max = 560.dp)
                .fillMaxWidth()
                .padding(horizontal = 20.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (step != DesktopOnboardingStep.VALUE_PROP) {
                DesktopCircleIconButton(
                    icon = Icons.AutoMirrored.Filled.ArrowBack,
                    contentDescription = desktopString("cd_navigate_back"),
                    onClick = {
                        val prev = DesktopOnboardingStep.entries.getOrNull(step.index - 1)
                        if (prev != null) onStepChange(prev)
                    },
                    size = 38.dp,
                    iconSize = 18.dp,
                    testTag = "onboarding_back_button",
                )
            } else {
                Spacer(Modifier.size(38.dp))
            }

            Row(
                modifier = Modifier
                    .weight(1f)
                    .padding(horizontal = 16.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                for (i in 0 until DesktopOnboardingStep.TOTAL_STEPS) {
                    val active = i <= step.index
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .height(4.dp)
                            .clip(RoundedCornerShape(999.dp))
                            .background(if (active) colors.crimson else colors.surfaceHigh),
                    )
                }
            }

            if (step == DesktopOnboardingStep.PAYWALL) {
                DesktopCircleIconButton(
                    icon = Icons.Filled.Close,
                    contentDescription = desktopString("onboarding_cd_close_paywall"),
                    onClick = onCompleteOnboardingFree,
                    size = 38.dp,
                    iconSize = 18.dp,
                    testTag = "onboarding_close_paywall_button",
                )
            } else {
                Spacer(Modifier.size(38.dp))
            }
        }

        Column(
            modifier = Modifier
                .weight(1f)
                .widthIn(max = 560.dp)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 24.dp, vertical = 8.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            when (step) {
                DesktopOnboardingStep.VALUE_PROP -> OnboardingValuePropStep(
                    onGetStarted = { onStepChange(DesktopOnboardingStep.PERSONALIZATION) },
                    onOpenLogin = onOpenLogin,
                )
                DesktopOnboardingStep.PERSONALIZATION -> OnboardingPersonalizationStep(
                    selected = uiState.selectedUseCases,
                    onToggle = onToggleUseCase,
                    onContinue = { onStepChange(DesktopOnboardingStep.TRUST) },
                    onSkip = { onStepChange(DesktopOnboardingStep.TRUST) },
                )
                DesktopOnboardingStep.TRUST -> OnboardingTrustStep(
                    onContinue = { onStepChange(DesktopOnboardingStep.PERMISSIONS) },
                )
                DesktopOnboardingStep.PERMISSIONS -> OnboardingDesktopReadinessStep(
                    wireGuardInstalled = uiState.wireGuardInstalled,
                    wireGuardInstalling = uiState.wireGuardInstalling,
                    wireGuardInstallMessage = uiState.wireGuardInstallMessage,
                    wireGuardInstallError = uiState.wireGuardInstallError,
                    hostOs = hostOs,
                    onInstallWireGuard = onInstallWireGuard,
                    onRecheck = onRecheckWireGuard,
                    onContinue = { onStepChange(DesktopOnboardingStep.PAYWALL) },
                    onSkip = { onStepChange(DesktopOnboardingStep.PAYWALL) },
                )
                DesktopOnboardingStep.PAYWALL -> OnboardingPaywallStep(
                    uiState = uiState,
                    onSelectInterval = onSelectInterval,
                    onRetryPlans = onRetryPlans,
                    onSubscribe = onSubscribeWeb,
                    onOpenCheckoutLink = onOpenCheckoutLink,
                    onCopyCheckoutLink = onCopyCheckoutLink,
                    onVerify = onVerifySubscription,
                    onContinueFree = onCompleteOnboardingFree,
                    onOpenTerms = onOpenTerms,
                    onOpenPrivacy = onOpenPrivacy,
                )
            }
            Spacer(Modifier.height(20.dp))
        }
    }
}
