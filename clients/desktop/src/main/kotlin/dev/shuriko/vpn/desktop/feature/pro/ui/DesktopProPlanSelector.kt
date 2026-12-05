package dev.shuriko.vpn.desktop.feature.pro.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.connect.BillingInterval
import dev.shuriko.vpn.connect.DynamicBillingCatalog
import dev.shuriko.vpn.desktop.app.model.DesktopProPlansState
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopActionButton
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopButtonTier
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens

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
    return when {
        activeOffer == null -> desktopString("pro_cta_subscribe")
        activeOffer.interval == BillingInterval.YEARLY ->
            desktopString("pro_subscribe_yearly_cta", activeOffer.formattedPrice)
        else -> desktopString("pro_subscribe_monthly_cta", activeOffer.formattedPrice)
    }
}

@Composable
fun DesktopProPlanSelector(
    plansState: DesktopProPlansState,
    selectedInterval: BillingInterval,
    onSelectInterval: (BillingInterval) -> Unit,
    onRetry: () -> Unit,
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
                    text = desktopString("pro_pricing_unavailable_body"),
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
                    val badge = catalog.discountPercent?.takeIf { it > 0 }?.let {
                        desktopString("pro_plan_save_badge", it)
                    }
                    PlanOptionCard(
                        title = desktopString("pro_plan_yearly_title"),
                        subtitle = yearly.equivalentMonthlyFormatted?.let {
                            desktopString("pro_plan_per_month_equiv", it)
                        } ?: desktopString("pro_plan_price_per_year", yearly.formattedPrice),
                        priceText = desktopString("pro_plan_price_per_year", yearly.formattedPrice),
                        badgeText = badge,
                        selected = selected,
                        onClick = { onSelectInterval(BillingInterval.YEARLY) },
                        testTag = "pro_plan_yearly_card",
                    )
                }
                catalog.monthly?.let { monthly ->
                    val selected = selectedInterval == BillingInterval.MONTHLY
                    PlanOptionCard(
                        title = desktopString("pro_plan_monthly_title"),
                        subtitle = desktopString("pro_plan_monthly_subtitle"),
                        priceText = desktopString("pro_plan_price_per_month", monthly.formattedPrice),
                        badgeText = null,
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
