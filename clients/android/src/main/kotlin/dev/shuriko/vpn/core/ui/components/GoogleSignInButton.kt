package dev.shuriko.vpn.core.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme

/**
 * High-contrast, Shuriko-themed "Continue with Google" button featuring a crisp
 * four-color Google emblem drawn via Canvas so it remains sharp at every display density.
 */
@Composable
fun GoogleSignInButton(
    text: String,
    loadingText: String,
    loading: Boolean,
    enabled: Boolean,
    onClick: () -> Unit,
    testTag: String,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val containerColor = if (colors.isDark) colors.surfaceHigh else Color.White
    val borderColor = if (colors.isDark) colors.cardHighlight else colors.borderSubtle

    OutlinedButton(
        onClick = onClick,
        enabled = enabled && !loading,
        shape = MaterialTheme.shapes.medium,
        contentPadding = PaddingValues(
            horizontal = dimens.compactPrimaryButtonHorizontalPadding,
            vertical = dimens.compactPrimaryButtonVerticalPadding,
        ),
        border = BorderStroke(dimens.hairlineBorder, borderColor),
        colors = ButtonDefaults.outlinedButtonColors(
            containerColor = containerColor,
            contentColor = colors.textPrimary,
            disabledContainerColor = containerColor.copy(alpha = 0.6f),
            disabledContentColor = colors.textMuted,
        ),
        modifier = modifier
            .fillMaxWidth()
            .defaultMinSize(minWidth = 1.dp, minHeight = dimens.compactPrimaryButtonHeight)
            .height(dimens.compactPrimaryButtonHeight)
            .testTag(testTag),
    ) {
        if (loading) {
            CircularProgressIndicator(
                color = colors.crimson,
                strokeWidth = dimens.activeBorder,
                modifier = Modifier.size(dimens.inlineIconSmall),
            )
            Spacer(Modifier.width(dimens.sm))
            Text(
                text = loadingText,
                style = MaterialTheme.typography.titleSmall,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        } else {
            GoogleEmblemIcon(modifier = Modifier.size(dimens.inlineIconLarge))
            Spacer(Modifier.width(dimens.sm))
            Text(
                text = text,
                style = MaterialTheme.typography.titleSmall,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun GoogleEmblemIcon(modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val strokeWidth = size.minDimension * 0.21f
        val inset = strokeWidth / 2f
        val arcSize = Size(size.width - strokeWidth, size.height - strokeWidth)
        val topLeft = Offset(inset, inset)
        val stroke = Stroke(width = strokeWidth, cap = StrokeCap.Butt)

        // Official four-color Google "G" brand arcs
        val blue = Color(0xFF4285F4)
        val red = Color(0xFFEA4335)
        val yellow = Color(0xFFFBBC05)
        val green = Color(0xFF34A853)

        drawArc(
            color = red,
            startAngle = -150f,
            sweepAngle = 105f,
            useCenter = false,
            topLeft = topLeft,
            size = arcSize,
            style = stroke,
        )
        drawArc(
            color = yellow,
            startAngle = 150f,
            sweepAngle = 60f,
            useCenter = false,
            topLeft = topLeft,
            size = arcSize,
            style = stroke,
        )
        drawArc(
            color = green,
            startAngle = 45f,
            sweepAngle = 105f,
            useCenter = false,
            topLeft = topLeft,
            size = arcSize,
            style = stroke,
        )
        drawArc(
            color = blue,
            startAngle = -8f,
            sweepAngle = 56f,
            useCenter = false,
            topLeft = topLeft,
            size = arcSize,
            style = stroke,
        )
        // Horizontal crossbar of the "G"
        drawLine(
            color = blue,
            start = Offset(size.width * 0.50f, size.height * 0.50f),
            end = Offset(size.width * 0.96f, size.height * 0.50f),
            strokeWidth = strokeWidth,
            cap = StrokeCap.Butt,
        )
    }
}
