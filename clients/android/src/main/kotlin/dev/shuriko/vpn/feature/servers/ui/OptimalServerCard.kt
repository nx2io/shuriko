package dev.shuriko.vpn.feature.servers.ui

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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.outlined.Bolt
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.ui.components.LoadIndicator
import dev.shuriko.vpn.core.ui.components.localizedLocationDetail
import dev.shuriko.vpn.core.ui.components.WagaraMask
import dev.shuriko.vpn.core.ui.components.WagaraPattern
import dev.shuriko.vpn.core.ui.components.wagaraBackground
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import dev.shuriko.vpn.feature.servers.model.ServerNode
import java.util.Locale

/**
 * Dedicated Optimal Server featured card displayed in its own section at the top of the
 * Exit Locations screen, separate from the individual server list.
 */
@Composable
fun OptimalServerCard(
    optimalServer: ServerNode?,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val borderColor = if (selected) colors.crimsonBright.copy(alpha = 0.70f) else colors.cardHighlight

    val config = LocalConfiguration.current
    val activeLocale = config.locales.takeIf { !it.isEmpty }?.get(0) ?: Locale.getDefault()
    val localRelayText = stringResource(R.string.home_local_relay)
    val titleText = optimalServer?.localizedCountryName(activeLocale, localRelayText)
        ?: stringResource(R.string.auto_server_title)
    val subtitleText = if (optimalServer != null) {
        localizedLocationDetail(optimalServer.region, optimalServer.displayName)
    } else {
        stringResource(R.string.servers_optimal_subtitle)
    }

    val surfaceBrush = if (selected) {
        Brush.horizontalGradient(
            colors = listOf(
                colors.crimson.copy(alpha = if (colors.isDark) 0.18f else 0.10f),
                colors.surface,
            ),
        )
    } else {
        Brush.horizontalGradient(
            colors = listOf(colors.surfaceHigh.copy(alpha = 0.6f), colors.surface),
        )
    }

    Row(
        modifier = modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = dimens.serverRowMinHeight)
            .clip(MaterialTheme.shapes.large)
            .background(surfaceBrush)
            .wagaraBackground(
                pattern = WagaraPattern.SEIGAIHA,
                strokeColor = colors.wagaraStroke,
                mask = WagaraMask.TOP_FADE,
                maxAlpha = if (colors.isDark) 0.042f else 0.050f,
                tileSize = 30.dp,
            )
            .border(
                width = if (selected) dimens.activeBorder else dimens.hairlineBorder,
                color = borderColor,
                shape = MaterialTheme.shapes.large,
            )
            .clickable(
                role = Role.RadioButton,
                onClickLabel = stringResource(R.string.cd_select_optimal_server),
                onClick = onClick,
            )
            .padding(
                horizontal = dimens.cardPadding,
                vertical = dimens.cardPaddingCompact,
            )
            .testTag("auto_select_server_row"),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(contentAlignment = Alignment.BottomEnd) {
            CountryFlagBadge(
                countryCode = optimalServer?.country,
                contentDescription = stringResource(R.string.cd_country_flag, titleText),
                size = dimens.flagSizeLarge,
            )
            Box(
                modifier = Modifier
                    .size(16.dp)
                    .clip(MaterialTheme.shapes.extraSmall)
                    .background(colors.crimson)
                    .border(1.5.dp, colors.surface, MaterialTheme.shapes.extraSmall),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Outlined.Bolt,
                    contentDescription = null,
                    tint = Color.White,
                    modifier = Modifier.size(10.dp),
                )
            }
        }

        Spacer(Modifier.width(dimens.lg))

        Column(Modifier.weight(1f)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(dimens.sm),
            ) {
                Text(
                    text = titleText,
                    style = MaterialTheme.typography.titleMedium,
                    color = colors.textPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
                Box(
                    modifier = Modifier
                        .clip(MaterialTheme.shapes.extraSmall)
                        .background(colors.crimsonContainer)
                        .padding(horizontal = 6.dp, vertical = 1.dp),
                ) {
                    Text(
                        text = stringResource(R.string.auto_server_badge),
                        style = MaterialTheme.typography.labelSmall,
                        color = colors.onCrimsonContainer,
                        maxLines = 1,
                        softWrap = false,
                    )
                }
            }
            Spacer(Modifier.height(dimens.xxs))
            Text(
                text = subtitleText,
                style = MaterialTheme.typography.bodySmall,
                color = colors.textMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }

        if (optimalServer != null) {
            Spacer(Modifier.width(dimens.md))
            Column(horizontalAlignment = Alignment.End) {
                LoadIndicator(loadPercent = optimalServer.load)
                if (optimalServer.pingMs != null) {
                    Spacer(Modifier.height(dimens.xxs))
                    Text(
                        text = "${optimalServer.pingMs} ms",
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.textMuted,
                        maxLines = 1,
                        softWrap = false,
                    )
                }
            }
        }

        Spacer(Modifier.width(dimens.lg))

        Box(
            modifier = Modifier
                .size(dimens.checkCircleSize)
                .clip(CircleShape)
                .background(if (selected) colors.crimson else colors.surfaceLow)
                .then(
                    if (selected) {
                        Modifier
                    } else {
                        Modifier.border(
                            width = dimens.hairlineBorder,
                            color = colors.border,
                            shape = CircleShape,
                        )
                    },
                ),
            contentAlignment = Alignment.Center,
        ) {
            if (selected) {
                Icon(
                    imageVector = Icons.Filled.Check,
                    contentDescription = stringResource(R.string.cd_selected),
                    tint = Color.White,
                    modifier = Modifier.size(dimens.checkIconSize),
                )
            }
        }
    }
}
