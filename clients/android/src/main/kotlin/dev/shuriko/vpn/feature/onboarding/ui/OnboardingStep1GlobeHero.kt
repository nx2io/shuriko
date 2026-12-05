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
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

private const val GLOBE_CAP_ENTRY_DURATION_MS = 420
private const val GLOBE_CAP_PULSE_HALF_CYCLE_MS = 4800

// Matches the pre-rendered arched globe-cap projection in res/drawable/ic_onboarding_globe_dotted.xml
// (viewport 760x400, sphere radius 468 centered at (380, 490), centered at 15°W / 2°S, lon scale 0.80).
private const val GLOBE_CAP_VIEWPORT_W = 760f
private const val GLOBE_CAP_VIEWPORT_H = 400f
private const val GLOBE_CAP_ASPECT_RATIO = GLOBE_CAP_VIEWPORT_W / GLOBE_CAP_VIEWPORT_H
private const val GLOBE_CAP_CX = 380.0
private const val GLOBE_CAP_CY = 490.0
private const val GLOBE_CAP_RADIUS = 468.0
private const val GLOBE_CAP_LON0_DEG = -15.0
private const val GLOBE_CAP_LAT0_DEG = -2.0
private const val GLOBE_CAP_LON_SCALE = 0.80
private const val GLOBE_CAP_BLEED_FACTOR = 1.22f

private data class GlobeCapNode(
    val latDeg: Double,
    val lonDeg: Double,
    val phaseOffset: Float,
)

private data class ProjectedCapNode(
    val u: Float, // normalized horizontal coordinate [0..1] in viewport 760x400
    val v: Float, // normalized vertical coordinate [0..1] in viewport 760x400
    val phaseOffset: Float,
)

// Five real Shuriko server regions spanning North America, Europe, Africa, and the Middle East.
private val GLOBE_CAP_NODES = listOf(
    GlobeCapNode(latDeg = 40.7128, lonDeg = -74.0060, phaseOffset = 0.00f), // New York
    GlobeCapNode(latDeg = 51.5072, lonDeg = -0.1276, phaseOffset = 0.21f),  // London
    GlobeCapNode(latDeg = 41.0082, lonDeg = 28.9784, phaseOffset = 0.43f),  // Istanbul
    GlobeCapNode(latDeg = 33.5731, lonDeg = -7.5898, phaseOffset = 0.65f),  // Casablanca
    GlobeCapNode(latDeg = 30.0444, lonDeg = 31.2357, phaseOffset = 0.84f),  // Cairo
)

private fun projectGlobeCapNode(node: GlobeCapNode): ProjectedCapNode {
    val rawDLon = ((node.lonDeg - GLOBE_CAP_LON0_DEG + 180.0) % 360.0) - 180.0
    val dLon = Math.toRadians(rawDLon * GLOBE_CAP_LON_SCALE)
    val lat = Math.toRadians(node.latDeg)
    val lat0 = Math.toRadians(GLOBE_CAP_LAT0_DEG)

    val x = cos(lat) * sin(dLon)
    val y = cos(lat0) * sin(lat) - sin(lat0) * cos(lat) * cos(dLon)
    val px = GLOBE_CAP_CX + x * GLOBE_CAP_RADIUS
    val py = GLOBE_CAP_CY - y * GLOBE_CAP_RADIUS

    return ProjectedCapNode(
        u = (px / GLOBE_CAP_VIEWPORT_W).toFloat(),
        v = (py / GLOBE_CAP_VIEWPORT_H).toFloat(),
        phaseOffset = node.phaseOffset,
    )
}

/**
 * Full-bleed decorative arched dot-matrix Earth "globe cap" hero for Onboarding Step 1.
 *
 * - Renders a single pre-generated public-domain Natural Earth VectorDrawable (< 100 KB)
 *   at ~122% horizontal bleed with strict 1:1 isotropic scaling so dots stay circular on
 *   compact phones, tall phones, and tablets alike.
 * - Dissolves the bottom ~48% and far left/right edges via an offscreen [BlendMode.DstIn]
 *   alpha mask so the dots blend invisibly into the canvas while keeping the underlying
 *   Asanoha wagara background texture visible.
 * - Overlays 5 subtle, slowly pulsing crimson server-node dots with no connecting lines,
 *   honoring Android's system reduce-motion setting and marked purely decorative for TalkBack.
 */
@Composable
internal fun OnboardingStep1GlobeHero(
    height: Dp,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoTheme.colors
    val reduceMotion = rememberOnboardingReduceMotion()
    val projectedNodes = remember { GLOBE_CAP_NODES.map(::projectGlobeCapNode) }

    val entryAlpha = remember(reduceMotion) {
        Animatable(if (reduceMotion) 1f else 0f)
    }
    LaunchedEffect(reduceMotion) {
        if (reduceMotion) {
            entryAlpha.snapTo(1f)
        } else {
            entryAlpha.animateTo(
                targetValue = 1f,
                animationSpec = tween(
                    durationMillis = GLOBE_CAP_ENTRY_DURATION_MS,
                    easing = FastOutSlowInEasing,
                ),
            )
        }
    }

    val pulsePhase = if (reduceMotion) {
        0.5f
    } else {
        val infinite = rememberInfiniteTransition(label = "onboarding-step1-globe-cap")
        val animated by infinite.animateFloat(
            initialValue = 0f,
            targetValue = 1f,
            animationSpec = infiniteRepeatable(
                animation = tween(
                    durationMillis = GLOBE_CAP_PULSE_HALF_CYCLE_MS,
                    easing = FastOutSlowInEasing,
                ),
                repeatMode = RepeatMode.Reverse,
            ),
            label = "onboarding-step1-globe-cap-pulse",
        )
        animated
    }

    BoxWithConstraints(
        modifier = modifier
            .fillMaxWidth()
            .height(height)
            .clipToBounds()
            .testTag("onboarding_step1_globe_hero")
            .clearAndSetSemantics { },
        contentAlignment = Alignment.TopCenter,
    ) {
        // Keep exact 1.90:1 aspect ratio at >= 122% screen width so dots never stretch into ovals.
        val drawWidth = maxOf(
            maxWidth * GLOBE_CAP_BLEED_FACTOR,
            maxHeight * GLOBE_CAP_ASPECT_RATIO,
        )
        val drawHeight = drawWidth / GLOBE_CAP_ASPECT_RATIO

        Box(
            modifier = Modifier
                .fillMaxSize()
                .graphicsLayer {
                    alpha = entryAlpha.value
                    compositingStrategy = CompositingStrategy.Offscreen
                }
                .drawWithContent {
                    drawContent()

                    // Smooth alpha dissolve over bottom ~48% so dots vanish without hiding Asanoha.
                    drawRect(
                        brush = Brush.verticalGradient(
                            colorStops = arrayOf(
                                0.00f to Color.Black,
                                0.52f to Color.Black,
                                0.74f to Color.Black.copy(alpha = 0.44f),
                                0.90f to Color.Black.copy(alpha = 0.10f),
                                1.00f to Color.Transparent,
                            ),
                        ),
                        blendMode = BlendMode.DstIn,
                    )

                    // Soft horizontal edge fade at the far left and right screen boundaries.
                    drawRect(
                        brush = Brush.horizontalGradient(
                            colorStops = arrayOf(
                                0.00f to Color.Transparent,
                                0.05f to Color.Black.copy(alpha = 0.35f),
                                0.14f to Color.Black,
                                0.86f to Color.Black,
                                0.95f to Color.Black.copy(alpha = 0.35f),
                                1.00f to Color.Transparent,
                            ),
                        ),
                        blendMode = BlendMode.DstIn,
                    )
                },
            contentAlignment = Alignment.TopCenter,
        ) {
            Box(
                modifier = Modifier.requiredSize(width = drawWidth, height = drawHeight),
                contentAlignment = Alignment.Center,
            ) {
                // Single static pre-rendered dot-matrix arched globe cap tinted by theme token.
                Image(
                    painter = painterResource(R.drawable.ic_onboarding_globe_dotted),
                    contentDescription = null,
                    contentScale = ContentScale.FillBounds,
                    colorFilter = ColorFilter.tint(colors.textPrimary),
                    modifier = Modifier.fillMaxSize(),
                )

                // 5 subtle crimson glowing server-node dots with slow staggered pulse (no lines).
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val coreRadius = (this.size.width * 0.0046f)
                        .coerceIn(1.9.dp.toPx(), 2.8.dp.toPx())
                    val pinpointRadius = coreRadius * 0.42f
                    val pinpointColor = if (colors.isDark) colors.textPrimary else colors.surface

                    projectedNodes.forEach { node ->
                        val pt = Offset(
                            x = node.u * this.size.width,
                            y = node.v * this.size.height,
                        )
                        val localPulse = if (reduceMotion) {
                            0.5f
                        } else {
                            0.5f + 0.5f * sin(((pulsePhase + node.phaseOffset) * 2.0 * PI)).toFloat()
                        }
                        val haloRadius = coreRadius * (2.6f + 1.15f * localPulse)
                        val haloAlpha = if (colors.isDark) {
                            0.24f + 0.16f * localPulse
                        } else {
                            0.18f + 0.12f * localPulse
                        }

                        drawCircle(
                            brush = Brush.radialGradient(
                                colorStops = arrayOf(
                                    0.0f to colors.crimsonBright.copy(alpha = haloAlpha),
                                    0.55f to colors.crimson.copy(alpha = haloAlpha * 0.42f),
                                    1.0f to Color.Transparent,
                                ),
                                center = pt,
                                radius = haloRadius,
                            ),
                            radius = haloRadius,
                            center = pt,
                        )
                        drawCircle(
                            color = colors.crimsonBright,
                            radius = coreRadius,
                            center = pt,
                        )
                        drawCircle(
                            color = pinpointColor,
                            radius = pinpointRadius,
                            center = pt,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun rememberOnboardingReduceMotion(): Boolean {
    val context = LocalContext.current
    return remember(context) {
        val scale = runCatching {
            Settings.Global.getFloat(
                context.contentResolver,
                Settings.Global.ANIMATOR_DURATION_SCALE,
                1f,
            )
        }.getOrDefault(1f)
        scale == 0f || !ValueAnimator.areAnimatorsEnabled()
    }
}
