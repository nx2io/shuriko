package dev.shuriko.vpn.feature.pro.ui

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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.ui.components.HankoSealBadge
import dev.shuriko.vpn.core.ui.components.ShurikoActionButton
import dev.shuriko.vpn.core.ui.components.ShurikoAnimatedModal
import dev.shuriko.vpn.core.ui.components.ShurikoButtonStyle
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme

@Composable
internal fun ProBenefitRow(text: String) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = dimens.xs),
        verticalAlignment = Alignment.Top,
    ) {
        Box(
            modifier = Modifier
                .padding(top = dimens.xxs)
                .size(dimens.checkCircleSize)
                .clip(CircleShape)
                .background(colors.emeraldContainer),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = Icons.Filled.Check,
                contentDescription = null,
                tint = colors.emerald,
                modifier = Modifier.size(dimens.checkIconSize),
            )
        }
        Spacer(Modifier.width(dimens.md))
        Text(
            text = text,
            style = MaterialTheme.typography.bodyMedium,
            color = colors.textPrimary,
        )
    }
}

@Composable
internal fun ProFreeTierComparisonCard(freeQuotaLabel: String) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.large)
            .background(colors.surface)
            .border(
                width = dimens.hairlineBorder,
                color = colors.cardHighlight,
                shape = MaterialTheme.shapes.large,
            )
            .padding(dimens.cardPadding),
    ) {
        Text(
            text = stringResource(R.string.pro_free_tier_badge),
            style = MaterialTheme.typography.labelMedium,
            color = colors.textMuted,
        )
        Spacer(Modifier.height(dimens.xs))
        Text(
            text = stringResource(R.string.pro_free_tier_title, freeQuotaLabel),
            style = MaterialTheme.typography.titleMedium,
            color = colors.textPrimary,
        )
        Spacer(Modifier.height(dimens.xs))
        Text(
            text = stringResource(R.string.pro_free_tier_desc, freeQuotaLabel),
            style = MaterialTheme.typography.bodySmall,
            color = colors.textSecondary,
        )
    }
}

@Composable
internal fun ProPrivacyFootnoteCard(
    onHowPrivateBillingWorks: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val linkLabel = stringResource(R.string.pro_how_private_billing_works)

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
            .padding(dimens.cardPadding),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            HankoSealBadge(
                glyph = "零",
                tint = colors.emerald,
                containerColor = colors.emeraldContainer,
                size = 28.dp,
                filled = false,
            )
            Spacer(Modifier.width(dimens.lg))
            Text(
                text = stringResource(R.string.pro_privacy_footnote),
                style = MaterialTheme.typography.bodySmall,
                color = colors.textSecondary,
            )
        }

        Spacer(Modifier.height(dimens.sm))

        Row(
            modifier = Modifier
                .minimumInteractiveComponentSize()
                .clip(MaterialTheme.shapes.small)
                .clickable(
                    role = Role.Button,
                    onClickLabel = linkLabel,
                    onClick = onHowPrivateBillingWorks,
                )
                .padding(vertical = dimens.xs, horizontal = dimens.xs)
                .testTag("pro_how_private_billing_works_button"),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(dimens.xxs),
        ) {
            Text(
                text = linkLabel,
                style = MaterialTheme.typography.labelLarge,
                color = colors.emerald,
            )
            Icon(
                imageVector = Icons.AutoMirrored.Filled.KeyboardArrowRight,
                contentDescription = null,
                tint = colors.emerald,
                modifier = Modifier.size(18.dp),
            )
        }
    }
}

@Composable
internal fun PrivateBillingInfoModal(
    visible: Boolean,
    onOpenPrivacyPolicy: () -> Unit,
    onDismiss: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens

    ShurikoAnimatedModal(
        visible = visible,
        onDismissRequest = onDismiss,
        title = stringResource(R.string.pro_private_billing_modal_title),
        content = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 360.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(dimens.md),
            ) {
                Text(
                    text = stringResource(R.string.pro_private_billing_modal_summary),
                    style = MaterialTheme.typography.bodyMedium,
                    color = colors.textSecondary,
                )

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
                        .padding(dimens.cardPaddingCompact),
                    verticalArrangement = Arrangement.spacedBy(dimens.xs),
                ) {
                    Text(
                        text = stringResource(R.string.pro_private_billing_modal_tech_title),
                        style = MaterialTheme.typography.labelMedium,
                        color = colors.emerald,
                    )
                    Text(
                        text = stringResource(R.string.pro_private_billing_modal_tech_body),
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.textMuted,
                    )
                }
            }
        },
        actionsArrangement = Arrangement.spacedBy(dimens.sm, Alignment.End),
        actions = {
            ShurikoActionButton(
                text = stringResource(R.string.legal_privacy_policy),
                onClick = onOpenPrivacyPolicy,
                style = ShurikoButtonStyle.QUIET_TEXT,
                fullWidth = false,
                contentColorOverride = colors.emerald,
                modifier = Modifier.testTag("private_billing_privacy_policy_button"),
            )
            ShurikoActionButton(
                text = stringResource(R.string.common_done),
                onClick = onDismiss,
                style = ShurikoButtonStyle.PRIMARY,
                fullWidth = false,
                modifier = Modifier.testTag("private_billing_close_button"),
            )
        },
    )
}
