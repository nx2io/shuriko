package dev.shuriko.vpn.core.ui.components

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.ui.theme.ShurikoTextStyles
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import dev.shuriko.vpn.core.tunnel.ConnectionPhase

@Composable
fun ConnectionStatusChip(
    phase: ConnectionPhase,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val active = phase == ConnectionPhase.ACTIVE
    val busy = phase in listOf(
        ConnectionPhase.PREPARING,
        ConnectionPhase.PERMISSION,
        ConnectionPhase.STARTING,
        ConnectionPhase.STOPPING,
    )
    val failed = phase == ConnectionPhase.ERROR

    val targetDotColor = when {
        active -> colors.emerald
        busy -> colors.amber
        failed -> colors.crimsonBright
        else -> colors.textMuted
    }
    val dotColor by animateColorAsState(
        targetValue = targetDotColor,
        animationSpec = tween(350),
        label = "status-dot-color",
    )

    val targetContainerColor = when {
        active -> colors.emeraldContainer.copy(alpha = if (colors.isDark) 0.90f else 0.96f)
        busy -> colors.amberContainer.copy(alpha = if (colors.isDark) 0.90f else 0.96f)
        failed -> colors.crimsonContainer.copy(alpha = if (colors.isDark) 0.90f else 0.96f)
        else -> colors.glassSurface
    }
    val containerColor by animateColorAsState(
        targetValue = targetContainerColor,
        animationSpec = tween(350),
        label = "status-container-color",
    )

    val targetBorderColor = when {
        active -> colors.emerald.copy(alpha = 0.42f)
        busy -> colors.amber.copy(alpha = 0.45f)
        failed -> colors.crimsonBright.copy(alpha = 0.45f)
        else -> colors.cardHighlight
    }
    val borderColor by animateColorAsState(
        targetValue = targetBorderColor,
        animationSpec = tween(350),
        label = "status-border-color",
    )

    val transition = rememberInfiniteTransition(label = "status-pulse")
    val pulseAlpha by transition.animateFloat(
        initialValue = 0.30f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(850), RepeatMode.Reverse),
        label = "status-pulse-alpha",
    )

    val hankoGlyph = when {
        active -> "護"
        busy -> "結"
        failed -> "警"
        else -> "静"
    }

    Row(
        modifier = modifier
            .clip(MaterialTheme.shapes.small)
            .background(containerColor)
            .border(
                width = dimens.hairlineBorder,
                color = borderColor,
                shape = MaterialTheme.shapes.small,
            )
            .padding(
                start = 6.dp,
                end = 8.dp,
                top = 5.dp,
                bottom = 5.dp,
            )
            .testTag("connection_status_chip"),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        HankoSealBadge(
            glyph = hankoGlyph,
            tint = dotColor,
            containerColor = containerColor,
            size = 16.dp,
            filled = active || busy || failed,
            pulsingAlpha = if (busy) pulseAlpha else 1f,
        )
        Spacer(Modifier.width(dimens.sm))
        Text(
            text = localizedPhaseTitle(phase),
            style = MaterialTheme.typography.labelLarge.copy(
                lineHeight = MaterialTheme.typography.labelMedium.lineHeight,
            ),
            color = when {
                active -> colors.emerald
                busy -> colors.amber
                failed -> colors.onCrimsonContainer
                else -> colors.textPrimary
            },
            maxLines = 1,
            softWrap = false,
        )
    }
}

@Composable
fun localizedPhaseTitle(phase: ConnectionPhase): String = when (phase) {
    ConnectionPhase.IDLE -> stringResource(R.string.status_disconnected)
    ConnectionPhase.PERMISSION -> stringResource(R.string.status_awaiting_permission)
    ConnectionPhase.PREPARING -> stringResource(R.string.status_preparing_tunnel)
    ConnectionPhase.STARTING -> stringResource(R.string.status_establishing_link)
    ConnectionPhase.ACTIVE -> stringResource(R.string.status_protected)
    ConnectionPhase.STOPPING -> stringResource(R.string.status_disconnecting)
    ConnectionPhase.ERROR -> stringResource(R.string.status_connection_error)
}

fun phaseTitle(phase: ConnectionPhase): String = when (phase) {
    ConnectionPhase.IDLE -> "DISCONNECTED"
    ConnectionPhase.PERMISSION -> "AWAITING PERMISSION"
    ConnectionPhase.PREPARING -> "PREPARING TUNNEL"
    ConnectionPhase.STARTING -> "ESTABLISHING LINK"
    ConnectionPhase.ACTIVE -> "PROTECTED"
    ConnectionPhase.STOPPING -> "DISCONNECTING"
    ConnectionPhase.ERROR -> "CONNECTION ERROR"
}

@Composable
fun LatencyBadge(
    pingMs: Int?,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val tone = when {
        pingMs == null -> colors.textMuted
        pingMs <= 80 -> colors.emerald
        pingMs <= 160 -> colors.amber
        else -> colors.crimsonBright
    }

    Row(
        modifier = modifier
            .clip(MaterialTheme.shapes.extraSmall)
            .background(colors.surfaceHigh)
            .border(
                width = dimens.hairlineBorder,
                color = colors.borderSubtle,
                shape = MaterialTheme.shapes.extraSmall,
            )
            .padding(
                horizontal = dimens.latencyBadgeHorizontalPadding,
                vertical = dimens.latencyBadgeVerticalPadding,
            ),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        SignalBarsIcon(
            color = tone,
            activeBars = when {
                pingMs == null -> 2
                pingMs <= 80 -> 3
                pingMs <= 160 -> 2
                else -> 1
            },
            modifier = Modifier.size(dimens.signalIconSize),
        )
        Spacer(Modifier.width(dimens.xs))
        Text(
            text = pingMs?.let { "$it ms" } ?: "— ms",
            style = ShurikoTextStyles.metricBadge,
            color = tone,
            maxLines = 1,
            softWrap = false,
        )
    }
}

@Composable
fun LoadIndicator(
    loadPercent: Int,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val clamped = loadPercent.coerceIn(0, 100)
    val tone = when {
        clamped < 50 -> colors.emerald
        clamped < 80 -> colors.amber
        else -> colors.crimsonBright
    }

    Row(
        modifier = modifier,
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(dimens.sm),
    ) {
        Box(
            modifier = Modifier
                .width(dimens.loadBarWidth)
                .height(dimens.loadBarHeight)
                .clip(MaterialTheme.shapes.extraSmall)
                .background(colors.surfaceHighest),
        ) {
            Box(
                modifier = Modifier
                    .width(dimens.loadBarWidth * (clamped.coerceAtLeast(6) / 100f))
                    .height(dimens.loadBarHeight)
                    .clip(MaterialTheme.shapes.extraSmall)
                    .background(tone),
            )
        }
        Text(
            text = "$clamped%",
            style = ShurikoTextStyles.metricBadge,
            color = colors.textSecondary,
            maxLines = 1,
            softWrap = false,
        )
    }
}

@Composable
fun SignalBarsIcon(
    color: Color,
    activeBars: Int = 3,
    modifier: Modifier = Modifier,
) {
    val inactiveColor = color.copy(alpha = 0.28f)
    Canvas(modifier) {
        val width = size.width
        val height = size.height
        val bar = width * 0.22f
        val gap = width * 0.17f
        val heights = floatArrayOf(0.42f, 0.70f, 1.0f)
        heights.forEachIndexed { index, fraction ->
            val barHeight = height * fraction
            drawRoundRect(
                color = if (index < activeBars) color else inactiveColor,
                topLeft = Offset(index * (bar + gap), height - barHeight),
                size = Size(bar, barHeight),
                cornerRadius = CornerRadius(bar / 2f, bar / 2f),
            )
        }
    }
}
