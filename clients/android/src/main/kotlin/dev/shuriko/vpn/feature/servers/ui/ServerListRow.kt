package dev.shuriko.vpn.feature.servers.ui

import androidx.compose.foundation.Canvas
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
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.ui.components.LoadIndicator
import dev.shuriko.vpn.core.ui.components.localizedLocationDetail
import dev.shuriko.vpn.core.ui.components.SignalBarsIcon
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import dev.shuriko.vpn.feature.servers.model.ServerNode
import java.util.Locale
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

/**
 * Individual server row in the Server Picker screen.
 * Supports grouped container mode (`grouped = true`) for clean Ninja-style hairline-divided lists
 * as well as standalone rounded card rows.
 */
@Composable
fun ServerListRow(
    server: ServerNode,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    grouped: Boolean = false,
    locked: Boolean = false,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val config = LocalConfiguration.current
    val activeLocale = config.locales.takeIf { !it.isEmpty }?.get(0) ?: Locale.getDefault()
    val localRelayText = stringResource(R.string.home_local_relay)
    val displayCountryName = server.localizedCountryName(activeLocale, localRelayText)
    val backgroundColor = when {
        selected -> colors.selectedRowTint
        grouped -> Color.Transparent
        else -> colors.surface
    }

    val shapeModifier = if (grouped) {
        Modifier.background(backgroundColor)
    } else {
        Modifier
            .clip(MaterialTheme.shapes.medium)
            .background(backgroundColor)
            .border(
                width = dimens.hairlineBorder,
                color = if (selected) colors.crimson.copy(alpha = 0.45f) else colors.borderSubtle,
                shape = MaterialTheme.shapes.medium,
            )
    }

    val textColor = if (locked) colors.textMuted else colors.textPrimary

    Row(
        modifier = modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = dimens.serverRowMinHeight)
            .then(shapeModifier)
            .clickable(
                enabled = !locked,
                role = Role.RadioButton,
                onClickLabel = stringResource(R.string.cd_select_server, displayCountryName),
                onClick = onClick,
            )
            .padding(
                horizontal = dimens.cardPadding,
                vertical = dimens.cardPaddingCompact,
            )
            .testTag("server_row_${server.id}"),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(contentAlignment = Alignment.TopEnd) {
            Box(modifier = if (locked) Modifier.graphicsLayer { alpha = 0.45f } else Modifier) {
                CountryFlagBadge(
                    countryCode = server.country,
                    contentDescription = stringResource(R.string.cd_country_flag, displayCountryName),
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
            Spacer(Modifier.height(dimens.xxs))
            Text(
                text = if (locked) {
                    stringResource(R.string.servers_pro_required)
                } else {
                    localizedLocationDetail(server.region, server.displayName)
                },
                style = MaterialTheme.typography.bodySmall,
                color = colors.textMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }

        Spacer(Modifier.width(dimens.md))

        if (locked) {
            ShurikenBadge(
                color = colors.crimson,
                size = 16.dp,
            )
        } else {
            Column(horizontalAlignment = Alignment.End) {
                LoadIndicator(loadPercent = server.load)
                if (server.pingMs != null) {
                    Spacer(Modifier.height(dimens.xxs))
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        val pingTone = when {
                            server.pingMs <= 80 -> colors.emerald
                            server.pingMs <= 160 -> colors.amber
                            else -> colors.crimsonBright
                        }
                        SignalBarsIcon(
                            color = pingTone,
                            activeBars = when {
                                server.pingMs <= 80 -> 3
                                server.pingMs <= 160 -> 2
                                else -> 1
                            },
                            modifier = Modifier.size(dimens.signalIconSize),
                        )
                        Text(
                            text = "${server.pingMs} ms",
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
}
