package dev.shuriko.vpn.feature.home.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.ui.components.WagaraMask
import dev.shuriko.vpn.core.ui.components.WagaraPattern
import dev.shuriko.vpn.core.ui.components.wagaraBackground
import dev.shuriko.vpn.core.ui.theme.ShurikoTextStyles
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import dev.shuriko.vpn.format.formatBytesCompact
import java.util.Locale

@Composable
internal fun TelemetryStrip(
    downMbps: Double,
    upMbps: Double,
    rxTotalBytes: Long,
    txTotalBytes: Long,
    active: Boolean,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.large)
            .background(colors.glassSurface)
            .wagaraBackground(
                pattern = WagaraPattern.SEIGAIHA,
                strokeColor = colors.wagaraStroke,
                mask = WagaraMask.BOTTOM_FADE,
                maxAlpha = if (colors.isDark) 0.036f else 0.044f,
                tileSize = 30.dp,
            )
            .border(
                width = dimens.hairlineBorder,
                color = colors.cardHighlight,
                shape = MaterialTheme.shapes.large,
            )
            .padding(
                horizontal = dimens.cardPadding,
                vertical = dimens.cardPaddingCompact,
            ),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            ThroughputColumn(
                modifier = Modifier.weight(1f),
                label = stringResource(R.string.home_downstream_label),
                mbps = downMbps,
                totalBytes = rxTotalBytes,
                accent = colors.emerald,
                isUpload = false,
                active = active,
            )

            Box(
                Modifier
                    .width(dimens.dividerHeight)
                    .height(dimens.telemetryDividerHeight)
                    .background(colors.borderSubtle),
            )

            ThroughputColumn(
                modifier = Modifier.weight(1f),
                label = stringResource(R.string.home_upstream_label),
                mbps = upMbps,
                totalBytes = txTotalBytes,
                accent = colors.crimsonBright,
                isUpload = true,
                active = active,
            )
        }
    }
}

@Composable
private fun ThroughputColumn(
    modifier: Modifier,
    label: String,
    mbps: Double,
    totalBytes: Long,
    accent: Color,
    isUpload: Boolean,
    active: Boolean,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens

    Column(
        modifier = modifier,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = colors.textMuted,
            maxLines = 1,
            softWrap = false,
        )
        Spacer(Modifier.height(dimens.xxs))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                modifier = Modifier
                    .size(18.dp)
                    .clip(MaterialTheme.shapes.extraSmall)
                    .background(
                        if (active) accent.copy(alpha = 0.14f) else colors.surfaceHigh,
                    ),
                contentAlignment = Alignment.Center,
            ) {
                DirectionArrowIcon(
                    up = isUpload,
                    color = if (active) accent else colors.textFaint,
                    modifier = Modifier.size(9.dp),
                )
            }
            Spacer(Modifier.width(dimens.sm))
            Text(
                text = String.format(Locale.US, "%.1f", mbps),
                style = ShurikoTextStyles.telemetryValue,
                color = if (active) colors.textPrimary else colors.textMuted,
                maxLines = 1,
                softWrap = false,
            )
            Spacer(Modifier.width(dimens.xs))
            Text(
                text = "Mbps",
                style = MaterialTheme.typography.bodySmall,
                color = colors.textMuted,
                maxLines = 1,
                softWrap = false,
            )
        }
        Spacer(Modifier.height(dimens.xxs))
        Text(
            text = if (active) formatBytesCompact(totalBytes) else stringResource(R.string.home_zero_bytes_session),
            style = MaterialTheme.typography.bodySmall,
            color = colors.textFaint,
            maxLines = 1,
            softWrap = false,
        )
    }
}

@Composable
private fun DirectionArrowIcon(
    up: Boolean,
    color: Color,
    modifier: Modifier = Modifier,
) {
    val strokeWidthDp = ShurikoTheme.dimens.activeBorder
    Canvas(modifier) {
        val width = size.width
        val height = size.height
        val strokePx = strokeWidthDp.toPx()
        val start = if (up) Offset(width * 0.5f, height) else Offset(width * 0.5f, 0f)
        val end = if (up) Offset(width * 0.5f, 0f) else Offset(width * 0.5f, height)
        drawLine(color, start, end, strokeWidth = strokePx, cap = StrokeCap.Round)
        val tip = if (up) 0f else height
        val wing = height * 0.36f
        drawLine(
            color = color,
            start = Offset(width * 0.5f, tip),
            end = Offset(width * 0.16f, if (up) wing else height - wing),
            strokeWidth = strokePx,
            cap = StrokeCap.Round,
        )
        drawLine(
            color = color,
            start = Offset(width * 0.5f, tip),
            end = Offset(width * 0.84f, if (up) wing else height - wing),
            strokeWidth = strokePx,
            cap = StrokeCap.Round,
        )
    }
}
