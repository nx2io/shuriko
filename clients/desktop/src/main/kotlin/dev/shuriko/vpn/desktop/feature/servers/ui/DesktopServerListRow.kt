package dev.shuriko.vpn.desktop.feature.servers.ui

import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Public
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.Canvas
import dev.shuriko.vpn.desktop.app.model.DesktopServerNode
import dev.shuriko.vpn.desktop.core.i18n.LocalDesktopLocale
import dev.shuriko.vpn.desktop.core.i18n.desktopLocationDetail
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.ui.components.DesktopCountryFlagBadge
import dev.shuriko.vpn.desktop.core.ui.components.DesktopLoadIndicator
import dev.shuriko.vpn.desktop.core.ui.components.DesktopSelectionRadioCircle
import dev.shuriko.vpn.desktop.core.ui.components.DesktopSignalBarsIcon
import dev.shuriko.vpn.desktop.core.ui.components.pingQualityFor
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopActionButton
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopButtonTier
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens
import kotlin.math.cos
import kotlin.math.sin

/** Draws a 4-pointed shuriken (Kamon 剣花菱) as a Pro-tier lock badge. */
@Composable
internal fun ShurikenBadge(
    color: Color,
    size: Dp = 14.dp,
    modifier: Modifier = Modifier,
) {
    Canvas(modifier = modifier.size(size)) {
        val r = this.size.minDimension / 2f
        val cx = r
        val cy = r
        // 4-pointed star: alternate between outer tip and inner notch radii
        val outerR = r
        val innerR = r * 0.38f
        val points = 4
        val path = Path()
        for (i in 0 until points * 2) {
            val angle = Math.toRadians((i * 360.0 / (points * 2)) - 90.0)
            val radius = if (i % 2 == 0) outerR else innerR
            val x = cx + (radius * cos(angle)).toFloat()
            val y = cy + (radius * sin(angle)).toFloat()
            if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
        }
        path.close()
        drawPath(path, color)
    }
}

@Composable
internal fun DesktopServerListRow(
    server: DesktopServerNode,
    selected: Boolean,
    locked: Boolean = false,
    onClick: () -> Unit,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    val dimens = ShurikoDesktopThemeTokens.dimens
    val activeLocale = LocalDesktopLocale.current
    val localRelayText = desktopString("home_local_relay")
    val displayCountryName = server.localizedCountryName(activeLocale, localRelayText)

    val rowAlpha = if (locked) 0.45f else 1f
    val textColor = if (locked) colors.textMuted else colors.textPrimary

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = dimens.serverRowMinHeight)
            .background(if (selected) colors.selectedRowTint else Color.Transparent)
            .clickable(enabled = !locked, role = Role.RadioButton, onClick = onClick)
            .padding(horizontal = dimens.cardPadding, vertical = dimens.cardPaddingCompact)
            .testTag("server_row_${server.id}"),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(contentAlignment = Alignment.TopEnd) {
            Box(modifier = if (locked) Modifier.graphicsLayer { alpha = rowAlpha } else Modifier) {
                DesktopCountryFlagBadge(
                    countryCode = server.country,
                    contentDescription = desktopString("cd_country_flag", displayCountryName),
                    size = dimens.flagSizeLarge,
                )
            }
            if (locked) {
                ShurikenBadge(
                    color = colors.crimson,
                    size = 11.dp,
                    modifier = Modifier.padding(top = 1.dp, end = 1.dp),
                )
            }
        }
        Spacer(Modifier.width(dimens.lg))
        Column(Modifier.weight(1f)) {
            Text(
                text = displayCountryName,
                style = MaterialTheme.typography.titleMedium,
                color = textColor,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(Modifier.height(2.dp))
            Text(
                text = if (locked) {
                    desktopString("servers_pro_required")
                } else {
                    desktopLocationDetail(server.region, server.displayName)
                },
                style = MaterialTheme.typography.bodySmall,
                color = colors.textMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Spacer(Modifier.width(10.dp))
        if (locked) {
            ShurikenBadge(
                color = colors.crimson,
                size = 16.dp,
            )
        } else {
            Column(horizontalAlignment = Alignment.End) {
                DesktopLoadIndicator(loadPercent = server.load)
                if (server.pingMs != null) {
                    Spacer(Modifier.height(2.dp))
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        val quality = pingQualityFor(server.pingMs, colors)
                        DesktopSignalBarsIcon(
                            color = quality.color,
                            activeBars = quality.activeBars,
                            modifier = Modifier.size(12.dp),
                        )
                        Text(
                            text = "${server.pingMs} ms",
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
}

@Composable
internal fun EmptyOrErrorServerState(
    title: String,
    message: String,
    actionLabel: String,
    onAction: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    Box(
        modifier = modifier
            .fillMaxWidth()
            .padding(24.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(10.dp),
            modifier = Modifier.widthIn(max = 320.dp),
        ) {
            Icon(
                imageVector = Icons.Outlined.Public,
                contentDescription = null,
                tint = colors.textMuted,
                modifier = Modifier.size(38.dp),
            )
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium,
                color = colors.textPrimary,
                textAlign = TextAlign.Center,
            )
            Text(
                text = message,
                style = MaterialTheme.typography.bodySmall,
                color = colors.textMuted,
                textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(4.dp))
            DesktopActionButton(
                text = actionLabel,
                tier = DesktopButtonTier.SECONDARY_OUTLINED,
                onClick = onAction,
                fillWidth = false,
                testTag = "servers_empty_action_button",
            )
        }
    }
}
