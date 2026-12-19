package dev.shuriko.vpn.desktop.feature.servers.ui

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
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.desktop.app.model.DesktopServerNode
import dev.shuriko.vpn.desktop.core.i18n.LocalDesktopLocale
import dev.shuriko.vpn.desktop.core.i18n.desktopLocationDetail
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.ui.components.DesktopCountryFlagBadge
import dev.shuriko.vpn.desktop.core.ui.components.DesktopLoadIndicator
import dev.shuriko.vpn.desktop.core.ui.components.DesktopSelectionRadioCircle
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopWagaraMask
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopWagaraPattern
import dev.shuriko.vpn.desktop.core.ui.craft.desktopWagaraBackground
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens

@Composable
fun DesktopOptimalServerCard(
    optimalServer: DesktopServerNode?,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    val dimens = ShurikoDesktopThemeTokens.dimens
    val activeLocale = LocalDesktopLocale.current
    val localRelayText = desktopString("home_local_relay")
    val titleText = optimalServer?.localizedCountryName(activeLocale, localRelayText)
        ?: desktopString("auto_server_title")
    val subtitleText = if (optimalServer != null) {
        desktopLocationDetail(optimalServer.region, optimalServer.displayName)
    } else {
        desktopString("servers_optimal_subtitle")
    }
    val surfaceBrush = if (selected) {
        Brush.horizontalGradient(
            listOf(colors.crimson.copy(alpha = if (colors.isDark) 0.18f else 0.10f), colors.surface),
        )
    } else {
        Brush.horizontalGradient(listOf(colors.surfaceHigh.copy(alpha = 0.6f), colors.surface))
    }

    Row(
        modifier = modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = dimens.serverRowMinHeight)
            .clip(MaterialTheme.shapes.large)
            .background(surfaceBrush)
            .desktopWagaraBackground(
                pattern = DesktopWagaraPattern.SEIGAIHA,
                strokeColor = colors.wagaraStroke,
                mask = DesktopWagaraMask.TOP_FADE,
                maxAlpha = if (colors.isDark) 0.042f else 0.050f,
                tileSize = 30.dp,
            )
            .border(
                width = if (selected) dimens.activeBorder else dimens.hairlineBorder,
                color = if (selected) colors.crimsonBright.copy(alpha = 0.70f) else colors.cardHighlight,
                shape = MaterialTheme.shapes.large,
            )
            .clickable(role = Role.RadioButton, onClick = onClick)
            .padding(horizontal = dimens.cardPadding, vertical = dimens.cardPaddingCompact)
            .testTag("auto_select_server_row"),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(contentAlignment = Alignment.BottomEnd) {
            DesktopCountryFlagBadge(
                countryCode = optimalServer?.country,
                contentDescription = desktopString("cd_country_flag", titleText),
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
                horizontalArrangement = Arrangement.spacedBy(8.dp),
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
                        text = desktopString("auto_server_badge"),
                        style = MaterialTheme.typography.labelSmall,
                        color = colors.onCrimsonContainer,
                        maxLines = 1,
                    )
                }
            }
            Spacer(Modifier.height(2.dp))
            Text(
                text = subtitleText,
                style = MaterialTheme.typography.bodySmall,
                color = colors.textMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }

        if (optimalServer != null) {
            Spacer(Modifier.width(10.dp))
            Column(horizontalAlignment = Alignment.End) {
                DesktopLoadIndicator(loadPercent = optimalServer.load)
                if (optimalServer.pingMs != null) {
                    Spacer(Modifier.height(2.dp))
                    Text(
                        text = "${optimalServer.pingMs} ms",
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.textMuted,
                        maxLines = 1,
                    )
                }
            }
        }

        Spacer(Modifier.width(14.dp))
        DesktopSelectionRadioCircle(
            selected = selected,
            size = dimens.checkCircleSize,
            iconSize = dimens.checkIconSize,
            unselectedColor = colors.surfaceLow,
            unselectedBorderColor = colors.border,
            borderWidth = dimens.hairlineBorder,
            selectedContentDescription = "Selected",
        )
    }
}
