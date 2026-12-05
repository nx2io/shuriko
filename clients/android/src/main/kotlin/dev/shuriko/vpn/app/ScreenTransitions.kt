package dev.shuriko.vpn.app

import androidx.compose.animation.AnimatedContentTransitionScope
import androidx.compose.animation.ContentTransform
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import dev.shuriko.vpn.app.model.AppScreen
import kotlin.math.roundToInt

internal const val NAV_TRANSITION_DURATION_MS = 300
internal const val UNDERLYING_PARALLAX_RATIO = 0.09f
internal const val UNDERLYING_DIM_ALPHA = 0.88f

/**
 * Centralized screen transition specs (300ms FastOutSlowInEasing):
 * - Locations (SERVERS): vertical sheet slide-up from bottom on enter; exact reverse slide-down on popExit,
 *   while the underlying screen shifts by 9% and dims slightly.
 * - Settings (SETTINGS) & Pro (PRO): horizontal push from right on enter; exact reverse exit to right on popExit,
 *   while the underlying screen shifts left by 9% and dims slightly.
 */
internal fun AnimatedContentTransitionScope<AppScreen>.buildScreenTransition(): ContentTransform {
    val from = initialState
    val to = targetState
    val isPop = to.zDepth() < from.zDepth()

    val enter = if (isPop) popEnterTransition(from = from) else enterTransition(to = to)
    val exit = if (isPop) popExitTransition(from = from) else exitTransition(to = to)

    return (enter togetherWith exit).apply {
        targetContentZIndex = to.zDepth()
    }
}

private fun enterTransition(to: AppScreen): EnterTransition = when (to) {
    AppScreen.SERVERS -> slideInVertically(
        animationSpec = tween(durationMillis = NAV_TRANSITION_DURATION_MS, easing = FastOutSlowInEasing),
        initialOffsetY = { fullHeight -> fullHeight },
    )

    AppScreen.SETTINGS, AppScreen.PRO -> slideInHorizontally(
        animationSpec = tween(durationMillis = NAV_TRANSITION_DURATION_MS, easing = FastOutSlowInEasing),
        initialOffsetX = { fullWidth -> fullWidth },
    )

    else -> fadeIn(
        animationSpec = tween(durationMillis = NAV_TRANSITION_DURATION_MS, easing = FastOutSlowInEasing),
    )
}

private fun exitTransition(to: AppScreen): ExitTransition = when (to) {
    AppScreen.SERVERS -> slideOutVertically(
        animationSpec = tween(durationMillis = NAV_TRANSITION_DURATION_MS, easing = FastOutSlowInEasing),
        targetOffsetY = { fullHeight -> -(fullHeight * UNDERLYING_PARALLAX_RATIO).roundToInt() },
    ) + fadeOut(
        targetAlpha = UNDERLYING_DIM_ALPHA,
        animationSpec = tween(durationMillis = NAV_TRANSITION_DURATION_MS, easing = FastOutSlowInEasing),
    )

    AppScreen.SETTINGS, AppScreen.PRO -> slideOutHorizontally(
        animationSpec = tween(durationMillis = NAV_TRANSITION_DURATION_MS, easing = FastOutSlowInEasing),
        targetOffsetX = { fullWidth -> -(fullWidth * UNDERLYING_PARALLAX_RATIO).roundToInt() },
    ) + fadeOut(
        targetAlpha = UNDERLYING_DIM_ALPHA,
        animationSpec = tween(durationMillis = NAV_TRANSITION_DURATION_MS, easing = FastOutSlowInEasing),
    )

    else -> fadeOut(
        animationSpec = tween(durationMillis = NAV_TRANSITION_DURATION_MS, easing = FastOutSlowInEasing),
    )
}

private fun popEnterTransition(from: AppScreen): EnterTransition = when (from) {
    AppScreen.SERVERS -> slideInVertically(
        animationSpec = tween(durationMillis = NAV_TRANSITION_DURATION_MS, easing = FastOutSlowInEasing),
        initialOffsetY = { fullHeight -> -(fullHeight * UNDERLYING_PARALLAX_RATIO).roundToInt() },
    ) + fadeIn(
        initialAlpha = UNDERLYING_DIM_ALPHA,
        animationSpec = tween(durationMillis = NAV_TRANSITION_DURATION_MS, easing = FastOutSlowInEasing),
    )

    AppScreen.SETTINGS, AppScreen.PRO -> slideInHorizontally(
        animationSpec = tween(durationMillis = NAV_TRANSITION_DURATION_MS, easing = FastOutSlowInEasing),
        initialOffsetX = { fullWidth -> -(fullWidth * UNDERLYING_PARALLAX_RATIO).roundToInt() },
    ) + fadeIn(
        initialAlpha = UNDERLYING_DIM_ALPHA,
        animationSpec = tween(durationMillis = NAV_TRANSITION_DURATION_MS, easing = FastOutSlowInEasing),
    )

    else -> fadeIn(
        animationSpec = tween(durationMillis = NAV_TRANSITION_DURATION_MS, easing = FastOutSlowInEasing),
    )
}

private fun popExitTransition(from: AppScreen): ExitTransition = when (from) {
    AppScreen.SERVERS -> slideOutVertically(
        animationSpec = tween(durationMillis = NAV_TRANSITION_DURATION_MS, easing = FastOutSlowInEasing),
        targetOffsetY = { fullHeight -> fullHeight },
    )

    AppScreen.SETTINGS, AppScreen.PRO -> slideOutHorizontally(
        animationSpec = tween(durationMillis = NAV_TRANSITION_DURATION_MS, easing = FastOutSlowInEasing),
        targetOffsetX = { fullWidth -> fullWidth },
    )

    else -> fadeOut(
        animationSpec = tween(durationMillis = NAV_TRANSITION_DURATION_MS, easing = FastOutSlowInEasing),
    )
}

internal fun pushOverlayEnterTransition(): EnterTransition = slideInHorizontally(
    animationSpec = tween(durationMillis = NAV_TRANSITION_DURATION_MS, easing = FastOutSlowInEasing),
    initialOffsetX = { fullWidth -> fullWidth },
)

internal fun pushOverlayExitTransition(): ExitTransition = slideOutHorizontally(
    animationSpec = tween(durationMillis = NAV_TRANSITION_DURATION_MS, easing = FastOutSlowInEasing),
    targetOffsetX = { fullWidth -> fullWidth },
)

private fun AppScreen.zDepth(): Float = when (this) {
    AppScreen.ONBOARDING -> 0f
    AppScreen.AUTH -> 0f
    AppScreen.HOME -> 0f
    AppScreen.SETTINGS -> 1f
    AppScreen.SERVERS -> 2f
    AppScreen.PRO -> 2f
}
