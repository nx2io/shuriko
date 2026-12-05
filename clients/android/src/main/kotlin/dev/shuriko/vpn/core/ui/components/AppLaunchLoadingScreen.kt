package dev.shuriko.vpn.core.ui.components

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme

/**
 * Branded cold-start loading screen shown when opening Shuriko VPN after it was closed,
 * while MapLibre, the offline world GeoJSON cache, and the initial server catalog warm up.
 */
@Composable
fun AppLaunchLoadingScreen(
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens

    val transition = rememberInfiniteTransition(label = "shuriko-launch-loader")
    val rotation by transition.animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 1250, easing = LinearEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "enso-ring-rotation",
    )
    val sealAlpha by transition.animateFloat(
        initialValue = 0.62f,
        targetValue = 1.0f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 900),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "enso-seal-alpha",
    )

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(colors.canvas)
            .wagaraBackground(
                pattern = WagaraPattern.ASANOHA,
                strokeColor = colors.wagaraStroke,
                mask = WagaraMask.RADIAL_CENTER,
                maxAlpha = if (colors.isDark) 0.055f else 0.065f,
                tileSize = 42.dp,
            )
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = {},
            )
            .windowInsetsPadding(WindowInsets.safeDrawing)
            .padding(horizontal = dimens.screenHorizontal)
            .testTag("app_launch_loading_screen"),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            Box(
                modifier = Modifier.size(84.dp),
                contentAlignment = Alignment.Center,
            ) {
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val strokePx = 4.dp.toPx()
                    val inset = strokePx / 2f + 2.dp.toPx()
                    val arcSize = Size(size.width - inset * 2f, size.height - inset * 2f)
                    val topLeft = Offset(inset, inset)

                    drawArc(
                        color = colors.borderSubtle.copy(alpha = 0.7f),
                        startAngle = 0f,
                        sweepAngle = 360f,
                        useCenter = false,
                        topLeft = topLeft,
                        size = arcSize,
                        style = Stroke(width = strokePx, cap = StrokeCap.Round),
                    )

                    rotate(degrees = rotation) {
                        drawArc(
                            brush = Brush.sweepGradient(
                                0.0f to colors.crimson.copy(alpha = 0.05f),
                                0.45f to colors.crimson.copy(alpha = 0.55f),
                                0.85f to colors.crimsonBright,
                                1.0f to colors.crimsonBright,
                            ),
                            startAngle = -90f,
                            sweepAngle = 250f,
                            useCenter = false,
                            topLeft = topLeft,
                            size = arcSize,
                            style = Stroke(width = strokePx, cap = StrokeCap.Round),
                        )
                    }
                }

                Box(
                    modifier = Modifier
                        .size(34.dp)
                        .clip(MaterialTheme.shapes.small)
                        .background(colors.crimsonContainer)
                        .border(
                            width = dimens.hairlineBorder,
                            color = colors.crimsonBright.copy(alpha = 0.45f * sealAlpha),
                            shape = MaterialTheme.shapes.small,
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = "護",
                        style = MaterialTheme.typography.titleMedium,
                        color = colors.crimsonBright.copy(alpha = sealAlpha),
                        maxLines = 1,
                        softWrap = false,
                    )
                }
            }

            Spacer(Modifier.height(26.dp))

            ShurikoWordmark(large = true)

            Spacer(Modifier.height(10.dp))

            Text(
                text = stringResource(R.string.launch_loading_caption),
                style = MaterialTheme.typography.bodySmall,
                color = colors.textMuted,
                textAlign = TextAlign.Center,
                modifier = Modifier.testTag("app_launch_loading_caption"),
            )
        }
    }
}
