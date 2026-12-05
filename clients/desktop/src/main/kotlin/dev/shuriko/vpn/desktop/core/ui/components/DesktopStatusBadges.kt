package dev.shuriko.vpn.desktop.core.ui.components

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.FastOutSlowInEasing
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
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.WarningAmber
import androidx.compose.material3.Icon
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
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.desktop.app.model.DesktopConnectionPhase
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopColors
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens

data class DesktopPingQuality(
    val color: Color,
    val activeBars: Int,
)

/**
 * Shared latency quality tier mapping used by [DesktopLatencyBadge] and server picker rows.
 */
fun pingQualityFor(pingMs: Int, colors: ShurikoDesktopColors): DesktopPingQuality = when {
    pingMs <= 80 -> DesktopPingQuality(color = colors.emerald, activeBars = 3)
    pingMs <= 160 -> DesktopPingQuality(color = colors.amber, activeBars = 2)
    else -> DesktopPingQuality(color = colors.crimsonBright, activeBars = 1)
}

@Composable
fun DesktopConnectionStatusChip(
    phase: DesktopConnectionPhase,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    val label = when (phase) {
        DesktopConnectionPhase.IDLE -> desktopString("status_disconnected")
        DesktopConnectionPhase.PREPARING -> desktopString("status_preparing_tunnel")
        DesktopConnectionPhase.STARTING -> desktopString("status_establishing_link")
        DesktopConnectionPhase.ACTIVE -> desktopString("status_protected")
        DesktopConnectionPhase.STOPPING -> desktopString("status_disconnecting")
        DesktopConnectionPhase.ERROR -> desktopString("status_connection_error")
    }
    val dotColor by animateColorAsState(
        targetValue = when (phase) {
            DesktopConnectionPhase.ACTIVE -> colors.emerald
            DesktopConnectionPhase.PREPARING,
            DesktopConnectionPhase.STARTING,
            DesktopConnectionPhase.STOPPING,
            -> colors.amber
            DesktopConnectionPhase.ERROR -> colors.crimsonBright
            DesktopConnectionPhase.IDLE -> colors.textFaint
        },
        animationSpec = tween(240),
        label = "status_dot_color",
    )
    val bgColor = when (phase) {
        DesktopConnectionPhase.ACTIVE -> colors.emeraldContainer
        DesktopConnectionPhase.PREPARING,
        DesktopConnectionPhase.STARTING,
        DesktopConnectionPhase.STOPPING,
        -> colors.amberContainer
        DesktopConnectionPhase.ERROR -> colors.crimsonContainer
        DesktopConnectionPhase.IDLE -> colors.glassSurface
    }
    val pulsing = phase == DesktopConnectionPhase.ACTIVE ||
        phase == DesktopConnectionPhase.PREPARING ||
        phase == DesktopConnectionPhase.STARTING

    val pulseTransition = rememberInfiniteTransition(label = "chip_pulse")
    val pulseAlpha by pulseTransition.animateFloat(
        initialValue = 1f,
        targetValue = if (pulsing) 0.35f else 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(900, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "chip_dot_alpha",
    )

    Row(
        modifier = modifier
            .clip(RoundedCornerShape(999.dp))
            .background(bgColor)
            .border(1.dp, dotColor.copy(alpha = 0.35f), RoundedCornerShape(999.dp))
            .padding(horizontal = 12.dp, vertical = 6.dp)
            .testTag("connection_status_chip"),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Box(
            modifier = Modifier
                .size(8.dp)
                .clip(CircleShape)
                .background(dotColor.copy(alpha = pulseAlpha)),
        )
        Text(
            text = label,
            style = MaterialTheme.typography.labelMedium,
            color = if (phase == DesktopConnectionPhase.IDLE) colors.textSecondary else dotColor,
            maxLines = 1,
            softWrap = false,
        )
    }
}

@Composable
fun DesktopSignalBarsIcon(
    color: Color,
    activeBars: Int,
    modifier: Modifier = Modifier,
) {
    val mutedColor = ShurikoDesktopThemeTokens.colors.border
    Canvas(modifier = modifier.size(14.dp)) {
        val barWidth = size.width * 0.22f
        val gap = size.width * 0.14f
        val heights = listOf(0.42f, 0.70f, 1.0f)
        heights.forEachIndexed { idx, hRatio ->
            val h = size.height * hRatio
            val x = idx * (barWidth + gap)
            drawRoundRect(
                color = if (idx < activeBars) color else mutedColor,
                topLeft = Offset(x, size.height - h),
                size = Size(barWidth, h),
                cornerRadius = CornerRadius(barWidth * 0.5f, barWidth * 0.5f),
            )
        }
    }
}

@Composable
fun DesktopLatencyBadge(
    pingMs: Int?,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    if (pingMs == null) return
    val quality = pingQualityFor(pingMs, colors)
    Row(
        modifier = modifier
            .clip(MaterialTheme.shapes.extraSmall)
            .background(colors.surfaceHigh)
            .padding(horizontal = 8.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        DesktopSignalBarsIcon(
            color = quality.color,
            activeBars = quality.activeBars,
            modifier = Modifier.size(12.dp),
        )
        Text(
            text = "$pingMs ms",
            style = MaterialTheme.typography.labelSmall,
            color = colors.textPrimary,
            maxLines = 1,
            softWrap = false,
        )
    }
}

@Composable
fun DesktopLoadIndicator(
    loadPercent: Int,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    val clamped = loadPercent.coerceIn(0, 100)
    val tone = when {
        clamped <= 45 -> colors.emerald
        clamped <= 75 -> colors.amber
        else -> colors.crimsonBright
    }
    Row(
        modifier = modifier,
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Box(
            modifier = Modifier
                .size(6.dp)
                .clip(CircleShape)
                .background(tone),
        )
        Text(
            text = "$clamped%",
            style = MaterialTheme.typography.labelSmall,
            color = colors.textSecondary,
            maxLines = 1,
            softWrap = false,
        )
    }
}

@Composable
fun DesktopStatusWarningBanner(
    message: String,
    isError: Boolean = false,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    val tint = if (isError) colors.crimsonBright else colors.amber
    val bg = if (isError) colors.crimsonContainer else colors.amberContainer

    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.medium)
            .background(bg)
            .border(1.dp, tint.copy(alpha = 0.45f), MaterialTheme.shapes.medium)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Icon(
            imageVector = Icons.Outlined.WarningAmber,
            contentDescription = null,
            tint = tint,
            modifier = Modifier.size(18.dp),
        )
        Text(
            text = message,
            style = MaterialTheme.typography.bodySmall,
            color = colors.textPrimary,
            modifier = Modifier.weight(1f),
        )
    }
}
