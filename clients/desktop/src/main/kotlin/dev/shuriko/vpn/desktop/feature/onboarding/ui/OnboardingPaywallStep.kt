package dev.shuriko.vpn.desktop.feature.onboarding.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.connect.BillingInterval
import dev.shuriko.vpn.desktop.app.model.DesktopAppUiState
import dev.shuriko.vpn.desktop.app.model.DesktopProPlansState
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.i18n.desktopStringOrLiteral
import dev.shuriko.vpn.desktop.core.ui.components.DesktopLegalAgreementText
import dev.shuriko.vpn.desktop.core.ui.components.DesktopStatusWarningBanner
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopActionButton
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopButtonTier
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopHankoSealBadge
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens
import dev.shuriko.vpn.desktop.feature.pro.ui.DesktopProBenefitsList
import dev.shuriko.vpn.desktop.feature.pro.ui.DesktopProCheckoutLinkActions
import dev.shuriko.vpn.desktop.feature.pro.ui.DesktopProPlanSelector
import dev.shuriko.vpn.desktop.feature.pro.ui.desktopProSubscribeCtaLabel

@Composable
internal fun OnboardingPaywallStep(
    uiState: DesktopAppUiState,
    onSelectInterval: (BillingInterval) -> Unit,
    onRetryPlans: () -> Unit,
    onSubscribe: () -> Unit,
    onOpenCheckoutLink: () -> Unit = onSubscribe,
    onCopyCheckoutLink: () -> Boolean = { false },
    onVerify: () -> Unit,
    onContinueFree: () -> Unit,
    onOpenTerms: () -> Unit,
    onOpenPrivacy: () -> Unit,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    DesktopHankoSealBadge(glyph = "極", size = 48.dp)
    Spacer(Modifier.height(14.dp))
    Text(
        text = desktopString("onboarding_paywall_title"),
        style = MaterialTheme.typography.headlineLarge,
        color = colors.textPrimary,
        textAlign = TextAlign.Center,
    )
    Spacer(Modifier.height(8.dp))
    Text(
        text = desktopString("onboarding_paywall_subtitle"),
        style = MaterialTheme.typography.bodyMedium,
        color = colors.textSecondary,
        textAlign = TextAlign.Center,
    )
    Spacer(Modifier.height(16.dp))

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.large)
            .background(colors.surface)
            .border(1.dp, colors.borderSubtle, MaterialTheme.shapes.large)
            .padding(14.dp),
    ) {
        DesktopProBenefitsList()
    }

    Spacer(Modifier.height(14.dp))

    DesktopProPlanSelector(
        plansState = uiState.proPlansState,
        selectedInterval = uiState.selectedBillingInterval,
        onSelectInterval = onSelectInterval,
        onRetry = onRetryPlans,
        onOpenCheckoutLink = onOpenCheckoutLink,
        onCopyCheckoutLink = onCopyCheckoutLink,
    )

    if (uiState.proPolling && !uiState.proMessage.isNullOrBlank()) {
        Spacer(Modifier.height(10.dp))
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(MaterialTheme.shapes.large)
                .background(colors.surfaceHigh)
                .border(1.dp, colors.border, MaterialTheme.shapes.large)
                .padding(horizontal = 14.dp, vertical = 12.dp)
                .testTag("onboarding_paywall_polling_banner"),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                CircularProgressIndicator(
                    modifier = Modifier.size(16.dp),
                    color = colors.crimsonBright,
                    strokeWidth = 2.dp,
                )
                Text(
                    text = desktopStringOrLiteral(uiState.proMessage),
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.textPrimary,
                )
            }
            val activeCheckoutUrl = uiState.proCheckoutUrl
            if (!activeCheckoutUrl.isNullOrBlank() &&
                uiState.proPlansState !is DesktopProPlansState.WebPurchaseLink
            ) {
                DesktopProCheckoutLinkActions(
                    checkoutUrl = activeCheckoutUrl,
                    onOpenLink = onOpenCheckoutLink,
                    onCopyLink = onCopyCheckoutLink,
                )
            }
        }
    } else if (!uiState.proMessage.isNullOrBlank()) {
        Spacer(Modifier.height(10.dp))
        DesktopStatusWarningBanner(
            message = desktopStringOrLiteral(uiState.proMessage),
            isError = uiState.proError,
        )
    }

    Spacer(Modifier.height(16.dp))

    val catalog = (uiState.proPlansState as? DesktopProPlansState.Ready)?.catalog
    val ctaLabel = desktopProSubscribeCtaLabel(catalog, uiState.selectedBillingInterval)

    DesktopActionButton(
        text = ctaLabel,
        tier = DesktopButtonTier.HERO_PRIMARY,
        loading = uiState.proBusy,
        enabled = !uiState.proBusy,
        onClick = onSubscribe,
        testTag = "onboarding_paywall_subscribe_button",
    )

    Spacer(Modifier.height(8.dp))

    DesktopActionButton(
        text = desktopString("pro_check_status"),
        tier = DesktopButtonTier.SECONDARY_OUTLINED,
        enabled = !uiState.proBusy,
        onClick = onVerify,
        testTag = "onboarding_paywall_verify_button",
    )

    Spacer(Modifier.height(6.dp))

    DesktopActionButton(
        text = desktopString("onboarding_paywall_dismiss_free"),
        tier = DesktopButtonTier.QUIET_TEXT,
        onClick = onContinueFree,
        testTag = "onboarding_paywall_continue_free_button",
    )

    Spacer(Modifier.height(6.dp))
    DesktopLegalAgreementText(onOpenTerms = onOpenTerms, onOpenPrivacy = onOpenPrivacy)
}
