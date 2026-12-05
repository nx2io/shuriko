package dev.shuriko.vpn.feature.pro.ui

import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.shuriko.vpn.R
import dev.shuriko.vpn.connect.BillingInterval
import dev.shuriko.vpn.connect.DynamicPlanOffer
import dev.shuriko.vpn.core.ui.components.ShurikoActionButton
import dev.shuriko.vpn.core.ui.components.ShurikoButtonStyle
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import dev.shuriko.vpn.core.ui.theme.SpaceGroteskFontFamily

@Composable
internal fun DynamicPlanSelector(
    monthly: DynamicPlanOffer?,
    yearly: DynamicPlanOffer?,
    discountPercent: Int?,
    selectedInterval: BillingInterval,
    onSelectInterval: (BillingInterval) -> Unit,
) {
    val dimens = ShurikoTheme.dimens
    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(dimens.sm),
    ) {
        if (yearly != null) {
            PlanOptionCard(
                title = stringResource(R.string.pro_plan_yearly_title),
                price = stringResource(R.string.pro_plan_price_per_year, yearly.formattedPrice),
                subtitle = yearly.equivalentMonthlyFormatted?.let {
                    stringResource(R.string.pro_plan_per_month_equiv, it)
                },
                badgeText = discountPercent?.takeIf { it > 0 }?.let {
                    stringResource(R.string.pro_plan_save_badge, it)
                },
                selected = selectedInterval == BillingInterval.YEARLY,
                testTag = "pro_plan_yearly",
                onClick = { onSelectInterval(BillingInterval.YEARLY) },
            )
        }
        if (monthly != null) {
            PlanOptionCard(
                title = stringResource(R.string.pro_plan_monthly_title),
                price = stringResource(R.string.pro_plan_price_per_month, monthly.formattedPrice),
                subtitle = stringResource(R.string.pro_plan_monthly_subtitle),
                badgeText = null,
                selected = selectedInterval == BillingInterval.MONTHLY || yearly == null,
                testTag = "pro_plan_monthly",
                onClick = { onSelectInterval(BillingInterval.MONTHLY) },
            )
        }
    }
}

@Composable
private fun PlanOptionCard(
    title: String,
    price: String,
    subtitle: String?,
    badgeText: String?,
    selected: Boolean,
    testTag: String,
    onClick: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val borderColor = if (selected) colors.crimson else colors.cardHighlight
    val bgColor = if (selected) colors.crimsonContainer.copy(alpha = 0.28f) else colors.surfaceLow

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = 62.dp)
            .clip(MaterialTheme.shapes.small)
            .background(bgColor)
            .border(
                width = if (selected) dimens.activeBorder else dimens.hairlineBorder,
                color = borderColor,
                shape = MaterialTheme.shapes.small,
            )
            .clickable(role = Role.RadioButton, onClick = onClick)
            .padding(horizontal = dimens.cardPadding, vertical = dimens.xl)
            .testTag(testTag),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(dimens.sm),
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
                            .background(colors.emeraldContainer)
                            .padding(horizontal = dimens.sm, vertical = 2.dp),
                    ) {
                        Text(
                            text = badgeText,
                            style = MaterialTheme.typography.labelSmall.copy(
                                fontFamily = SpaceGroteskFontFamily,
                                fontFeatureSettings = "tnum",
                            ),
                            color = colors.emerald,
                        )
                    }
                }
            }
            if (!subtitle.isNullOrBlank()) {
                Spacer(Modifier.height(2.dp))
                Text(
                    text = subtitle,
                    style = MaterialTheme.typography.bodySmall.copy(
                        fontFamily = SpaceGroteskFontFamily,
                        fontFeatureSettings = "tnum",
                    ),
                    color = colors.textSecondary,
                )
            }
        }
        Spacer(Modifier.width(dimens.md))
        Text(
            text = price,
            style = MaterialTheme.typography.titleMedium.copy(
                fontSize = 15.sp,
                fontFamily = SpaceGroteskFontFamily,
                fontFeatureSettings = "tnum",
            ),
            color = if (selected) colors.crimsonBright else colors.textPrimary,
        )
    }
}

@Composable
internal fun ProPricingSkeleton() {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val transition = rememberInfiniteTransition(label = "pro-price-skeleton")
    val alpha by transition.animateFloat(
        initialValue = 0.45f,
        targetValue = 0.85f,
        animationSpec = infiniteRepeatable(tween(750), RepeatMode.Reverse),
        label = "pro-price-skeleton-alpha",
    )

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("pro_pricing_loading_skeleton"),
        verticalArrangement = Arrangement.spacedBy(dimens.sm),
    ) {
        repeat(2) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(68.dp)
                    .clip(MaterialTheme.shapes.medium)
                    .background(colors.surfaceHigh.copy(alpha = alpha))
                    .border(
                        width = dimens.hairlineBorder,
                        color = colors.borderSubtle,
                        shape = MaterialTheme.shapes.medium,
                    ),
            )
        }
    }
}

@Composable
internal fun ProPricingUnavailableCard(
    message: String,
    onRetry: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.medium)
            .background(colors.surfaceLow)
            .border(
                width = dimens.hairlineBorder,
                color = colors.borderSubtle,
                shape = MaterialTheme.shapes.medium,
            )
            .padding(dimens.cardPadding)
            .testTag("pro_pricing_unavailable_card"),
        verticalArrangement = Arrangement.spacedBy(dimens.sm),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(dimens.sm),
        ) {
            Icon(
                imageVector = Icons.Outlined.CloudOff,
                contentDescription = null,
                tint = colors.amber,
                modifier = Modifier.size(dimens.inlineIconMedium),
            )
            Text(
                text = stringResource(R.string.pro_pricing_unavailable_title),
                style = MaterialTheme.typography.titleSmall,
                color = colors.textPrimary,
            )
        }
        Text(
            text = message,
            style = MaterialTheme.typography.bodySmall,
            color = colors.textSecondary,
        )
        ShurikoActionButton(
            text = stringResource(R.string.pro_pricing_retry),
            onClick = onRetry,
            style = ShurikoButtonStyle.SECONDARY_OUTLINED,
            leadingIcon = Icons.Outlined.Refresh,
            fullWidth = false,
            modifier = Modifier.testTag("pro_retry_pricing_button"),
        )
    }
}
