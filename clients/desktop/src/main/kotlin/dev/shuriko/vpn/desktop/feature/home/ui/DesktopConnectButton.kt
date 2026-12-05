package dev.shuriko.vpn.desktop.feature.home.ui

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.withInfiniteAnimationFrameMillis
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.desktop.app.model.DesktopConnectionPhase
import dev.shuriko.vpn.desktop.app.model.DesktopFailureReason
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopShurikoLogo
import dev.shuriko.vpn.desktop.core.ui.craft.drawBrushedEnsoRing
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens
import kotlinx.coroutines.isActive

private const val LOGO_FAST_DEG_PER_SEC = 360f
private const val LOGO_SLOW_DEG_PER_SEC = 30f
private const val LOGO_SPEED_TRANSITION_MS = 750
private const val DISCONNECT_SPIN_MS = 750
private const val LOGO_MIN_DISCONNECT_CCW_DEG = 260f

private enum class DesktopDialLogoState {
    DISCONNECTED,
    CONNECTING,
    CONNECTED,
    DISCONNECTING,
}

private fun initialDesktopDialLogoState(phase: DesktopConnectionPhase): DesktopDialLogoState = when (phase) {
    DesktopConnectionPhase.ACTIVE -> DesktopDialLogoState.CONNECTED
    DesktopConnectionPhase.PREPARING,
    DesktopConnectionPhase.STARTING,
    -> DesktopDialLogoState.CONNECTING
    DesktopConnectionPhase.IDLE,
    DesktopConnectionPhase.STOPPING,
    DesktopConnectionPhase.ERROR,
    -> DesktopDialLogoState.DISCONNECTED
}

private fun nextDesktopDialLogoState(
    current: DesktopDialLogoState,
    phase: DesktopConnectionPhase,
): DesktopDialLogoState = when (phase) {
    DesktopConnectionPhase.PREPARING,
    DesktopConnectionPhase.STARTING,
    -> DesktopDialLogoState.CONNECTING
    DesktopConnectionPhase.ACTIVE -> DesktopDialLogoState.CONNECTED
    DesktopConnectionPhase.STOPPING,
    DesktopConnectionPhase.IDLE,
    DesktopConnectionPhase.ERROR,
    -> when (current) {
        DesktopDialLogoState.CONNECTING,
        DesktopDialLogoState.CONNECTED,
        DesktopDialLogoState.DISCONNECTING,
        -> DesktopDialLogoState.DISCONNECTING
        DesktopDialLogoState.DISCONNECTED -> DesktopDialLogoState.DISCONNECTED
    }
}

private fun normalizeAngleDeg(angleDeg: Float): Float {
    val mod = angleDeg % 360f
    return when {
        mod < 0f -> mod + 360f
        mod == 0f -> 0f
        else -> mod
    }
}

private fun computeDisconnectCcwSweepDeg(currentAngleDeg: Float): Float {
    val normalized = normalizeAngleDeg(currentAngleDeg)
    val extraToZero = normalizeAngleDeg(normalized - LOGO_MIN_DISCONNECT_CCW_DEG)
    return LOGO_MIN_DISCONNECT_CCW_DEG + extraToZero
}

/**
 * Hero Ensō Calligraphy Connect Dial for Simple Mode featuring the 4-state spinning
 * Shuriko shuriken emblem matching Android's ConnectDialButton choreography.
 */
@Composable
fun DesktopConnectButton(
    phase: DesktopConnectionPhase,
    failureReason: DesktopFailureReason,
    hasActiveTokenWindow: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    size: Dp = ShurikoDesktopThemeTokens.dimens.dialSize,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    val interactionSource = remember { MutableInteractionSource() }
    val isPressed by interactionSource.collectIsPressedAsState()

    var logoState by remember { mutableStateOf(initialDesktopDialLogoState(phase)) }
    var lastObservedPhase by remember { mutableStateOf(phase) }
    if (phase != lastObservedPhase) {
        lastObservedPhase = phase
        logoState = nextDesktopDialLogoState(logoState, phase)
    }

    val isActive = logoState == DesktopDialLogoState.CONNECTED
    val isConnecting = logoState == DesktopDialLogoState.CONNECTING
    val isDisconnecting = logoState == DesktopDialLogoState.DISCONNECTING
    val isBusy = isConnecting || isDisconnecting
    val isLogoActive = logoState != DesktopDialLogoState.DISCONNECTED
    val isFailed = phase == DesktopConnectionPhase.ERROR && !isLogoActive

    var shurikenRotationDeg by remember { mutableFloatStateOf(0f) }
    var currentSpeedDegPerSec by remember {
        mutableFloatStateOf(
            when (logoState) {
                DesktopDialLogoState.CONNECTING -> LOGO_FAST_DEG_PER_SEC
                DesktopDialLogoState.CONNECTED -> LOGO_SLOW_DEG_PER_SEC
                DesktopDialLogoState.DISCONNECTED,
                DesktopDialLogoState.DISCONNECTING,
                -> 0f
            },
        )
    }

    LaunchedEffect(logoState) {
        when (logoState) {
            DesktopDialLogoState.DISCONNECTED -> {
                shurikenRotationDeg = 0f
                currentSpeedDegPerSec = 0f
            }

            DesktopDialLogoState.CONNECTING -> {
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

            DesktopDialLogoState.CONNECTED -> {
                val startSpeed = currentSpeedDegPerSec.coerceAtLeast(LOGO_SLOW_DEG_PER_SEC)
                var elapsedMs = 0L
                var lastFrameMs = -1L
                while (isActive) {
                    withInfiniteAnimationFrameMillis { frameMs ->
                        if (lastFrameMs >= 0L) {
                            val deltaMs = (frameMs - lastFrameMs).coerceIn(0L, 64L)
                            val dtSec = deltaMs / 1000f
                            elapsedMs = (elapsedMs + deltaMs).coerceAtMost(LOGO_SPEED_TRANSITION_MS.toLong())
                            val fraction = (elapsedMs.toFloat() / LOGO_SPEED_TRANSITION_MS.toFloat()).coerceIn(0f, 1f)
                            val eased = FastOutSlowInEasing.transform(fraction)
                            currentSpeedDegPerSec = startSpeed + (LOGO_SLOW_DEG_PER_SEC - startSpeed) * eased
                            shurikenRotationDeg = normalizeAngleDeg(
                                shurikenRotationDeg + currentSpeedDegPerSec * dtSec,
                            )
                        }
                        lastFrameMs = frameMs
                    }
                }
            }

            DesktopDialLogoState.DISCONNECTING -> {
                currentSpeedDegPerSec = 0f
                val startAngle = normalizeAngleDeg(shurikenRotationDeg)
                val ccwSweepDeg = computeDisconnectCcwSweepDeg(startAngle)
                val reverseAnim = Animatable(startAngle)
                reverseAnim.animateTo(
                    targetValue = startAngle - ccwSweepDeg,
                    animationSpec = tween(
                        durationMillis = DISCONNECT_SPIN_MS,
                        easing = FastOutSlowInEasing,
                    ),
                ) {
                    shurikenRotationDeg = normalizeAngleDeg(value)
                }
                shurikenRotationDeg = 0f
                logoState = DesktopDialLogoState.DISCONNECTED
            }
        }
    }

    val pressScale by animateFloatAsState(
        targetValue = if (isPressed) 0.96f else 1f,
        animationSpec = spring(
            dampingRatio = Spring.DampingRatioMediumBouncy,
            stiffness = Spring.StiffnessMedium,
        ),
        label = "dial_press_scale",
    )

    val ringPrimary by animateColorAsState(
        targetValue = when {
            isActive -> colors.emerald
            isConnecting -> colors.amber
            isFailed -> colors.crimsonBright
            else -> colors.crimson
        },
        animationSpec = tween(320),
        label = "dial_ring_primary",
    )
    val ringHighlight by animateColorAsState(
        targetValue = when {
            isActive -> Color(0xFF74F0BD)
            isConnecting -> Color(0xFFFFCF75)
            else -> colors.crimsonBright
        },
        animationSpec = tween(320),
        label = "dial_ring_highlight",
    )
    val symbolColor by animateColorAsState(
        targetValue = when {
            isLogoActive -> colors.crimson
            colors.isDark -> Color(0xFFF4EFE6)
            else -> Color(0xFF1C1917)
        },
        animationSpec = tween(320),
        label = "dial_symbol_color",
    )
    val symbolAlpha by animateFloatAsState(
        targetValue = if (isLogoActive) 1f else 0.50f,
        animationSpec = tween(320, easing = FastOutSlowInEasing),
        label = "dial_symbol_alpha",
    )

    val infiniteTransition = rememberInfiniteTransition(label = "enso_dial")
    val spinAngle by infiniteTransition.animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 1600, easing = LinearEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "enso_spin",
    )
    val breatheScale by infiniteTransition.animateFloat(
        initialValue = 0.98f,
        targetValue = 1.04f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 2200, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "enso_breathe",
    )

    val label = when (logoState) {
        DesktopDialLogoState.CONNECTED -> desktopString("connect_label_stealth_active")
        DesktopDialLogoState.DISCONNECTING -> desktopString("connect_label_disconnecting")
        DesktopDialLogoState.CONNECTING -> desktopString("connect_label_vanishing")
        DesktopDialLogoState.DISCONNECTED -> desktopString("connect_label_tap_to_vanish")
    }

    val hint = when {
        isActive -> desktopString("connect_hint_tap_to_disconnect")
        isConnecting -> desktopString("connect_hint_tap_to_cancel")
        isFailed -> when (failureReason) {
            DesktopFailureReason.QUOTA_EXCEEDED -> desktopString("connect_hint_quota_exceeded")
            DesktopFailureReason.SERVER_UNREACHABLE -> desktopString("connect_hint_server_unreachable")
            DesktopFailureReason.CONTROL_UNREACHABLE -> desktopString("connect_hint_network_firewall")
            DesktopFailureReason.TOKEN_EXPIRED -> desktopString("connect_hint_token_expired")
            DesktopFailureReason.TUNNEL_START_FAILED,
            DesktopFailureReason.WIREGUARD_MISSING,
            -> desktopString("connect_hint_tunnel_failed")
            else -> desktopString("connect_hint_failed_retry")
        }
        hasActiveTokenWindow -> desktopString("connect_reconnect_remaining_hint")
        else -> desktopString("connect_watch_reward_ad_hint")
    }

    val cdAction = when {
        isActive -> desktopString("cd_connect_action_connected")
        isDisconnecting -> desktopString("cd_connect_action_disconnecting")
        isConnecting -> desktopString("cd_connect_action_connecting")
        isFailed -> desktopString("cd_connect_action_failed")
        else -> desktopString("cd_connect_action_disconnected")
    }

    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = modifier,
    ) {
        Box(
            modifier = Modifier
                .size(size)
                .scale(pressScale)
                .clip(CircleShape)
                .semantics { contentDescription = cdAction }
                .clickable(
                    enabled = !isDisconnecting && phase != DesktopConnectionPhase.STOPPING,
                    interactionSource = interactionSource,
                    indication = null,
                    role = Role.Button,
                    onClick = onClick,
                )
                .testTag("connect_dial_button"),
            contentAlignment = Alignment.Center,
        ) {
            Canvas(modifier = Modifier.matchParentSize()) {
                val c = Offset(this.size.width * 0.5f, this.size.height * 0.5f)
                val outerR = this.size.minDimension * 0.46f

                val glowAlpha = when {
                    isActive -> 0.22f
                    isBusy -> 0.18f
                    else -> 0.10f
                }
                drawCircle(
                    brush = Brush.radialGradient(
                        colors = listOf(ringPrimary.copy(alpha = glowAlpha), Color.Transparent),
                        center = c,
                        radius = outerR * (if (isActive) breatheScale else 1.0f) * 1.15f,
                    ),
                    radius = outerR * 1.12f,
                    center = c,
                )

                drawCircle(
                    color = colors.dialRingOuter,
                    radius = outerR,
                    center = c,
                )

                val startDeg = if (isConnecting) spinAngle - 90f else -128f
                val sweepDeg = when {
                    isActive -> 360f
                    isConnecting -> 225f
                    else -> 312f
                }
                drawBrushedEnsoRing(
                    center = c,
                    radius = outerR * 0.89f,
                    startAngleDeg = startDeg,
                    sweepAngleDeg = sweepDeg,
                    baseStrokePx = 8.5.dp.toPx(),
                    primaryColor = ringPrimary,
                    highlightColor = ringHighlight,
                    closedSeal = isActive,
                    alpha = 0.96f,
                )

                val coreR = outerR * 0.77f
                drawCircle(
                    brush = Brush.verticalGradient(
                        colors = listOf(colors.dialCoreTop, colors.dialCoreBottom),
                        startY = c.y - coreR,
                        endY = c.y + coreR,
                    ),
                    radius = coreR,
                    center = c,
                )
            }

            DesktopShurikoLogo(
                tint = symbolColor,
                size = size * 0.42f,
                alpha = symbolAlpha,
                modifier = Modifier.graphicsLayer {
                    rotationZ = shurikenRotationDeg
                },
            )
        }

        Spacer(Modifier.height(12.dp))

        Text(
            text = label,
            style = MaterialTheme.typography.labelLarge,
            color = when (logoState) {
                DesktopDialLogoState.CONNECTED -> colors.emerald
                DesktopDialLogoState.CONNECTING,
                DesktopDialLogoState.DISCONNECTING,
                -> colors.textPrimary
                DesktopDialLogoState.DISCONNECTED -> colors.textSecondary
            },
            textAlign = TextAlign.Center,
            maxLines = 1,
            modifier = Modifier.testTag("connect_state_label"),
        )

        Spacer(Modifier.height(4.dp))

        Text(
            text = hint,
            style = MaterialTheme.typography.bodySmall,
            color = if (isFailed) colors.crimsonBright else colors.textMuted,
            textAlign = TextAlign.Center,
            modifier = Modifier
                .padding(horizontal = 24.dp)
                .testTag("connect_dial_hint"),
        )
    }
}
