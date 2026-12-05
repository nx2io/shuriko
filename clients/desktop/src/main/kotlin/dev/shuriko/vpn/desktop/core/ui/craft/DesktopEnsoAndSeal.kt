package dev.shuriko.vpn.desktop.core.ui.craft

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Fill
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.sin

fun DrawScope.drawBrushedEnsoRing(
    center: Offset,
    radius: Float,
    startAngleDeg: Float,
    sweepAngleDeg: Float,
    baseStrokePx: Float,
    primaryColor: Color,
    highlightColor: Color = primaryColor,
    closedSeal: Boolean = false,
    alpha: Float = 1f,
) {
    if (sweepAngleDeg <= 1f || alpha <= 0.005f || radius <= 2f) return
    val finalAlpha = (primaryColor.alpha * alpha).coerceIn(0f, 1f)
    if (finalAlpha <= 0.005f) return

    val effectiveBrush = Brush.sweepGradient(
        colorStops = arrayOf(
            0.0f to primaryColor.copy(alpha = finalAlpha),
            0.40f to highlightColor.copy(alpha = finalAlpha),
            0.80f to primaryColor.copy(alpha = finalAlpha),
            1.0f to primaryColor.copy(alpha = finalAlpha),
        ),
        center = center,
    )

    if (closedSeal && sweepAngleDeg >= 359f) {
        rotate(degrees = startAngleDeg, pivot = center) {
            drawCircle(
                brush = effectiveBrush,
                radius = radius,
                center = center,
                style = Stroke(width = baseStrokePx.coerceAtLeast(1.5f)),
            )
        }
        return
    }

    val steps = max(48, (sweepAngleDeg / 3f).toInt().coerceAtMost(128))
    val stepRad = (sweepAngleDeg * PI / 180.0) / steps
    val startRad = startAngleDeg * PI / 180.0

    fun halfWidthAt(t: Float): Float {
        val factor = when {
            t < 0.14f -> {
                val u = t / 0.14f
                0.78f + 0.30f * sin((u * PI * 0.5).toFloat())
            }
            t < 0.72f -> {
                val u = (t - 0.14f) / 0.58f
                1.08f - 0.20f * u
            }
            else -> {
                val u = (t - 0.72f) / 0.28f
                (0.88f * (1f - 0.52f * u)).coerceAtLeast(0.38f)
            }
        }
        return (baseStrokePx * factor * 0.5f).coerceAtLeast(0.75f)
    }

    val outerPts = ArrayList<Offset>(steps + 1)
    val innerPts = ArrayList<Offset>(steps + 1)
    for (i in 0..steps) {
        val t = i.toFloat() / steps
        val angle = startRad + stepRad * i
        val c = cos(angle).toFloat()
        val s = sin(angle).toFloat()
        val hw = halfWidthAt(t)
        outerPts.add(Offset(center.x + (radius + hw) * c, center.y + (radius + hw) * s))
        innerPts.add(Offset(center.x + (radius - hw) * c, center.y + (radius - hw) * s))
    }

    val path = Path().apply {
        moveTo(outerPts[0].x, outerPts[0].y)
        for (i in 1..steps) {
            lineTo(outerPts[i].x, outerPts[i].y)
        }
        val endAngle = startRad + stepRad * steps
        val endCenter = Offset(
            center.x + radius * cos(endAngle).toFloat(),
            center.y + radius * sin(endAngle).toFloat(),
        )
        val endHalfW = halfWidthAt(1f)
        val capSteps = 10
        for (j in 1 until capSteps) {
            val phi = endAngle + (PI * j / capSteps)
            lineTo(
                endCenter.x + endHalfW * cos(phi).toFloat(),
                endCenter.y + endHalfW * sin(phi).toFloat(),
            )
        }
        for (i in steps downTo 0) {
            lineTo(innerPts[i].x, innerPts[i].y)
        }
        val startCenter = Offset(
            center.x + radius * cos(startRad).toFloat(),
            center.y + radius * sin(startRad).toFloat(),
        )
        val startHalfW = halfWidthAt(0f)
        for (j in 1 until capSteps) {
            val phi = startRad + PI + (PI * j / capSteps)
            lineTo(
                startCenter.x + startHalfW * cos(phi).toFloat(),
                startCenter.y + startHalfW * sin(phi).toFloat(),
            )
        }
        close()
    }

    drawPath(path = path, brush = effectiveBrush, style = Fill)
}

@Composable
fun DesktopHankoSealBadge(
    glyph: String,
    modifier: Modifier = Modifier,
    size: Dp = 44.dp,
    sealColor: Color = ShurikoDesktopThemeTokens.colors.crimson,
    filled: Boolean = true,
) {
    val shape = RoundedCornerShape(size * 0.22f)
    val bgColor = if (filled) sealColor else Color.Transparent
    val fgColor = if (filled) Color(0xFFFDF8F4) else sealColor

    Box(
        modifier = modifier
            .size(size)
            .clip(shape)
            .background(bgColor)
            .border(
                width = if (filled) 1.5.dp else 1.75.dp,
                color = if (filled) Color(0x40FDF8F4) else sealColor,
                shape = shape,
            ),
        contentAlignment = Alignment.Center,
    ) {
        Canvas(modifier = Modifier.matchParentSize()) {
            val inset = 3.5.dp.toPx()
            drawRoundRect(
                color = fgColor.copy(alpha = if (filled) 0.48f else 0.72f),
                topLeft = Offset(inset, inset),
                size = Size(this.size.width - inset * 2f, this.size.height - inset * 2f),
                cornerRadius = CornerRadius(
                    this.size.width * 0.14f,
                    this.size.width * 0.14f,
                ),
                style = Stroke(width = 1.dp.toPx()),
            )
        }
        Text(
            text = glyph,
            color = fgColor,
            fontSize = (size.value * 0.44f).sp,
            fontWeight = FontWeight.Bold,
            maxLines = 1,
            softWrap = false,
        )
    }
}
