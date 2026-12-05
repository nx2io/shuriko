package dev.shuriko.vpn.core.ui.components

import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlin.math.PI
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Traditional Japanese geometric patterns (wagara) rendered natively in Compose Canvas.
 * - [ASANOHA]: Hemp leaf star-hexagon lattice, symbolizing protection and resilience.
 * - [SEIGAIHA]: Concentric overlapping wave arcs, evoking calm, continuous encrypted flow.
 */
enum class WagaraPattern {
    ASANOHA,
    SEIGAIHA,
}

/**
 * Soft alpha-attenuation masks so wagara textures feel like watermarked washi paper
 * or subtle sumi screen-printing rather than noisy backgrounds.
 */
enum class WagaraMask {
    RADIAL_CENTER,
    TOP_FADE,
    BOTTOM_FADE,
    FULL_SUBTLE,
}

/**
 * Draws an ultra-subtle, theme-adaptive Japanese wagara pattern behind a composable.
 * Uses per-tile distance attenuation instead of offscreen compositing for smooth 60fps
 * rendering across all Android API levels.
 */
fun Modifier.wagaraBackground(
    pattern: WagaraPattern,
    strokeColor: Color,
    mask: WagaraMask = WagaraMask.RADIAL_CENTER,
    maxAlpha: Float = 0.045f,
    tileSize: Dp = 38.dp,
): Modifier = drawBehind {
    if (size.width <= 1f || size.height <= 1f || maxAlpha <= 0.001f) return@drawBehind
    val unitPx = tileSize.toPx().coerceAtLeast(16f)
    val strokePx = 0.85.dp.toPx()

    clipRect {
        when (pattern) {
            WagaraPattern.ASANOHA -> drawAsanohaPattern(
                strokeColor = strokeColor,
                maxAlpha = maxAlpha,
                mask = mask,
                hexRadius = unitPx * 0.56f,
                strokeWidth = strokePx,
            )

            WagaraPattern.SEIGAIHA -> drawSeigaihaPattern(
                strokeColor = strokeColor,
                maxAlpha = maxAlpha,
                mask = mask,
                waveRadius = unitPx * 0.52f,
                strokeWidth = strokePx,
            )
        }
    }
}

private fun DrawScope.maskFactor(x: Float, y: Float, mask: WagaraMask): Float {
    val w = size.width.coerceAtLeast(1f)
    val h = size.height.coerceAtLeast(1f)
    return when (mask) {
        WagaraMask.RADIAL_CENTER -> {
            val nx = (x - w * 0.5f) / (w * 0.52f)
            val ny = (y - h * 0.5f) / (h * 0.46f)
            val dist = hypot(nx, ny).coerceIn(0f, 1.2f)
            val falloff = (1f - dist).coerceIn(0f, 1f)
            falloff * falloff
        }

        WagaraMask.TOP_FADE -> {
            val t = (y / (h * 0.72f)).coerceIn(0f, 1f)
            val fade = 1f - t
            fade * fade
        }

        WagaraMask.BOTTOM_FADE -> {
            val t = ((h - y) / (h * 0.85f)).coerceIn(0f, 1f)
            val fade = 1f - t
            0.22f + 0.78f * fade * fade
        }

        WagaraMask.FULL_SUBTLE -> 0.85f
    }
}

/**
 * Draws interlocking hexagonal Asanoha (hemp leaf) motifs.
 * Each hexagon is partitioned into 6 equilateral triangles with traditional interior star ribs.
 */
private fun DrawScope.drawAsanohaPattern(
    strokeColor: Color,
    maxAlpha: Float,
    mask: WagaraMask,
    hexRadius: Float,
    strokeWidth: Float,
) {
    val sqrt3 = sqrt(3f)
    val colStep = hexRadius * 1.5f
    val rowStep = hexRadius * sqrt3
    val cols = ceil(size.width / colStep).toInt() + 2
    val rows = ceil(size.height / rowStep).toInt() + 2

    val angles = FloatArray(6) { i -> (i * 60.0 * PI / 180.0).toFloat() }
    val cosA = FloatArray(6) { i -> cos(angles[i]) }
    val sinA = FloatArray(6) { i -> sin(angles[i]) }

    for (col in -1..cols) {
        val cx = col * colStep
        val yOffset = if (col % 2 != 0) rowStep * 0.5f else 0f
        for (row in -1..rows) {
            val cy = row * rowStep + yOffset
            val alpha = maxAlpha * maskFactor(cx, cy, mask)
            if (alpha < 0.004f) continue

            val outerColor = strokeColor.copy(alpha = alpha)
            val innerRibColor = strokeColor.copy(alpha = alpha * 0.72f)
            val center = Offset(cx, cy)

            for (i in 0 until 6) {
                val next = (i + 1) % 6
                val v1 = Offset(cx + hexRadius * cosA[i], cy + hexRadius * sinA[i])
                val v2 = Offset(cx + hexRadius * cosA[next], cy + hexRadius * sinA[next])

                if (i < 3) {
                    drawLine(outerColor, v1, v2, strokeWidth = strokeWidth)
                }

                drawLine(outerColor, center, v1, strokeWidth = strokeWidth)

                val triCenter = Offset(
                    (cx + v1.x + v2.x) / 3f,
                    (cy + v1.y + v2.y) / 3f,
                )
                drawLine(innerRibColor, center, triCenter, strokeWidth = strokeWidth * 0.78f)
                drawLine(innerRibColor, v1, triCenter, strokeWidth = strokeWidth * 0.78f)
                drawLine(innerRibColor, v2, triCenter, strokeWidth = strokeWidth * 0.78f)
            }
        }
    }
}

/**
 * Draws staggered overlapping concentric Seigaiha (ocean wave) arcs.
 */
private fun DrawScope.drawSeigaihaPattern(
    strokeColor: Color,
    maxAlpha: Float,
    mask: WagaraMask,
    waveRadius: Float,
    strokeWidth: Float,
) {
    val colStep = waveRadius * 2f
    val rowStep = waveRadius * 0.55f
    val cols = ceil(size.width / colStep).toInt() + 2
    val rows = ceil(size.height / rowStep).toInt() + 3
    val ringRatios = floatArrayOf(1.0f, 0.74f, 0.48f, 0.24f)

    for (row in -1..rows) {
        val cy = row * rowStep
        val xShift = if (row % 2 != 0) waveRadius else 0f
        for (col in -1..cols) {
            val cx = col * colStep + xShift
            val alpha = maxAlpha * maskFactor(cx, cy, mask)
            if (alpha < 0.004f) continue

            for (ringIdx in ringRatios.indices) {
                val r = waveRadius * ringRatios[ringIdx]
                val ringAlpha = alpha * (1f - ringIdx * 0.14f)
                drawArc(
                    color = strokeColor.copy(alpha = ringAlpha),
                    startAngle = 195f,
                    sweepAngle = 150f,
                    useCenter = false,
                    topLeft = Offset(cx - r, cy - r),
                    size = Size(r * 2f, r * 2f),
                    style = Stroke(width = strokeWidth, cap = StrokeCap.Round),
                )
            }
        }
    }
}
