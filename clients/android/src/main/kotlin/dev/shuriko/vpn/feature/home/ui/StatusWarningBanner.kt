package dev.shuriko.vpn.feature.home.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.WarningAmber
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
import androidx.compose.ui.text.style.TextOverflow
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme

@Composable
internal fun StatusWarningBanner(
    visible: Boolean,
    bannerText: String,
    showNetworkSettingsAction: Boolean,
    onOpenNetworkSettings: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens

    AnimatedVisibility(
        visible = visible,
        enter = fadeIn(),
        exit = fadeOut(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(
                    horizontal = dimens.screenHorizontal,
                    vertical = dimens.xs,
                )
                .clip(MaterialTheme.shapes.medium)
                .background(colors.amberContainer.copy(alpha = 0.94f))
                .border(
                    width = dimens.hairlineBorder,
                    color = colors.amber.copy(alpha = 0.42f),
                    shape = MaterialTheme.shapes.medium,
                )
                .padding(
                    horizontal = dimens.cardPaddingCompact,
                    vertical = dimens.md,
                )
                .testTag("home_status_banner"),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(
                imageVector = Icons.Outlined.WarningAmber,
                contentDescription = null,
                tint = colors.amber,
                modifier = Modifier.size(dimens.inlineIconMedium),
            )
            Spacer(Modifier.width(dimens.md))
            Text(
                text = bannerText,
                style = MaterialTheme.typography.bodySmall,
                color = colors.textPrimary,
                maxLines = 3,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            if (showNetworkSettingsAction) {
                Spacer(Modifier.width(dimens.sm))
                Box(
                    modifier = Modifier
                        .clip(MaterialTheme.shapes.extraSmall)
                        .border(
                            width = dimens.hairlineBorder,
                            color = colors.amber.copy(alpha = 0.55f),
                            shape = MaterialTheme.shapes.extraSmall,
                        )
                        .clickable(
                            role = Role.Button,
                            onClick = onOpenNetworkSettings,
                        )
                        .padding(
                            horizontal = dimens.md,
                            vertical = dimens.xs,
                        )
                        .testTag("troubleshooting_action_button"),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = stringResource(R.string.home_network_settings_button),
                        style = MaterialTheme.typography.labelSmall,
                        color = colors.amber,
                        maxLines = 1,
                        softWrap = false,
                    )
                }
            }
        }
    }
}
