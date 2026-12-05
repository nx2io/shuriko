package dev.shuriko.vpn.feature.home.ui

import android.animation.ValueAnimator
import android.provider.Settings
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.withInfiniteAnimationFrameMillis
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.Dp
import dev.shuriko.vpn.core.tunnel.ConnectionPhase
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import kotlinx.coroutines.isActive

internal const val DIAL_STATE_TRANSITION_MS = 350
private const val CONNECT_CYCLE_MS = 900
private const val INDETERMINATE_SWEEP_MS = 2600
private const val DISCONNECTED_SYMBOL_ALPHA = 0.50f

internal data class ConnectDialMotionState(
    val logoState: VpnLogoAnimationState,
    val removeAnimations: Boolean,
    val arcProgress: Float,
    val shurikenRotationDeg: Float,
    val indeterminateMode: Boolean,
    val slowSweepAngle: Float,
    val ringStrokeWidth: Dp,
    val connectedGlowAlpha: Float,
    val disconnectedRingAlpha: Float,
    val discTopColor: Color,
    val discBottomColor: Color,
    val symbolAlpha: Float,
)

@Composable
internal fun rememberConnectDialMotion(phase: ConnectionPhase): ConnectDialMotionState {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val context = LocalContext.current

    val removeAnimations = remember(context) {
        val scale = runCatching {
            Settings.Global.getFloat(
                context.contentResolver,
                Settings.Global.ANIMATOR_DURATION_SCALE,
                1f,
            )
        }.getOrDefault(1f)
        scale == 0f || !ValueAnimator.areAnimatorsEnabled()
    }

    var logoState by remember { mutableStateOf(initialLogoAnimationState(phase)) }
    var lastObservedPhase by remember { mutableStateOf(phase) }
    if (phase != lastObservedPhase) {
        lastObservedPhase = phase
        logoState = nextLogoAnimationState(logoState, phase)
    }

    val active = logoState == VpnLogoAnimationState.CONNECTED
    val isConnecting = logoState == VpnLogoAnimationState.CONNECTING
    val isLogoActive = logoState != VpnLogoAnimationState.DISCONNECTED

    val arcProgress = remember { Animatable(if (active) 1f else 0f) }
    var shurikenRotationDeg by remember { mutableFloatStateOf(0f) }
    var currentSpeedDegPerSec by remember {
        mutableFloatStateOf(
            when (logoState) {
                VpnLogoAnimationState.CONNECTING -> LOGO_FAST_DEG_PER_SEC
                VpnLogoAnimationState.CONNECTED -> LOGO_SLOW_DEG_PER_SEC
                VpnLogoAnimationState.DISCONNECTED,
                VpnLogoAnimationState.DISCONNECTING,
                -> 0f
            },
        )
    }
    var indeterminateMode by remember { mutableStateOf(false) }

    // Arc progress choreography driven by the 4-state machine
    LaunchedEffect(logoState, removeAnimations) {
        when (logoState) {
            VpnLogoAnimationState.CONNECTING -> {
                if (removeAnimations) {
                    indeterminateMode = false
                    arcProgress.snapTo(1f)
                } else {
                    indeterminateMode = false
                    if (arcProgress.value >= 0.99f) {
                        arcProgress.snapTo(0f)
                    }
                    arcProgress.animateTo(
                        targetValue = 1f,
                        animationSpec = tween(
                            durationMillis = CONNECT_CYCLE_MS,
                            easing = FastOutSlowInEasing,
                        ),
                    )
                    indeterminateMode = true
                }
            }

            VpnLogoAnimationState.CONNECTED -> {
                indeterminateMode = false
                if (removeAnimations) {
                    arcProgress.snapTo(1f)
                } else {
                    val remainingMs = ((1f - arcProgress.value).coerceIn(0f, 1f) * DIAL_STATE_TRANSITION_MS)
                        .toInt()
                        .coerceAtLeast(120)
                    arcProgress.animateTo(
                        targetValue = 1f,
                        animationSpec = tween(
                            durationMillis = remainingMs,
                            easing = FastOutSlowInEasing,
                        ),
                    )
                }
            }

            VpnLogoAnimationState.DISCONNECTING -> {
                indeterminateMode = false
                if (removeAnimations) {
                    arcProgress.snapTo(0f)
                } else {
                    arcProgress.animateTo(
                        targetValue = 0f,
                        animationSpec = tween(
                            durationMillis = DISCONNECT_SPIN_MS,
                            easing = FastOutSlowInEasing,
                        ),
                    )
                }
            }

            VpnLogoAnimationState.DISCONNECTED -> {
                indeterminateMode = false
                arcProgress.snapTo(0f)
            }
        }
    }

    // Single exclusive rotation coroutine keyed on logoState.
    LaunchedEffect(logoState, removeAnimations) {
        if (removeAnimations) {
            shurikenRotationDeg = 0f
            currentSpeedDegPerSec = 0f
            if (logoState == VpnLogoAnimationState.DISCONNECTING) {
                logoState = VpnLogoAnimationState.DISCONNECTED
            }
            return@LaunchedEffect
        }

        when (logoState) {
            VpnLogoAnimationState.DISCONNECTED -> {
                shurikenRotationDeg = 0f
                currentSpeedDegPerSec = 0f
            }

            VpnLogoAnimationState.CONNECTING -> {
                currentSpeedDegPerSec = LOGO_FAST_DEG_PER_SEC
                var lastFrameMs = -1L
                while (isActive) {
                    withInfiniteAnimationFrameMillis { frameMs ->
                        if (lastFrameMs >= 0L) {
                            val dtSec = ((frameMs - lastFrameMs).coerceIn(0L, 64L)) / 1000f
                            currentSpeedDegPerSec = LOGO_FAST_DEG_PER_SEC
                            shurikenRotationDeg = normalizeAngleDeg(
                                shurikenRotationDeg + LOGO_FAST_DEG_PER_SEC * dtSec,
                            )
                        }
                        lastFrameMs = frameMs
                    }
                }
            }

            VpnLogoAnimationState.CONNECTED -> {
                val startSpeed = if (currentSpeedDegPerSec > LOGO_SLOW_DEG_PER_SEC) {
                    currentSpeedDegPerSec
                } else {
                    LOGO_SLOW_DEG_PER_SEC
                }
                var elapsedMs = 0L
                var lastFrameMs = -1L
                while (isActive) {
                    withInfiniteAnimationFrameMillis { frameMs ->
                        if (lastFrameMs >= 0L) {
                            val deltaMs = (frameMs - lastFrameMs).coerceIn(0L, 64L)
                            val dtSec = deltaMs / 1000f
                            elapsedMs = (elapsedMs + deltaMs).coerceAtMost(LOGO_SPEED_TRANSITION_MS.toLong())
                            currentSpeedDegPerSec = interpolateConnectedSpeedDegPerSec(
                                startSpeedDegPerSec = startSpeed,
                                elapsedMs = elapsedMs,
                                transitionDurationMs = LOGO_SPEED_TRANSITION_MS,
                            )
                            shurikenRotationDeg = normalizeAngleDeg(
                                shurikenRotationDeg + currentSpeedDegPerSec * dtSec,
                            )
                        }
                        lastFrameMs = frameMs
                    }
                }
            }

            VpnLogoAnimationState.DISCONNECTING -> {
                currentSpeedDegPerSec = 0f
                val startAngle = normalizeAngleDeg(shurikenRotationDeg)
                val ccwSweepDeg = computeDisconnectCounterClockwiseSweepDeg(startAngle)
                val targetAngle = startAngle - ccwSweepDeg
                val reverseAnim = Animatable(startAngle)
                reverseAnim.animateTo(
                    targetValue = targetAngle,
                    animationSpec = tween(
                        durationMillis = DISCONNECT_SPIN_MS,
                        easing = FastOutSlowInEasing,
                    ),
                ) {
                    shurikenRotationDeg = normalizeAngleDeg(value)
                }
                shurikenRotationDeg = 0f
                logoState = VpnLogoAnimationState.DISCONNECTED
            }
        }
    }

    val infiniteTransition = rememberInfiniteTransition(label = "enso-indeterminate")
    val slowSweepAngle by infiniteTransition.animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = INDETERMINATE_SWEEP_MS, easing = LinearEasing),
        ),
        label = "indeterminate-sweep-angle",
    )

    val ringStrokeWidth by animateDpAsState(
        targetValue = when (logoState) {
            VpnLogoAnimationState.CONNECTED -> dimens.dialConnectedStroke
            VpnLogoAnimationState.CONNECTING,
            VpnLogoAnimationState.DISCONNECTING,
            -> dimens.dialConnectingStroke
            VpnLogoAnimationState.DISCONNECTED -> dimens.dialDisconnectedStroke
        },
        animationSpec = tween(durationMillis = DIAL_STATE_TRANSITION_MS, easing = FastOutSlowInEasing),
        label = "enso-ring-stroke",
    )

    val connectedGlowAlpha by animateFloatAsState(
        targetValue = if (active) 1f else if (isConnecting) 0.45f else 0f,
        animationSpec = tween(durationMillis = DIAL_STATE_TRANSITION_MS, easing = FastOutSlowInEasing),
        label = "enso-connected-glow",
    )

    val disconnectedRingAlpha by animateFloatAsState(
        targetValue = if (!isLogoActive) 1f else 0.18f,
        animationSpec = tween(durationMillis = DIAL_STATE_TRANSITION_MS, easing = FastOutSlowInEasing),
        label = "enso-disconnected-ring-alpha",
    )

    val discTopColor by animateColorAsState(
        targetValue = if (colors.isDark) colors.dialCoreTop else colors.surface,
        animationSpec = tween(durationMillis = DIAL_STATE_TRANSITION_MS),
        label = "enso-disc-top",
    )
    val discBottomColor by animateColorAsState(
        targetValue = colors.dialCoreBottom,
        animationSpec = tween(durationMillis = DIAL_STATE_TRANSITION_MS),
        label = "enso-disc-bottom",
    )

    val symbolAlpha by animateFloatAsState(
        targetValue = if (isLogoActive) 1f else DISCONNECTED_SYMBOL_ALPHA,
        animationSpec = tween(durationMillis = DIAL_STATE_TRANSITION_MS, easing = FastOutSlowInEasing),
        label = "symbol-alpha",
    )

    return ConnectDialMotionState(
        logoState = logoState,
        removeAnimations = removeAnimations,
        arcProgress = arcProgress.value,
        shurikenRotationDeg = shurikenRotationDeg,
        indeterminateMode = indeterminateMode,
        slowSweepAngle = slowSweepAngle,
        ringStrokeWidth = ringStrokeWidth,
        connectedGlowAlpha = connectedGlowAlpha,
        disconnectedRingAlpha = disconnectedRingAlpha,
        discTopColor = discTopColor,
        discBottomColor = discBottomColor,
        symbolAlpha = symbolAlpha,
    )
}
