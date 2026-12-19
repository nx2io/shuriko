package dev.shuriko.vpn.core.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandHorizontally
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.shrinkHorizontally
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.ui.theme.ShurikoTextStyles
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme

/**
 * Distinctive wordmark rendered in Space Grotesk Bold 700 (`SHURI` + crimson `KO` + crisp `VPN` tag).
 */
@Composable
fun ShurikoWordmark(
    modifier: Modifier = Modifier,
    large: Boolean = false,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val textStyle = if (large) ShurikoTextStyles.wordmarkLarge else ShurikoTextStyles.wordmark

    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
        Row(
            modifier = modifier.semantics(mergeDescendants = true) {
                contentDescription = "Shuriko VPN"
            },
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = "SHURI",
                style = textStyle,
                color = colors.textPrimary,
                maxLines = 1,
                softWrap = false,
            )
            Text(
                text = "KO",
                style = textStyle,
                color = colors.crimsonBright,
                maxLines = 1,
                softWrap = false,
            )
            Spacer(Modifier.width(dimens.wordmarkTagSpacing))
            Box(
                modifier = Modifier
                    .clip(MaterialTheme.shapes.extraSmall)
                    .background(colors.glassSurface)
                    .border(
                        width = dimens.hairlineBorder,
                        color = colors.cardHighlight,
                        shape = MaterialTheme.shapes.extraSmall,
                    )
                    .padding(
                        horizontal = dimens.wordmarkTagHorizontalPadding,
                        vertical = dimens.wordmarkTagVerticalPadding,
                    ),
            ) {
                Text(
                    text = "VPN",
                    style = ShurikoTextStyles.wordmarkBadge,
                    color = colors.textSecondary,
                    maxLines = 1,
                    softWrap = false,
                )
            }
        }
    }
}

@Composable
fun HomeTopBar(
    isPaid: Boolean,
    onOpenPro: () -> Unit,
    onOpenSettings: () -> Unit,
    modifier: Modifier = Modifier,
    showProButton: Boolean = true,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val proAccent = if (isPaid) colors.emerald else colors.crimson
    val proContainer = if (isPaid) colors.emeraldContainer else colors.crimsonContainer
    val proLabel = if (isPaid) stringResource(R.string.topbar_pro_active) else stringResource(R.string.topbar_pro_upgrade)

    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
        Row(
            modifier = modifier
                .fillMaxWidth()
                .height(dimens.topBarHeight)
                .padding(horizontal = dimens.screenHorizontal),
            verticalAlignment = Alignment.CenterVertically,
        ) {
        ShurikoWordmark()
        Spacer(Modifier.weight(1f))

        AnimatedVisibility(
            visible = showProButton,
            enter = fadeIn(
                animationSpec = tween(durationMillis = 240, easing = FastOutSlowInEasing),
            ) + expandHorizontally(
                animationSpec = tween(durationMillis = 240, easing = FastOutSlowInEasing),
                expandFrom = Alignment.End,
            ) + scaleIn(
                animationSpec = tween(durationMillis = 240, easing = FastOutSlowInEasing),
                initialScale = 0.92f,
            ),
            exit = fadeOut(
                animationSpec = tween(durationMillis = 160, easing = FastOutSlowInEasing),
            ) + shrinkHorizontally(
                animationSpec = tween(durationMillis = 160, easing = FastOutSlowInEasing),
                shrinkTowards = Alignment.End,
            ),
            label = "home-pro-button-reveal",
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    modifier = Modifier
                        .minimumInteractiveComponentSize()
                        .defaultMinSize(minHeight = dimens.headerIconSize)
                        .clip(MaterialTheme.shapes.small)
                        .background(proContainer.copy(alpha = 0.92f))
                        .border(
                            width = dimens.hairlineBorder,
                            color = proAccent.copy(alpha = 0.52f),
                            shape = MaterialTheme.shapes.small,
                        )
                        .clickable(
                            role = Role.Button,
                            onClickLabel = proLabel,
                            onClick = onOpenPro,
                        )
                        .padding(
                            horizontal = dimens.proPillHorizontalPadding,
                            vertical = dimens.proPillVerticalPadding,
                        )
                        .testTag("topbar_pro_button"),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = proLabel,
                        style = MaterialTheme.typography.labelLarge,
                        color = proAccent,
                        maxLines = 1,
                        softWrap = false,
                    )
                }

                Spacer(Modifier.width(dimens.sm))
            }
        }

        Box(
            modifier = Modifier
                .minimumInteractiveComponentSize()
                .size(dimens.headerIconSize)
                .clip(MaterialTheme.shapes.small)
                .background(colors.glassSurface)
                .border(
                    width = dimens.hairlineBorder,
                    color = colors.cardHighlight,
                    shape = MaterialTheme.shapes.small,
                )
                .clickable(
                    role = Role.Button,
                    onClickLabel = stringResource(R.string.cd_open_settings),
                    onClick = onOpenSettings,
                )
                .testTag("settings_button"),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = Icons.Filled.Settings,
                contentDescription = stringResource(R.string.cd_open_settings),
                tint = colors.textPrimary,
                modifier = Modifier.size(dimens.headerIconGlyph),
            )
        }
        }
    }
}

@Composable
fun ScreenTopBar(
    title: String,
    subtitle: String? = null,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    navigationIcon: androidx.compose.ui.graphics.vector.ImageVector = Icons.AutoMirrored.Filled.ArrowBack,
    navigationContentDescription: String = stringResource(R.string.cd_navigate_back),
    actions: @Composable RowScope.() -> Unit = {},
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens

    Row(
        modifier = modifier
            .fillMaxWidth()
            .padding(
                horizontal = dimens.screenHorizontal,
                vertical = dimens.topBarVerticalPadding,
            ),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier
                .minimumInteractiveComponentSize()
                .size(dimens.headerIconSize)
                .clip(MaterialTheme.shapes.small)
                .background(colors.surface)
                .border(
                    width = dimens.hairlineBorder,
                    color = colors.cardHighlight,
                    shape = MaterialTheme.shapes.small,
                )
                .clickable(
                    role = Role.Button,
                    onClickLabel = navigationContentDescription,
                    onClick = onBack,
                )
                .testTag("back_button"),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = navigationIcon,
                contentDescription = navigationContentDescription,
                tint = colors.textPrimary,
                modifier = Modifier.size(dimens.headerIconGlyph),
            )
        }

        Spacer(Modifier.width(dimens.lg))

        Column(
            modifier = Modifier
                .weight(1f)
                .padding(end = dimens.md),
        ) {
            Text(
                text = title,
                style = MaterialTheme.typography.headlineSmall,
                color = colors.textPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (!subtitle.isNullOrBlank()) {
                Text(
                    text = subtitle,
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.textMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }

        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(dimens.sm),
            content = actions,
        )
    }
}
