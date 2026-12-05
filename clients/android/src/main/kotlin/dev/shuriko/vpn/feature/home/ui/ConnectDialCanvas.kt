package dev.shuriko.vpn.feature.home.ui

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.core.ui.theme.ShurikoPalette
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

private const val CIRCLE_START_DEG = -90f
private const val CLOSED_CIRCLE_SWEEP_DEG = 360f
private const val INDETERMINATE_ARC_SWEEP_DEG = 240f
private const val TACTICAL_TICK_COUNT = 36

internal fun DrawScope.drawConnectDialCanvas(
    colors: ShurikoPalette,
    outerHairlineInset: Dp,
    outerHairlineStroke: Dp,
    ringInset: Dp,
    dropShadowOffsetY: Dp,
    dropShadowSpread: Dp,
    coreRatio: Float,
    ringStrokeWidth: Dp,
    connectedGlowAlpha: Float,
    disconnectedRingAlpha: Float,
    disconnectedInkColor: Color,
    discTopColor: Color,
    discBottomColor: Color,
    arcProgress: Float,
    slowSweepAngle: Float,
    active: Boolean,
    isConnecting: Boolean,
    indeterminateMode: Boolean,
    removeAnimations: Boolean,
) {
    val center = this.center
    val maxRadius = this.size.minDimension / 2f
    val discRadius = maxRadius * coreRatio

    val tickOuterRadius = maxRadius - outerHairlineInset.toPx()
    val tickInnerRadius = tickOuterRadius - 6.dp.toPx()
    val cardinalTickInnerRadius = tickInnerRadius - 2.dp.toPx()

    // Mathematically center the ring in the concentric channel between the core disc and ticks.
    val ringRadius = ((discRadius + cardinalTickInnerRadius) * 0.5f)
        .coerceAtMost(maxRadius - ringInset.toPx().coerceAtLeast(0f) + 6.dp.toPx())
        .coerceAtLeast(discRadius + 4.dp.toPx())
    val ringStrokePx = ringStrokeWidth.toPx().coerceAtLeast(2.dp.toPx())
    val ringArcTopLeft = Offset(center.x - ringRadius, center.y - ringRadius)
    val ringArcSize = Size(ringRadius * 2f, ringRadius * 2f)

    // 1. State-aware soft vermilion radial glow behind the dial
    if (connectedGlowAlpha > 0.001f) {
        drawCircle(
            brush = Brush.radialGradient(
                colorStops = arrayOf(
                    0.0f to Color.Transparent,
                    0.52f to colors.crimson.copy(alpha = 0.09f * connectedGlowAlpha),
                    0.75f to colors.crimson.copy(alpha = 0.24f * connectedGlowAlpha),
                    0.90f to colors.crimsonBright.copy(alpha = 0.14f * connectedGlowAlpha),
                    1.0f to Color.Transparent,
                ),
                center = center,
                radius = maxRadius,
            ),
            radius = maxRadius,
            center = center,
        )
    }

    // 2. Precision 36-segment outer tactical notched tick ring
    val tickStrokePx = 2.dp.toPx()

    for (i in 0 until TACTICAL_TICK_COUNT) {
        val deg = CIRCLE_START_DEG + (i * (360f / TACTICAL_TICK_COUNT))
        val rad = (deg * PI / 180.0).toFloat()
        val cosA = cos(rad)
        val sinA = sin(rad)
        val fraction = i.toFloat() / TACTICAL_TICK_COUNT.toFloat()

        val isLit = when {
            active -> true
            isConnecting && indeterminateMode && !removeAnimations -> {
                val relDeg = normalizeAngleDeg(deg - (CIRCLE_START_DEG + slowSweepAngle))
                relDeg <= INDETERMINATE_ARC_SWEEP_DEG
            }
            arcProgress > 0.01f -> fraction <= arcProgress
            else -> false
        }

        val tickColor = if (isLit) {
            colors.dialTickActive.copy(alpha = if (active) 0.82f else 0.68f)
        } else {
            colors.dialTickInactive
        }

        val isCardinal = i % 9 == 0
        val inner = if (isCardinal) cardinalTickInnerRadius else tickInnerRadius

        drawLine(
            color = tickColor,
            start = Offset(center.x + inner * cosA, center.y + inner * sinA),
            end = Offset(center.x + tickOuterRadius * cosA, center.y + tickOuterRadius * sinA),
            strokeWidth = if (isCardinal) tickStrokePx * 1.15f else tickStrokePx,
            cap = StrokeCap.Round,
        )
    }

    // 3. Soft drop shadow beneath the core button disc
    val shadowRadius = discRadius + dropShadowSpread.toPx()
    val shadowCenter = Offset(center.x, center.y + dropShadowOffsetY.toPx())
    drawCircle(
        brush = Brush.radialGradient(
            colorStops = arrayOf(
                0.0f to Color.Black.copy(alpha = if (colors.isDark) 0.56f else 0.16f),
                0.72f to Color.Black.copy(alpha = if (colors.isDark) 0.34f else 0.07f),
                1.0f to Color.Transparent,
            ),
            center = shadowCenter,
            radius = shadowRadius,
        ),
        radius = shadowRadius,
        center = shadowCenter,
    )

    // 4. Clean concentric recessed track ring (always centered, zero segment artifacts)
    val trackStrokePx = ringStrokePx.coerceAtLeast(3.dp.toPx())
    val trackColor = if (disconnectedRingAlpha > 0.01f) {
        colors.dialRingOuter.copy(alpha = if (colors.isDark) 0.92f else 0.88f)
    } else {
        colors.dialRingOuter.copy(alpha = 0.55f)
    }
    drawCircle(
        color = trackColor,
        radius = ringRadius,
        center = center,
        style = Stroke(width = trackStrokePx),
    )
    if (disconnectedRingAlpha > 0.01f) {
        drawCircle(
            color = disconnectedInkColor.copy(
                alpha = (disconnectedInkColor.alpha * 0.45f * disconnectedRingAlpha).coerceIn(0f, 1f),
            ),
            radius = ringRadius,
            center = center,
            style = Stroke(width = 1.25.dp.toPx()),
        )
    }

    // 5. Connecting / Connected smooth vermilion ring
    if (arcProgress > 0.005f) {
        when {
            active && arcProgress >= 0.985f -> {
                rotate(degrees = CIRCLE_START_DEG, pivot = center) {
                    drawCircle(
                        brush = Brush.sweepGradient(
                            colorStops = arrayOf(
                                0.0f to colors.crimson,
                                0.35f to colors.crimsonBright,
                                0.70f to colors.crimson,
                                1.0f to colors.crimson,
                            ),
                            center = center,
                        ),
                        radius = ringRadius,
                        center = center,
                        style = Stroke(width = ringStrokePx),
                    )
                }
            }

            isConnecting && indeterminateMode && !removeAnimations -> {
                val startAngle = (CIRCLE_START_DEG + slowSweepAngle) % 360f
                val sweepFraction = (INDETERMINATE_ARC_SWEEP_DEG / 360f).coerceIn(0.1f, 0.9f)
                val tailColor = colors.crimson.copy(alpha = 0.06f)
                rotate(degrees = startAngle, pivot = center) {
                    drawArc(
                        brush = Brush.sweepGradient(
                            colorStops = arrayOf(
                                0.0f to tailColor,
                                (sweepFraction * 0.45f) to colors.crimson.copy(alpha = 0.62f),
                                (sweepFraction * 0.88f) to colors.crimson,
                                sweepFraction to colors.crimsonBright,
                                (sweepFraction + 0.08f).coerceAtMost(0.94f) to colors.crimsonBright,
                                0.97f to tailColor,
                                1.0f to tailColor,
                            ),
                            center = center,
                        ),
                        startAngle = 0f,
                        sweepAngle = INDETERMINATE_ARC_SWEEP_DEG,
                        useCenter = false,
                        topLeft = ringArcTopLeft,
                        size = ringArcSize,
                        style = Stroke(width = ringStrokePx, cap = StrokeCap.Round),
                    )
                }
            }

            else -> {
                val sweepAngle = (CLOSED_CIRCLE_SWEEP_DEG * arcProgress).coerceIn(0f, 360f)
                drawArc(
                    color = colors.crimson,
                    startAngle = CIRCLE_START_DEG,
                    sweepAngle = sweepAngle,
                    useCenter = false,
                    topLeft = ringArcTopLeft,
                    size = ringArcSize,
                    style = Stroke(width = ringStrokePx, cap = StrokeCap.Round),
                )
            }
        }
    }

    // 6. Beveled obsidian / alabaster hardware disc
    drawCircle(
        brush = Brush.verticalGradient(
            colors = listOf(discTopColor, discBottomColor),
            startY = center.y - discRadius,
            endY = center.y + discRadius,
        ),
        radius = discRadius,
        center = center,
    )

    // 7. Soft inner shadow around the disc perimeter
    drawCircle(
        brush = Brush.radialGradient(
            colorStops = arrayOf(
                0.0f to Color.Transparent,
                0.76f to Color.Transparent,
                0.92f to Color.Black.copy(alpha = if (colors.isDark) 0.26f else 0.035f),
                1.0f to Color.Black.copy(alpha = if (colors.isDark) 0.46f else 0.075f),
            ),
            center = center,
            radius = discRadius,
        ),
        radius = discRadius,
        center = center,
    )

    // 8. Top specular bevel arc + inner rim hairline
    val rimSize = Size(discRadius * 2f, discRadius * 2f)
    val rimTopLeft = Offset(center.x - discRadius, center.y - discRadius)
    drawCircle(
        color = if (active) {
            colors.crimsonBright.copy(alpha = 0.36f)
        } else {
            colors.cardHighlight
        },
        radius = discRadius - 0.5.dp.toPx(),
        center = center,
        style = Stroke(width = outerHairlineStroke.toPx()),
    )
    drawArc(
        brush = Brush.verticalGradient(
            colors = listOf(
                Color.White.copy(alpha = if (colors.isDark) 0.16f else 0.55f),
                Color.Transparent,
            ),
            startY = center.y - discRadius,
            endY = center.y,
        ),
        startAngle = 210f,
        sweepAngle = 120f,
        useCenter = false,
        topLeft = rimTopLeft,
        size = rimSize,
        style = Stroke(width = 1.2.dp.toPx(), cap = StrokeCap.Round),
    )
}
