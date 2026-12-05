package dev.shuriko.vpn.feature.onboarding.ui

import android.animation.ValueAnimator
import android.provider.Settings
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.core.ui.components.HankoSealBadge
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme

private const val HERO_ENTRY_DURATION_MS = 360
private const val HERO_GLOW_PULSE_HALF_CYCLE_MS = 4200
private const val HERO_RING_RADIUS_FRACTION = 0.405f
private const val HERO_BASE_SIZE_FRACTION = 0.47f
private const val HERO_SEAL_SIZE_FRACTION = 0.245f

/**
 * Sealed protective hero emblem for Onboarding Step 1.
 *
 * Composes a fully closed uniform-stroke brand-red ring with a subtle breathing outer glow
 * around the dark circular base and the 護 Hanko seal. Uses transparent gradients so the
 * surrounding Asanoha wagara background texture remains visible, and respects Android's
 * system reduce-motion setting.
 */
@Composable
internal fun OnboardingHeroEmblem(
    size: Dp,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val context = LocalContext.current

    val reduceMotion = remember(context) {
        val scale = runCatching {
            Settings.Global.getFloat(
                context.contentResolver,
                Settings.Global.ANIMATOR_DURATION_SCALE,
                1f,
            )
        }.getOrDefault(1f)
        scale == 0f || !ValueAnimator.areAnimatorsEnabled()
    }

    val entryProgress = remember(reduceMotion) {
        Animatable(if (reduceMotion) 1f else 0f)
    }
    LaunchedEffect(reduceMotion) {
        if (reduceMotion) {
            entryProgress.snapTo(1f)
        } else {
            entryProgress.animateTo(
                targetValue = 1f,
                animationSpec = tween(
                    durationMillis = HERO_ENTRY_DURATION_MS,
                    easing = FastOutSlowInEasing,
                ),
            )
        }
    }

    val glowPulse = if (reduceMotion) {
        0.5f
    } else {
        val transition = rememberInfiniteTransition(label = "onboarding-hero-glow")
        val animatedPulse by transition.animateFloat(
            initialValue = 0f,
            targetValue = 1f,
            animationSpec = infiniteRepeatable(
                animation = tween(
                    durationMillis = HERO_GLOW_PULSE_HALF_CYCLE_MS,
                    easing = FastOutSlowInEasing,
                ),
                repeatMode = RepeatMode.Reverse,
            ),
            label = "onboarding-hero-glow-pulse",
        )
        animatedPulse
    }

    val entryAlpha = entryProgress.value
    val entryScale = 0.90f + 0.10f * entryProgress.value
    val baseSize = size * HERO_BASE_SIZE_FRACTION
    val sealSize = size * HERO_SEAL_SIZE_FRACTION

    Box(
        modifier = modifier
            .size(size)
            .graphicsLayer {
                alpha = entryAlpha
                scaleX = entryScale
                scaleY = entryScale
            }
            .testTag("onboarding_hero_emblem"),
        contentAlignment = Alignment.Center,
    ) {
        Canvas(Modifier.fillMaxSize()) {
            val center = Offset(this.size.width / 2f, this.size.height / 2f)
            val maxRadius = this.size.minDimension * 0.5f
            val ringRadius = this.size.minDimension * HERO_RING_RADIUS_FRACTION
            val strokeWidthPx = (this.size.minDimension * 0.0275f)
                .coerceIn(3.8.dp.toPx(), 5.2.dp.toPx())

            // Subtle outer red glow that fades cleanly to transparent so the background texture stays visible.
            val glowOuterRadius = maxRadius * (0.94f + 0.06f * glowPulse)
            val ringStop = (ringRadius / glowOuterRadius).coerceIn(0.68f, 0.86f)
            val innerFadeStop = (ringStop - 0.14f).coerceAtLeast(0.46f)
            val outerMidStop = (ringStop + (1f - ringStop) * 0.45f).coerceAtMost(0.96f)
            val glowPeakAlpha = if (colors.isDark) {
                0.15f + 0.11f * glowPulse
            } else {
                0.09f + 0.08f * glowPulse
            }

            drawCircle(
                brush = Brush.radialGradient(
                    colorStops = arrayOf(
                        0.0f to Color.Transparent,
                        innerFadeStop to Color.Transparent,
                        ringStop to colors.crimsonBright.copy(alpha = glowPeakAlpha),
                        outerMidStop to colors.crimson.copy(alpha = glowPeakAlpha * 0.42f),
                        1.0f to Color.Transparent,
                    ),
                    center = center,
                    radius = glowOuterRadius,
                ),
                radius = glowOuterRadius,
                center = center,
            )

            // Fully closed 360-degree uniform-stroke protective ring in brand red.
            val ringBrush = Brush.linearGradient(
                colors = listOf(
                    colors.crimsonBright.copy(alpha = 0.96f),
                    colors.crimson.copy(alpha = 0.98f),
                    colors.crimson.copy(alpha = 0.94f),
                ),
                start = Offset(center.x, center.y - ringRadius),
                end = Offset(center.x, center.y + ringRadius),
            )
            drawCircle(
                brush = ringBrush,
                radius = ringRadius,
                center = center,
                style = Stroke(width = strokeWidthPx),
            )
        }

        Box(
            modifier = Modifier
                .size(baseSize)
                .clip(CircleShape)
                .background(
                    Brush.verticalGradient(
                        listOf(colors.dialCoreTop, colors.dialCoreBottom),
                    ),
                )
                .border(
                    width = dimens.hairlineBorder,
                    color = colors.cardHighlight,
                    shape = CircleShape,
                ),
            contentAlignment = Alignment.Center,
        ) {
            HankoSealBadge(
                glyph = "護",
                tint = colors.crimson,
                containerColor = colors.crimsonContainer,
                size = sealSize,
                filled = true,
            )
        }
    }
}
