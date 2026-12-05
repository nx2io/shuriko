package dev.shuriko.vpn.core.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.shuriko.vpn.core.ui.theme.NotoSansJpFontFamily

/**
 * Authentic carved Japanese square Hanko / Rakkān seal stamp badge.
 *
 * - [filled] = true renders a hakubun-style ink seal (solid vermilion/jade stamp with ivory frame & glyph).
 * - [filled] = false renders a shubun-style carved border stamp (tinted paper fill with crisp outer frame & glyph).
 * - Always marked decorative (`clearAndSetSemantics {}`) because it pairs with localized text labels
 *   across all 11 supported languages.
 */
@Composable
fun HankoSealBadge(
    glyph: String,
    tint: Color,
    containerColor: Color,
    modifier: Modifier = Modifier,
    size: Dp = 20.dp,
    filled: Boolean = false,
    pulsingAlpha: Float = 1f,
) {
    val effectiveTint = tint.copy(alpha = (tint.alpha * pulsingAlpha).coerceIn(0f, 1f))
    val glyphColor = if (filled) Color(0xFFFCFBF7) else effectiveTint
    val fontSizeSp = (size.value * 0.56f).coerceIn(9.5f, 30f).sp

    Box(
        modifier = modifier
            .size(size)
            .clearAndSetSemantics {},
        contentAlignment = Alignment.Center,
    ) {
        Canvas(Modifier.fillMaxSize()) {
            val side = this.size.minDimension
            val cornerPx = (side * 0.16f).coerceIn(2.dp.toPx(), 6.dp.toPx())
            val outerStrokePx = (side * 0.068f).coerceIn(1.1.dp.toPx(), 1.8.dp.toPx())
            val halfStroke = outerStrokePx / 2f

            if (filled) {
                drawRoundRect(
                    color = effectiveTint,
                    topLeft = Offset.Zero,
                    size = Size(side, side),
                    cornerRadius = CornerRadius(cornerPx, cornerPx),
                )
                val innerInset = (side * 0.11f).coerceAtLeast(2.dp.toPx())
                if (side >= 22.dp.toPx()) {
                    drawRoundRect(
                        color = Color(0xFFFCFBF7).copy(alpha = 0.34f),
                        topLeft = Offset(innerInset, innerInset),
                        size = Size(side - innerInset * 2f, side - innerInset * 2f),
                        cornerRadius = CornerRadius((cornerPx * 0.65f).coerceAtLeast(1f), (cornerPx * 0.65f).coerceAtLeast(1f)),
                        style = Stroke(width = 0.75.dp.toPx()),
                    )
                }
            } else {
                drawRoundRect(
                    color = containerColor.copy(alpha = 0.85f),
                    topLeft = Offset(halfStroke, halfStroke),
                    size = Size(side - outerStrokePx, side - outerStrokePx),
                    cornerRadius = CornerRadius(cornerPx, cornerPx),
                )
                drawRoundRect(
                    color = effectiveTint,
                    topLeft = Offset(halfStroke, halfStroke),
                    size = Size(side - outerStrokePx, side - outerStrokePx),
                    cornerRadius = CornerRadius(cornerPx, cornerPx),
                    style = Stroke(width = outerStrokePx),
                )
                if (side >= 24.dp.toPx()) {
                    val innerInset = outerStrokePx + 1.8.dp.toPx()
                    drawRoundRect(
                        color = effectiveTint.copy(alpha = 0.28f),
                        topLeft = Offset(innerInset, innerInset),
                        size = Size(side - innerInset * 2f, side - innerInset * 2f),
                        cornerRadius = CornerRadius((cornerPx * 0.6f).coerceAtLeast(1f), (cornerPx * 0.6f).coerceAtLeast(1f)),
                        style = Stroke(width = 0.65.dp.toPx()),
                    )
                }
            }
        }

        Text(
            text = glyph,
            style = TextStyle(
                fontFamily = NotoSansJpFontFamily,
                fontWeight = FontWeight.Bold,
                fontSize = fontSizeSp,
                lineHeight = fontSizeSp,
                textAlign = TextAlign.Center,
                platformStyle = PlatformTextStyle(includeFontPadding = false),
            ),
            color = glyphColor,
            maxLines = 1,
            softWrap = false,
        )
    }
}
