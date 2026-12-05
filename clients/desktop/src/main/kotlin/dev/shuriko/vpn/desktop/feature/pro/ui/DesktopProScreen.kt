package dev.shuriko.vpn.desktop.feature.pro.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.connect.BillingInterval
import dev.shuriko.vpn.connect.FREE_MONTHLY_QUOTA_BYTES
import dev.shuriko.vpn.desktop.app.model.DesktopAppUiState
import dev.shuriko.vpn.desktop.app.model.DesktopProPlansState
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.i18n.desktopStringOrLiteral
import dev.shuriko.vpn.desktop.core.ui.components.DesktopLegalAgreementText
import dev.shuriko.vpn.desktop.core.ui.components.DesktopScreenTopBar
import dev.shuriko.vpn.desktop.core.ui.components.DesktopStatusWarningBanner
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopActionButton
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopButtonTier
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopHankoSealBadge
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopWagaraMask
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopWagaraPattern
import dev.shuriko.vpn.desktop.core.ui.craft.desktopWagaraBackground
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens
import dev.shuriko.vpn.format.formatQuotaLimitGb

@Composable
fun DesktopProScreen(
    uiState: DesktopAppUiState,
    onBack: () -> Unit,
    onSelectInterval: (BillingInterval) -> Unit,
    onRetryPlans: () -> Unit,
    onSubscribeWeb: () -> Unit,
    onOpenCheckoutLink: () -> Unit = onSubscribeWeb,
    onCopyCheckoutLink: () -> Boolean = { false },
    onVerifyStatus: () -> Unit,
    onManageSubscription: () -> Unit,
    onPromptUpgradeGuest: () -> Unit,
    onOpenTerms: () -> Unit,
    onOpenPrivacy: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    val isPaid = uiState.plan == "paid"
    var showPrivateBillingModal by remember { mutableStateOf(false) }

    val catalog = (uiState.proPlansState as? DesktopProPlansState.Ready)?.catalog
    val freeLimitStr = formatQuotaLimitGb(catalog?.freeMonthlyQuotaBytes ?: FREE_MONTHLY_QUOTA_BYTES)

    Box(modifier = modifier.fillMaxSize().background(colors.canvas)) {
        Column(
            modifier = Modifier.fillMaxSize(),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            DesktopScreenTopBar(
                title = desktopString("pro_title"),
                subtitle = desktopString("pro_subtitle"),
                onBack = onBack,
                modifier = Modifier.widthIn(max = 600.dp),
            )

            Column(
                modifier = Modifier
                    .weight(1f)
                    .widthIn(max = 600.dp)
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 20.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                // Hero card with Hanko 極 seal + Asanoha sheen
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(MaterialTheme.shapes.extraLarge)
                        .background(
                            Brush.verticalGradient(
                                listOf(
                                    colors.crimson.copy(alpha = if (colors.isDark) 0.22f else 0.12f),
                                    colors.surface,
                                ),
                            ),
                        )
                        .desktopWagaraBackground(
                            pattern = DesktopWagaraPattern.ASANOHA,
                            strokeColor = colors.wagaraStroke,
                            mask = DesktopWagaraMask.TOP_FADE,
                            maxAlpha = if (colors.isDark) 0.055f else 0.060f,
                            tileSize = 36.dp,
                        )
                        .border(1.dp, colors.cardHighlight, MaterialTheme.shapes.extraLarge)
                        .padding(20.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        DesktopHankoSealBadge(
                            glyph = "極",
                            size = 48.dp,
                            sealColor = if (isPaid) colors.emerald else colors.crimson,
                        )
                        Column(Modifier.weight(1f)) {
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(if (isPaid) colors.emeraldContainer else colors.crimsonContainer)
                                    .padding(horizontal = 10.dp, vertical = 3.dp),
                            ) {
                                Text(
                                    text = if (isPaid) desktopString("pro_badge_active") else desktopString("pro_badge_default"),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = if (isPaid) colors.emerald else colors.onCrimsonContainer,
                                )
                            }
                            Spacer(Modifier.height(6.dp))
                            Text(
                                text = if (isPaid) desktopString("pro_headline_active") else desktopString("pro_headline_default"),
                                style = MaterialTheme.typography.headlineMedium,
                                color = colors.textPrimary,
                            )
                        }
                    }

                    DesktopProBenefitsList()
                }

                if (!isPaid) {
                    DesktopProPlanSelector(
                        plansState = uiState.proPlansState,
                        selectedInterval = uiState.selectedBillingInterval,
                        onSelectInterval = onSelectInterval,
                        onRetry = onRetryPlans,
                        onOpenCheckoutLink = onOpenCheckoutLink,
                        onCopyCheckoutLink = onCopyCheckoutLink,
                    )
                }

                if (uiState.proPolling && !uiState.proMessage.isNullOrBlank()) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(MaterialTheme.shapes.large)
                            .background(colors.surfaceHigh)
                            .border(1.dp, colors.border, MaterialTheme.shapes.large)
                            .padding(horizontal = 14.dp, vertical = 12.dp)
                            .testTag("pro_polling_banner"),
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
                    DesktopStatusWarningBanner(
                        message = desktopStringOrLiteral(uiState.proMessage),
                        isError = uiState.proError,
                    )
                }

                if (isPaid) {
                    DesktopActionButton(
                        text = desktopString("pro_cta_active"),
                        tier = DesktopButtonTier.PRIMARY,
                        containerColorOverride = colors.emerald,
                        enabled = false,
                        onClick = {},
                        testTag = "pro_active_button",
                    )
                    if (!uiState.proManagementUrl.isNullOrBlank()) {
                        DesktopActionButton(
                            text = desktopString("pro_manage_subscription"),
                            tier = DesktopButtonTier.SECONDARY_OUTLINED,
                            enabled = !uiState.proBusy,
                            onClick = onManageSubscription,
                            testTag = "pro_manage_subscription_button",
                        )
                    }
                } else if (uiState.isGuest) {
                    DesktopActionButton(
                        text = desktopString("pro_cta_guest"),
                        tier = DesktopButtonTier.HERO_PRIMARY,
                        loading = uiState.proBusy,
                        onClick = onPromptUpgradeGuest,
                        testTag = "pro_upgrade_guest_cta",
                    )
                } else {
                    DesktopActionButton(
                        text = desktopProSubscribeCtaLabel(catalog, uiState.selectedBillingInterval),
                        tier = DesktopButtonTier.HERO_PRIMARY,
                        loading = uiState.proBusy,
                        enabled = !uiState.proBusy,
                        onClick = onSubscribeWeb,
                        testTag = "pro_subscribe_web_button",
                    )
                }

                DesktopActionButton(
                    text = if (uiState.proBusy) desktopString("pro_verifying") else desktopString("pro_check_status"),
                    tier = if (isPaid && !uiState.proManagementUrl.isNullOrBlank()) {
                        DesktopButtonTier.QUIET_TEXT
                    } else {
                        DesktopButtonTier.SECONDARY_OUTLINED
                    },
                    enabled = !uiState.proBusy,
                    onClick = onVerifyStatus,
                    testTag = "pro_verify_status_button",
                )

                // Free Tier comparison card
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(MaterialTheme.shapes.large)
                        .background(colors.surface)
                        .border(1.dp, colors.borderSubtle, MaterialTheme.shapes.large)
                        .padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(
                        text = desktopString("pro_free_tier_badge"),
                        style = MaterialTheme.typography.labelSmall,
                        color = colors.textMuted,
                    )
                    Text(
                        text = desktopString("pro_free_tier_title", freeLimitStr),
                        style = MaterialTheme.typography.titleMedium,
                        color = colors.textPrimary,
                    )
                    Text(
                        text = desktopString("pro_free_tier_desc", freeLimitStr),
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.textSecondary,
                    )
                }

                // Private billing footnote + info modal link
                Column(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        text = desktopString("pro_privacy_footnote"),
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.textMuted,
                    )
                    Row(
                        modifier = Modifier
                            .clip(MaterialTheme.shapes.small)
                            .clickable(role = Role.Button) { showPrivateBillingModal = true }
                            .padding(vertical = 4.dp)
                            .testTag("pro_private_billing_link"),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Info,
                            contentDescription = null,
                            tint = colors.crimsonBright,
                            modifier = Modifier.size(16.dp),
                        )
                        Text(
                            text = desktopString("pro_how_private_billing_works"),
                            style = MaterialTheme.typography.labelLarge,
                            color = colors.crimsonBright,
                        )
                    }
                    DesktopLegalAgreementText(onOpenTerms = onOpenTerms, onOpenPrivacy = onOpenPrivacy)
                }

                Spacer(Modifier.height(16.dp))
            }
        }

        DesktopPrivateBillingModal(
            visible = showPrivateBillingModal,
            onDismiss = { showPrivateBillingModal = false },
        )
    }
}
