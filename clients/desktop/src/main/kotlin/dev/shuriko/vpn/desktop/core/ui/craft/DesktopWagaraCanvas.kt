package dev.shuriko.vpn.desktop.core.ui.craft

import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.sin
import kotlin.math.sqrt

enum class DesktopWagaraPattern {
    ASANOHA,
    SEIGAIHA,
}

enum class DesktopWagaraMask {
    RADIAL_CENTER,
    TOP_FADE,
    FULL,
}

fun Modifier.desktopWagaraBackground(
    pattern: DesktopWagaraPattern,
    strokeColor: Color,
    mask: DesktopWagaraMask = DesktopWagaraMask.RADIAL_CENTER,
    maxAlpha: Float = 0.045f,
    tileSize: Dp = 44.dp,
    centerYFraction: Float = 0.42f,
): Modifier = drawBehind {
    val tilePx = tileSize.toPx().coerceAtLeast(18f)
    val strokePx = 0.85.dp.toPx()
    val w = size.width
    val h = size.height
    if (w <= 0f || h <= 0f) return@drawBehind

    val cx = w * 0.5f
    val cy = h * centerYFraction
    val maxRadius = (max(w, h) * 0.65f).coerceAtLeast(1f)

    fun maskFactor(px: Float, py: Float): Float = when (mask) {
        DesktopWagaraMask.FULL -> 1f
        DesktopWagaraMask.TOP_FADE -> (1f - (py / (h * 0.85f))).coerceIn(0f, 1f)
        DesktopWagaraMask.RADIAL_CENTER -> {
            val d = hypot(px - cx, py - cy) / maxRadius
            (1f - d * d).coerceIn(0f, 1f)
        }
    }

    clipRect {
        when (pattern) {
            DesktopWagaraPattern.ASANOHA -> {
                val r = tilePx * 0.52f
                val dx = r * sqrt(3f)
                val dy = r * 1.5f
                val cols = (w / dx).toInt() + 3
                val rows = (h / dy).toInt() + 3
                for (row in -1..rows) {
                    val xOffset = if (row % 2 == 0) 0f else dx * 0.5f
                    val y = row * dy
                    for (col in -1..cols) {
                        val x = col * dx + xOffset
                        val alpha = maxAlpha * maskFactor(x, y)
                        if (alpha < 0.004f) continue
                        val color = strokeColor.copy(alpha = alpha)
                        drawAsanohaCell(Offset(x, y), r, color, strokePx)
                    }
                }
            }
            DesktopWagaraPattern.SEIGAIHA -> {
                val r = tilePx * 0.56f
                val dx = r * 2f
                val dy = r * 0.52f
                val cols = (w / dx).toInt() + 3
                val rows = (h / dy).toInt() + 3
                for (row in -1..rows) {
                    val xOffset = if (row % 2 == 0) 0f else r
                    val y = row * dy
                    for (col in -1..cols) {
                        val x = col * dx + xOffset
                        val alpha = maxAlpha * maskFactor(x, y)
                        if (alpha < 0.004f) continue
                        val color = strokeColor.copy(alpha = alpha)
                        for (ring in 1..3) {
                            val rr = r * (ring / 3f)
                            drawArc(
                                color = color,
                                startAngle = 180f,
                                sweepAngle = 180f,
                                useCenter = false,
                                topLeft = Offset(x - rr, y - rr),
                                size = Size(rr * 2f, rr * 2f),
                                style = Stroke(width = strokePx),
                            )
                        }
                    }
                }
            }
        }
    }
}

private fun DrawScope.drawAsanohaCell(
    center: Offset,
    radius: Float,
    color: Color,
    strokeWidth: Float,
) {
    val outer = Array(6) { i ->
        val angle = (i * 60.0 - 90.0) * PI / 180.0
        Offset(
            center.x + radius * cos(angle).toFloat(),
            center.y + radius * sin(angle).toFloat(),
        )
    }
    val innerR = radius * 0.36f
    val inner = Array(6) { i ->
        val angle = (i * 60.0 - 60.0) * PI / 180.0
        Offset(
            center.x + innerR * cos(angle).toFloat(),
            center.y + innerR * sin(angle).toFloat(),
        )
    }
    for (i in 0 until 6) {
        val next = (i + 1) % 6
        drawLine(color = color, start = outer[i], end = outer[next], strokeWidth = strokeWidth)
        drawLine(color = color, start = center, end = outer[i], strokeWidth = strokeWidth)
        drawLine(color = color, start = center, end = inner[i], strokeWidth = strokeWidth)
        drawLine(color = color, start = outer[i], end = inner[i], strokeWidth = strokeWidth)
        drawLine(color = color, start = outer[next], end = inner[i], strokeWidth = strokeWidth)
    }
}
