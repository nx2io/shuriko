package dev.shuriko.vpn.core.ui.components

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
import androidx.compose.material.icons.outlined.DataUsage
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.R
import dev.shuriko.vpn.connect.QUOTA_WARNING_RATIO
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import dev.shuriko.vpn.core.ui.theme.SpaceGroteskFontFamily
import dev.shuriko.vpn.format.formatQuotaBytes
import dev.shuriko.vpn.format.formatQuotaLimitGb
import dev.shuriko.vpn.format.formatUtcResetDate

@Composable
fun MonthlyQuotaPill(
    usedBytes: Long,
    limitBytes: Long,
    exceeded: Boolean,
    onUpgradeClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val safeLimit = limitBytes.coerceAtLeast(1L)
    val progress = (usedBytes.toFloat() / safeLimit.toFloat()).coerceIn(0f, 1f)
    val isWarning = !exceeded && progress >= QUOTA_WARNING_RATIO.toFloat()

    val accentColor = when {
        exceeded -> colors.crimsonBright
        isWarning -> colors.amber
        else -> colors.emerald
    }
    val containerTint = when {
        exceeded -> colors.crimsonContainer.copy(alpha = 0.92f)
        isWarning -> colors.amberContainer.copy(alpha = 0.92f)
        else -> colors.glassSurface
    }
    val borderColor = when {
        exceeded -> colors.crimson.copy(alpha = 0.55f)
        isWarning -> colors.amber.copy(alpha = 0.48f)
        else -> colors.cardHighlight
    }

    Column(
        modifier = modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = 48.dp)
            .clip(MaterialTheme.shapes.medium)
            .background(containerTint)
            .border(
                width = dimens.hairlineBorder,
                color = borderColor,
                shape = MaterialTheme.shapes.medium,
            )
            .clickable(
                role = Role.Button,
                onClickLabel = stringResource(R.string.quota_modal_upgrade_cta),
                onClick = onUpgradeClick,
            )
            .padding(horizontal = dimens.cardPaddingCompact, vertical = dimens.sm)
            .testTag("home_quota_pill"),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(
                    imageVector = Icons.Outlined.DataUsage,
                    contentDescription = null,
                    tint = accentColor,
                    modifier = Modifier.size(16.dp),
                )
                Spacer(Modifier.width(dimens.xs))
                Text(
                    text = stringResource(
                        R.string.home_quota_usage_label,
                        formatQuotaBytes(usedBytes),
                        formatQuotaLimitGb(safeLimit),
                    ),
                    style = MaterialTheme.typography.labelMedium.copy(
                        fontFamily = SpaceGroteskFontFamily,
                        fontFeatureSettings = "tnum",
                    ),
                    color = colors.textPrimary,
                )
            }
            Text(
                text = if (exceeded) {
                    stringResource(R.string.home_quota_limit_reached_tag)
                } else {
                    stringResource(R.string.home_quota_upgrade_tag)
                },
                style = MaterialTheme.typography.labelSmall,
                color = accentColor,
            )
        }
        Spacer(Modifier.height(6.dp))
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(4.dp)
                .clip(MaterialTheme.shapes.extraSmall)
                .background(colors.surfaceHigh),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(progress.coerceAtLeast(if (usedBytes > 0L) 0.02f else 0f))
                    .height(4.dp)
                    .clip(MaterialTheme.shapes.extraSmall)
                    .background(accentColor),
            )
        }
    }
}

@Composable
fun QuotaExceededModal(
    visible: Boolean,
    usedBytes: Long,
    limitBytes: Long,
    resetsAtMs: Long?,
    onUpgradeToPro: () -> Unit,
    onDismiss: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val resetDate = formatUtcResetDate(resetsAtMs)
    val limitLabel = formatQuotaLimitGb(limitBytes)

    ShurikoAnimatedModal(
        visible = visible,
        onDismissRequest = onDismiss,
        title = stringResource(R.string.quota_modal_title),
        content = {
            Text(
                text = stringResource(R.string.quota_modal_message, limitLabel),
                style = MaterialTheme.typography.bodyMedium,
                color = colors.textSecondary,
            )
            Spacer(Modifier.height(dimens.md))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(MaterialTheme.shapes.small)
                    .background(colors.surfaceLow)
                    .border(
                        width = dimens.hairlineBorder,
                        color = colors.borderSubtle,
                        shape = MaterialTheme.shapes.small,
                    )
                    .padding(horizontal = dimens.md, vertical = dimens.sm),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = stringResource(R.string.quota_modal_used_label),
                    style = MaterialTheme.typography.labelMedium,
                    color = colors.textMuted,
                )
                Text(
                    text = "${formatQuotaBytes(usedBytes)} / $limitLabel",
                    style = MaterialTheme.typography.labelLarge.copy(
                        fontFamily = SpaceGroteskFontFamily,
                        fontFeatureSettings = "tnum",
                    ),
                    color = colors.crimsonBright,
                )
            }
            Spacer(Modifier.height(dimens.sm))
            Text(
                text = stringResource(R.string.quota_modal_reset_label, resetDate),
                style = MaterialTheme.typography.bodySmall,
                color = colors.textMuted,
            )
        },
        actionsArrangement = Arrangement.spacedBy(dimens.sm, Alignment.End),
        actions = {
            ShurikoModalActionButton(
                text = stringResource(R.string.common_later),
                onClick = onDismiss,
                style = ShurikoModalButtonStyle.OUTLINED,
                modifier = Modifier.testTag("quota_dismiss_button"),
            )
            ShurikoModalActionButton(
                text = stringResource(R.string.quota_modal_upgrade_cta),
                onClick = onUpgradeToPro,
                style = ShurikoModalButtonStyle.PRIMARY,
                modifier = Modifier.testTag("quota_upgrade_button"),
            )
        },
    )
}
