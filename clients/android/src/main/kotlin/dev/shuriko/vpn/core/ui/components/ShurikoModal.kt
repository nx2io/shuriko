package dev.shuriko.vpn.core.ui.components

import android.animation.ValueAnimator
import android.provider.Settings
import androidx.annotation.DrawableRes
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.MutableTransitionState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import dev.shuriko.vpn.core.ui.theme.LocalShurikoLocale
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme

private const val MODAL_ENTER_MS = 300
private const val MODAL_EXIT_MS = 230

/**
 * Animated modal dialog container. The card fades in from below and fades out upward
 * (`300ms` / `230ms`, FastOutSlowInEasing). The scrim only fades.
 */
@Composable
fun ShurikoAnimatedModal(
    visible: Boolean,
    onDismissRequest: () -> Unit,
    modifier: Modifier = Modifier,
    dismissOnBackPress: Boolean = true,
    dismissOnClickOutside: Boolean = true,
    title: String,
    @DrawableRes headerIconRes: Int? = null,
    headerIconTestTag: String? = null,
    content: @Composable ColumnScope.() -> Unit,
    actionsArrangement: Arrangement.Horizontal = Arrangement.End,
    actions: @Composable RowScope.() -> Unit,
) {
    val context = LocalContext.current
    val configuration = LocalConfiguration.current
    val layoutDirection = LocalLayoutDirection.current
    val shurikoLocale = LocalShurikoLocale.current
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

    val transitionState = remember { MutableTransitionState(false) }
    LaunchedEffect(visible) {
        transitionState.targetState = visible
    }

    if (!transitionState.currentState && !transitionState.targetState) {
        return
    }

    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens

    Dialog(
        onDismissRequest = {
            if (dismissOnBackPress) {
                onDismissRequest()
            }
        },
        properties = DialogProperties(
            dismissOnBackPress = dismissOnBackPress,
            dismissOnClickOutside = dismissOnClickOutside,
            usePlatformDefaultWidth = false,
            decorFitsSystemWindows = false,
        ),
    ) {
        CompositionLocalProvider(
            LocalContext provides context,
            LocalConfiguration provides configuration,
            LocalLayoutDirection provides layoutDirection,
            LocalShurikoLocale provides shurikoLocale,
        ) {
        Box(
            modifier = Modifier.fillMaxSize(),
            contentAlignment = Alignment.Center,
        ) {
            AnimatedVisibility(
                visibleState = transitionState,
                enter = fadeIn(
                    animationSpec = tween(
                        durationMillis = if (removeAnimations) 0 else MODAL_ENTER_MS,
                        easing = FastOutSlowInEasing,
                    ),
                ),
                exit = fadeOut(
                    animationSpec = tween(
                        durationMillis = if (removeAnimations) 0 else MODAL_EXIT_MS,
                        easing = FastOutSlowInEasing,
                    ),
                ),
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(Color.Black.copy(alpha = if (colors.isDark) 0.74f else 0.52f))
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            onClick = {
                                if (dismissOnClickOutside) {
                                    onDismissRequest()
                                }
                            },
                        ),
                )
            }

            AnimatedVisibility(
                visibleState = transitionState,
                enter = if (removeAnimations) {
                    fadeIn(animationSpec = tween(0))
                } else {
                    slideInVertically(
                        animationSpec = tween(durationMillis = MODAL_ENTER_MS, easing = FastOutSlowInEasing),
                        initialOffsetY = { fullHeight -> fullHeight / 3 },
                    ) + fadeIn(
                        animationSpec = tween(durationMillis = MODAL_ENTER_MS, easing = FastOutSlowInEasing),
                    )
                },
                exit = if (removeAnimations) {
                    fadeOut(animationSpec = tween(0))
                } else {
                    slideOutVertically(
                        animationSpec = tween(durationMillis = MODAL_EXIT_MS, easing = FastOutSlowInEasing),
                        targetOffsetY = { fullHeight -> -fullHeight / 3 },
                    ) + fadeOut(
                        animationSpec = tween(durationMillis = MODAL_EXIT_MS, easing = FastOutSlowInEasing),
                    )
                },
            ) {
                Column(
                    modifier = modifier
                        .windowInsetsPadding(WindowInsets.safeDrawing)
                        .padding(horizontal = dimens.screenHorizontal)
                        .widthIn(max = 420.dp)
                        .fillMaxWidth()
                        .clip(MaterialTheme.shapes.large)
                        .background(colors.surface)
                        .wagaraBackground(
                            pattern = WagaraPattern.SEIGAIHA,
                            strokeColor = colors.wagaraStroke,
                            mask = WagaraMask.TOP_FADE,
                            maxAlpha = if (colors.isDark) 0.032f else 0.038f,
                            tileSize = 28.dp,
                        )
                        .border(
                            width = dimens.hairlineBorder,
                            color = colors.cardHighlight,
                            shape = MaterialTheme.shapes.large,
                        )
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            onClick = {},
                        )
                        .padding(dimens.cardPadding),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        if (headerIconRes != null) {
                            Box(
                                modifier = Modifier
                                    .size(28.dp)
                                    .clip(MaterialTheme.shapes.small)
                                    .background(colors.crimsonContainer)
                                    .border(
                                        width = dimens.hairlineBorder,
                                        color = colors.crimson.copy(alpha = 0.35f),
                                        shape = MaterialTheme.shapes.small,
                                    )
                                    .then(
                                        if (headerIconTestTag != null) {
                                            Modifier.testTag(headerIconTestTag)
                                        } else {
                                            Modifier
                                        },
                                    ),
                                contentAlignment = Alignment.Center,
                            ) {
                                Image(
                                    painter = painterResource(id = headerIconRes),
                                    contentDescription = null,
                                    modifier = Modifier.size(18.dp),
                                )
                            }
                            Spacer(Modifier.width(dimens.md))
                        }

                        Text(
                            text = title,
                            style = MaterialTheme.typography.titleLarge,
                            color = colors.textPrimary,
                        )
                    }

                    Spacer(Modifier.height(dimens.sm))

                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        content = content,
                    )

                    Spacer(Modifier.height(dimens.lg))

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = actionsArrangement,
                        verticalAlignment = Alignment.CenterVertically,
                        content = actions,
                    )
                }
            }
        }
        }
    }
}
