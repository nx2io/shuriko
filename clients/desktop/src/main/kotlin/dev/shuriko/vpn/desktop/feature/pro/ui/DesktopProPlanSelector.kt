package dev.shuriko.vpn.desktop.feature.pro.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.OpenInNew
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.connect.BillingInterval
import dev.shuriko.vpn.connect.DynamicBillingCatalog
import dev.shuriko.vpn.desktop.app.model.DesktopProPlansState
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopActionButton
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopButtonTier
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens
import kotlinx.coroutines.delay

@Composable
fun DesktopProBenefitsList(
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    Column(
        modifier = modifier,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        listOf("pro_benefit_1", "pro_benefit_2", "pro_benefit_3", "pro_benefit_4").forEach { key ->
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Icon(
                    imageVector = Icons.Filled.CheckCircle,
                    contentDescription = null,
                    tint = colors.emerald,
                    modifier = Modifier.size(16.dp),
                )
                Text(
                    text = desktopString(key),
                    style = MaterialTheme.typography.bodyMedium,
                    color = colors.textPrimary,
                )
            }
        }
    }
}

@Composable
fun desktopProSubscribeCtaLabel(
    catalog: DynamicBillingCatalog?,
    selectedInterval: BillingInterval,
): String {
    val activeOffer = if (selectedInterval == BillingInterval.YEARLY) {
        catalog?.yearly ?: catalog?.monthly
    } else {
        catalog?.monthly ?: catalog?.yearly
    }
    val displayPrice = activeOffer?.introFormattedPrice ?: activeOffer?.formattedPrice
    return when {
        activeOffer == null || displayPrice == null -> desktopString("pro_cta_subscribe")
        activeOffer.interval == BillingInterval.YEARLY ->
            desktopString("pro_subscribe_yearly_cta", displayPrice)
        else -> desktopString("pro_subscribe_monthly_cta", displayPrice)
    }
}

@Composable
fun DesktopProPlanSelector(
    plansState: DesktopProPlansState,
    selectedInterval: BillingInterval,
    onSelectInterval: (BillingInterval) -> Unit,
    onRetry: () -> Unit,
    onOpenCheckoutLink: () -> Unit = {},
    onCopyCheckoutLink: () -> Boolean = { false },
) {
    val colors = ShurikoDesktopThemeTokens.colors
    when (plansState) {
        DesktopProPlansState.Loading -> {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(MaterialTheme.shapes.large)
                    .background(colors.surface)
                    .border(1.dp, colors.borderSubtle, MaterialTheme.shapes.large)
                    .padding(18.dp),
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                CircularProgressIndicator(
                    modifier = Modifier.size(18.dp),
                    color = colors.crimson,
                    strokeWidth = 2.dp,
                )
                Spacer(Modifier.width(12.dp))
                Text(
                    text = desktopString("pro_pricing_loading"),
                    style = MaterialTheme.typography.bodyMedium,
                    color = colors.textMuted,
                )
            }
        }
        is DesktopProPlansState.WebPurchaseLink -> {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(MaterialTheme.shapes.large)
                    .background(colors.surface)
                    .border(1.dp, colors.border, MaterialTheme.shapes.large)
                    .padding(16.dp)
                    .testTag("pro_web_purchase_link_card"),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(
                    text = desktopString("pro_web_checkout_title"),
                    style = MaterialTheme.typography.titleMedium,
                    color = colors.textPrimary,
                )
                Text(
                    text = desktopString("pro_web_checkout_body"),
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.textSecondary,
                )
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(MaterialTheme.shapes.medium)
                        .background(colors.surfaceLow)
                        .border(1.dp, colors.borderSubtle, MaterialTheme.shapes.medium)
                        .clickable(role = Role.Button, onClick = onOpenCheckoutLink)
                        .padding(horizontal = 12.dp, vertical = 10.dp)
                        .testTag("pro_web_purchase_link_url"),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        text = plansState.checkoutUrl,
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.crimsonBright,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    Icon(
                        imageVector = Icons.AutoMirrored.Filled.OpenInNew,
                        contentDescription = desktopString("pro_cd_open_purchase_link"),
                        tint = colors.crimsonBright,
                        modifier = Modifier.size(15.dp),
                    )
                }
                DesktopProCheckoutLinkActions(
                    checkoutUrl = plansState.checkoutUrl,
                    onOpenLink = onOpenCheckoutLink,
                    onCopyLink = onCopyCheckoutLink,
                )
            }
        }
        DesktopProPlansState.Unavailable -> {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(MaterialTheme.shapes.large)
                    .background(colors.surface)
                    .border(1.dp, colors.border, MaterialTheme.shapes.large)
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    text = desktopString("pro_pricing_unavailable_title"),
                    style = MaterialTheme.typography.titleMedium,
                    color = colors.textPrimary,
                )
                Text(
                    text = desktopString("pro_pricing_unavailable_link_body"),
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.textMuted,
                )
                DesktopActionButton(
                    text = desktopString("pro_pricing_retry"),
                    tier = DesktopButtonTier.SECONDARY_OUTLINED,
                    onClick = onRetry,
                    testTag = "pro_pricing_retry_button",
                )
            }
        }
        is DesktopProPlansState.Ready -> {
            val catalog = plansState.catalog
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                catalog.yearly?.let { yearly ->
                    val selected = selectedInterval == BillingInterval.YEARLY
                    val introBadge = yearly.introDiscountPercent?.takeIf { it > 0 }?.let {
                        desktopString("pro_plan_discount_intro_badge", it)
                    } ?: yearly.trialPeriodDuration?.let { formatTrialBadge(it) }
                    val badge = introBadge ?: catalog.discountPercent?.takeIf { it > 0 }?.let {
                        desktopString("pro_plan_save_badge", it)
                    }
                    val yearlyIntro = yearly.introFormattedPrice
                    val subtitle = if (!yearlyIntro.isNullOrBlank()) {
                        desktopString(
                            "pro_plan_intro_offer_then",
                            yearlyIntro,
                            desktopString("pro_plan_price_per_year", yearly.formattedPrice),
                        )
                    } else {
                        yearly.equivalentMonthlyFormatted?.let {
                            desktopString("pro_plan_per_month_equiv", it)
                        } ?: desktopString("pro_plan_price_per_year", yearly.formattedPrice)
                    }
                    PlanOptionCard(
                        title = desktopString("pro_plan_yearly_title"),
                        subtitle = subtitle,
                        priceText = yearly.introFormattedPrice ?: desktopString("pro_plan_price_per_year", yearly.formattedPrice),
                        badgeText = badge,
                        selected = selected,
                        onClick = { onSelectInterval(BillingInterval.YEARLY) },
                        testTag = "pro_plan_yearly_card",
                    )
                }
                catalog.monthly?.let { monthly ->
                    val selected = selectedInterval == BillingInterval.MONTHLY
                    val badge = monthly.introDiscountPercent?.takeIf { it > 0 }?.let {
                        desktopString("pro_plan_discount_intro_badge", it)
                    } ?: monthly.trialPeriodDuration?.let { formatTrialBadge(it) }
                    val monthlyIntro = monthly.introFormattedPrice
                    val subtitle = if (!monthlyIntro.isNullOrBlank()) {
                        desktopString(
                            "pro_plan_intro_offer_then",
                            monthlyIntro,
                            desktopString("pro_plan_price_per_month", monthly.formattedPrice),
                        )
                    } else {
                        desktopString("pro_plan_monthly_subtitle")
                    }
                    PlanOptionCard(
                        title = desktopString("pro_plan_monthly_title"),
                        subtitle = subtitle,
                        priceText = monthly.introFormattedPrice ?: desktopString("pro_plan_price_per_month", monthly.formattedPrice),
                        badgeText = badge,
                        selected = selected,
                        onClick = { onSelectInterval(BillingInterval.MONTHLY) },
                        testTag = "pro_plan_monthly_card",
                    )
                }
            }
        }
    }
}

@Composable
private fun formatTrialBadge(isoDuration: String): String {
    val clean = isoDuration.trim().uppercase()
    val match = Regex("""^P(\d+)([DWMY])$""").matchEntire(clean)
        ?: return desktopString("pro_plan_free_trial_badge")
    val count = match.groupValues[1].toIntOrNull()
        ?: return desktopString("pro_plan_free_trial_badge")
    return when (match.groupValues[2]) {
        "D" -> desktopString("pro_plan_free_trial_days_badge", count)
        "W" -> desktopString("pro_plan_free_trial_weeks_badge", count)
        "M" -> desktopString("pro_plan_free_trial_months_badge", count)
        "Y" -> desktopString("pro_plan_free_trial_years_badge", count)
        else -> desktopString("pro_plan_free_trial_badge")
    }
}

@Composable
private fun PlanOptionCard(
    title: String,
    subtitle: String,
    priceText: String,
    badgeText: String?,
    selected: Boolean,
    onClick: () -> Unit,
    testTag: String,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    val bgBrush = if (selected) {
        Brush.horizontalGradient(
            listOf(colors.crimson.copy(alpha = if (colors.isDark) 0.20f else 0.10f), colors.surface),
        )
    } else {
        Brush.horizontalGradient(listOf(colors.surface, colors.surface))
    }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.large)
            .background(bgBrush)
            .border(
                width = if (selected) 1.5.dp else 1.dp,
                color = if (selected) colors.crimsonBright else colors.borderSubtle,
                shape = MaterialTheme.shapes.large,
            )
            .clickable(role = Role.RadioButton, onClick = onClick)
            .padding(14.dp)
            .testTag(testTag),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleMedium,
                    color = colors.textPrimary,
                )
                if (!badgeText.isNullOrBlank()) {
                    Box(
                        modifier = Modifier
                            .clip(MaterialTheme.shapes.extraSmall)
                            .background(colors.crimson)
                            .padding(horizontal = 6.dp, vertical = 2.dp),
                    ) {
                        Text(
                            text = badgeText,
                            style = MaterialTheme.typography.labelSmall,
                            color = Color.White,
                        )
                    }
                }
            }
            Spacer(Modifier.height(3.dp))
            Text(
                text = subtitle,
                style = MaterialTheme.typography.bodySmall,
                color = colors.textMuted,
            )
        }
        Spacer(Modifier.width(10.dp))
        Text(
            text = priceText,
            style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
            color = colors.textPrimary,
        )
    }
}

@Composable
internal fun DesktopProCheckoutLinkActions(
    checkoutUrl: String,
    onOpenLink: () -> Unit,
    onCopyLink: () -> Boolean,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    var copied by remember(checkoutUrl) { mutableStateOf(false) }

    LaunchedEffect(copied) {
        if (copied) {
            delay(2_200L)
            copied = false
        }
    }

    Row(
        modifier = modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        OutlinedButton(
            onClick = {
                if (onCopyLink()) {
                    copied = true
                }
            },
            shape = MaterialTheme.shapes.small,
            border = BorderStroke(1.dp, colors.border),
            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
            colors = ButtonDefaults.outlinedButtonColors(
                containerColor = colors.surface,
                contentColor = if (copied) colors.emerald else colors.textPrimary,
            ),
            modifier = Modifier
                .defaultMinSize(minWidth = 1.dp, minHeight = 32.dp)
                .height(32.dp)
                .testTag("pro_copy_checkout_link_button"),
        ) {
            Icon(
                imageVector = if (copied) Icons.Filled.Check else Icons.Filled.ContentCopy,
                contentDescription = desktopString("pro_cd_copy_purchase_link"),
                modifier = Modifier.size(14.dp),
            )
            Spacer(Modifier.width(6.dp))
            Text(
                text = if (copied) desktopString("pro_link_copied") else desktopString("pro_copy_link"),
                style = MaterialTheme.typography.labelLarge,
                maxLines = 1,
            )
        }

        OutlinedButton(
            onClick = onOpenLink,
            shape = MaterialTheme.shapes.small,
            border = BorderStroke(1.dp, colors.crimsonBright.copy(alpha = 0.5f)),
            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
            colors = ButtonDefaults.outlinedButtonColors(
                containerColor = colors.surface,
                contentColor = colors.crimsonBright,
            ),
            modifier = Modifier
                .defaultMinSize(minWidth = 1.dp, minHeight = 32.dp)
                .height(32.dp)
                .testTag("pro_open_checkout_link_button"),
        ) {
            Icon(
                imageVector = Icons.AutoMirrored.Filled.OpenInNew,
                contentDescription = desktopString("pro_cd_open_purchase_link"),
                modifier = Modifier.size(14.dp),
            )
            Spacer(Modifier.width(6.dp))
            Text(
                text = desktopString("pro_open_in_browser"),
                style = MaterialTheme.typography.labelLarge,
                maxLines = 1,
            )
        }
    }
}
