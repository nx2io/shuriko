package dev.shuriko.vpn.feature.home.ui

import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.ripple
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.tunnel.ConnectionPhase
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme

/**
 * Upgraded Tactical Shuriken Connect Dial.
 * Preserves the deterministic 4-state spinning Shuriken choreography while introducing:
 * - Precision 36-segment outer tactical notched tick ring that illuminates along the arc sweep
 * - Multi-stop state-aware ambient glow (crimson when active, subtle amber bloom while connecting)
 * - Beveled dark obsidian hardware disc with top specular rim and spring press response
 */
@Composable
fun EnsoConnectButton(
    phase: ConnectionPhase,
    size: Dp,
    onConnect: () -> Unit,
    onDisconnect: () -> Unit,
    modifier: Modifier = Modifier,
    onCancelConnect: () -> Unit = onDisconnect,
    hasRemainingTime: Boolean = false,
    failureHint: String? = null,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val motion = rememberConnectDialMotion(phase = phase)

    val logoState = motion.logoState
    val active = logoState == VpnLogoAnimationState.CONNECTED
    val isConnecting = logoState == VpnLogoAnimationState.CONNECTING
    val isDisconnecting = logoState == VpnLogoAnimationState.DISCONNECTING
    val isLogoActive = logoState != VpnLogoAnimationState.DISCONNECTED
    val failed = phase == ConnectionPhase.ERROR && logoState == VpnLogoAnimationState.DISCONNECTED

    val interactionSource = remember { MutableInteractionSource() }
    val isPressed by interactionSource.collectIsPressedAsState()
    val pressScale by animateFloatAsState(
        targetValue = if (isPressed && !motion.removeAnimations) 0.96f else 1f,
        animationSpec = spring(
            dampingRatio = Spring.DampingRatioMediumBouncy,
            stiffness = Spring.StiffnessMedium,
        ),
        label = "enso-press-scale",
    )

    val disconnectedInkColor = if (colors.isDark) {
        colors.textMuted.copy(alpha = 0.44f)
    } else {
        colors.textMuted.copy(alpha = 0.40f)
    }

    val primaryLabel = when (logoState) {
        VpnLogoAnimationState.CONNECTED -> stringResource(R.string.connect_label_stealth_active)
        VpnLogoAnimationState.DISCONNECTING -> stringResource(R.string.connect_label_disconnecting)
        VpnLogoAnimationState.CONNECTING -> stringResource(R.string.connect_label_vanishing)
        VpnLogoAnimationState.DISCONNECTED -> stringResource(R.string.connect_label_tap_to_vanish)
    }

    val rewardAdHint = stringResource(R.string.connect_watch_reward_ad_hint)
    val reconnectHint = stringResource(R.string.connect_reconnect_remaining_hint)
    val tapToDisconnectHint = stringResource(R.string.connect_hint_tap_to_disconnect)
    val tapToCancelHint = stringResource(R.string.connect_hint_tap_to_cancel)
    val sessionReadyHint = stringResource(R.string.connect_hint_session_ready)
    val failedRetryHint = stringResource(R.string.connect_hint_failed_retry)
    val secondaryHint = when {
        active -> tapToDisconnectHint
        isConnecting -> tapToCancelHint
        failed -> failureHint?.takeIf { it.isNotBlank() }
            ?: if (hasRemainingTime) sessionReadyHint else failedRetryHint
        logoState == VpnLogoAnimationState.DISCONNECTED -> if (hasRemainingTime) reconnectHint else rewardAdHint
        else -> null
    }

    val stateDesc = when (logoState) {
        VpnLogoAnimationState.CONNECTED -> stringResource(R.string.cd_connect_state_connected)
        VpnLogoAnimationState.DISCONNECTING -> stringResource(R.string.cd_connect_state_disconnecting)
        VpnLogoAnimationState.CONNECTING -> stringResource(R.string.cd_connect_state_connecting)
        VpnLogoAnimationState.DISCONNECTED -> if (failed) {
            stringResource(R.string.cd_connect_state_failed)
        } else {
            stringResource(R.string.cd_connect_state_disconnected)
        }
    }

    val a11yDescription = when (logoState) {
        VpnLogoAnimationState.CONNECTED -> stringResource(R.string.cd_connect_action_connected)
        VpnLogoAnimationState.DISCONNECTING -> stringResource(R.string.cd_connect_action_disconnecting)
        VpnLogoAnimationState.CONNECTING -> stringResource(R.string.cd_connect_action_connecting)
        VpnLogoAnimationState.DISCONNECTED -> if (failed) {
            stringResource(R.string.cd_connect_action_failed)
        } else {
            stringResource(R.string.cd_connect_action_disconnected)
        }
    }

    val symbolDrawableRes = when {
        isLogoActive -> R.drawable.ic_symbol_red
        colors.isDark -> R.drawable.ic_symbol_white
        else -> R.drawable.ic_symbol_black
    }

    Column(
        modifier = modifier,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(
            modifier = Modifier
                .size(size)
                .graphicsLayer {
                    scaleX = pressScale
                    scaleY = pressScale
                }
                .defaultMinSize(
                    minWidth = dimens.minTouchTarget,
                    minHeight = dimens.minTouchTarget,
                )
                .clip(CircleShape)
                .semantics(mergeDescendants = true) {
                    this.role = Role.Button
                    this.stateDescription = stateDesc
                    this.contentDescription = a11yDescription
                }
                .clickable(
                    enabled = !isDisconnecting && phase != ConnectionPhase.STOPPING,
                    role = Role.Button,
                    interactionSource = interactionSource,
                    indication = ripple(bounded = true),
                    onClickLabel = primaryLabel,
                    onClick = {
                        when (logoState) {
                            VpnLogoAnimationState.CONNECTED -> onDisconnect()
                            VpnLogoAnimationState.CONNECTING -> onCancelConnect()
                            VpnLogoAnimationState.DISCONNECTED -> onConnect()
                            VpnLogoAnimationState.DISCONNECTING -> Unit
                        }
                    },
                )
                .testTag("connect_toggle_button"),
            contentAlignment = Alignment.Center,
        ) {
            Canvas(Modifier.fillMaxSize()) {
                drawConnectDialCanvas(
                    colors = colors,
                    outerHairlineInset = dimens.dialOuterHairlineInset,
                    outerHairlineStroke = dimens.dialOuterHairlineStroke,
                    ringInset = dimens.dialRingInset,
                    dropShadowOffsetY = dimens.dialDropShadowOffsetY,
                    dropShadowSpread = dimens.dialDropShadowSpread,
                    coreRatio = dimens.dialCoreRatio,
                    ringStrokeWidth = motion.ringStrokeWidth,
                    connectedGlowAlpha = motion.connectedGlowAlpha,
                    disconnectedRingAlpha = motion.disconnectedRingAlpha,
                    disconnectedInkColor = disconnectedInkColor,
                    discTopColor = motion.discTopColor,
                    discBottomColor = motion.discBottomColor,
                    arcProgress = motion.arcProgress,
                    slowSweepAngle = motion.slowSweepAngle,
                    active = active,
                    isConnecting = isConnecting,
                    indeterminateMode = motion.indeterminateMode,
                    removeAnimations = motion.removeAnimations,
                )
            }

            Crossfade(
                targetState = symbolDrawableRes,
                animationSpec = tween(durationMillis = DIAL_STATE_TRANSITION_MS),
                label = "brand-symbol-crossfade",
                modifier = Modifier
                    .size(size * dimens.dialEmblemRatio)
                    .graphicsLayer {
                        rotationZ = if (motion.removeAnimations) 0f else motion.shurikenRotationDeg
                    }
                    .alpha(motion.symbolAlpha),
            ) { drawableRes ->
                Image(
                    painter = painterResource(id = drawableRes),
                    contentDescription = null,
                    modifier = Modifier.fillMaxSize(),
                )
            }
        }

        Spacer(Modifier.height(dimens.sm))

        val hintAlpha by animateFloatAsState(
            targetValue = if (secondaryHint != null) 1f else 0f,
            animationSpec = tween(durationMillis = DIAL_STATE_TRANSITION_MS, easing = FastOutSlowInEasing),
            label = "connect-hint-alpha",
        )
        var lastHintText by remember { mutableStateOf(tapToDisconnectHint) }
        if (secondaryHint != null) {
            lastHintText = secondaryHint
        }

        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            Text(
                text = primaryLabel,
                style = MaterialTheme.typography.labelLarge,
                color = when (logoState) {
                    VpnLogoAnimationState.CONNECTED -> colors.crimsonBright
                    VpnLogoAnimationState.CONNECTING,
                    VpnLogoAnimationState.DISCONNECTING,
                    -> colors.textPrimary
                    VpnLogoAnimationState.DISCONNECTED -> colors.textSecondary
                },
                textAlign = TextAlign.Center,
                maxLines = 1,
                softWrap = false,
                modifier = Modifier.testTag("connect_state_label"),
            )
            Spacer(Modifier.height(dimens.xxs))
            Box(
                modifier = Modifier
                    .defaultMinSize(minHeight = dimens.connectHintMinHeight)
                    .padding(horizontal = dimens.sm, vertical = dimens.xxs),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = secondaryHint ?: lastHintText,
                    style = MaterialTheme.typography.bodySmall,
                    color = if (failed) colors.amber else colors.textMuted,
                    textAlign = TextAlign.Center,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier
                        .alpha(hintAlpha)
                        .testTag("connect_state_hint"),
                )
            }
        }
    }
}
