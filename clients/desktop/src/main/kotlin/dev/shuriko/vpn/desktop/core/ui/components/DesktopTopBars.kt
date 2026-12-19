package dev.shuriko.vpn.desktop.core.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopShurikoLogo
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens

/**
 * Shared circular surface icon button used across top bars, onboarding, server picker,
 * and floating map controls.
 */
@Composable
fun DesktopCircleIconButton(
    icon: ImageVector,
    contentDescription: String?,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    size: Dp = ShurikoDesktopThemeTokens.dimens.iconButtonSize,
    iconSize: Dp = 17.dp,
    containerColor: Color = ShurikoDesktopThemeTokens.colors.surface,
    borderColor: Color = ShurikoDesktopThemeTokens.colors.borderSubtle,
    iconTint: Color = ShurikoDesktopThemeTokens.colors.textPrimary,
    shape: Shape = CircleShape,
    testTag: String? = null,
) {
    val dimens = ShurikoDesktopThemeTokens.dimens
    Box(
        modifier = modifier
            .size(size)
            .clip(shape)
            .background(containerColor)
            .border(dimens.hairlineBorder, borderColor, shape)
            .clickable(role = Role.Button, onClick = onClick)
            .then(if (testTag != null) Modifier.testTag(testTag) else Modifier),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            imageVector = icon,
            contentDescription = contentDescription,
            tint = iconTint,
            modifier = Modifier.size(iconSize),
        )
    }
}

@Composable
fun DesktopHomeTopBar(
    isPaid: Boolean,
    showProBadge: Boolean,
    onOpenPro: () -> Unit,
    onOpenSettings: () -> Unit,
    modifier: Modifier = Modifier,
    glassBackdrop: Boolean = false,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    val dimens = ShurikoDesktopThemeTokens.dimens
    val floatingShape = RoundedCornerShape(16.dp)
    val buttonShape = MaterialTheme.shapes.small

    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
        Row(
            modifier = modifier
                .fillMaxWidth()
                .then(
                if (glassBackdrop) {
                    Modifier
                        .clip(floatingShape)
                        .background(colors.glassSurface)
                        .border(dimens.hairlineBorder, colors.cardHighlight, floatingShape)
                        .padding(horizontal = 14.dp, vertical = 8.dp)
                } else {
                    Modifier.padding(horizontal = dimens.screenPaddingHorizontal)
                },
            )
            .height(52.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier.weight(1f),
        ) {
            DesktopShurikoLogo(
                tint = colors.crimson,
                size = 26.dp,
            )
            Text(
                text = "SHURIKO",
                style = MaterialTheme.typography.titleLarge.copy(
                    fontWeight = FontWeight.Bold,
                    fontSize = 20.sp,
                    lineHeight = 24.sp,
                    letterSpacing = 2.2.sp,
                ),
                color = colors.textPrimary,
                maxLines = 1,
            )
        }

        AnimatedVisibility(
            visible = showProBadge,
            enter = fadeIn(tween(durationMillis = 180, easing = FastOutSlowInEasing)),
            exit = fadeOut(tween(durationMillis = 140, easing = FastOutSlowInEasing)),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Row(
                    modifier = Modifier
                        .defaultMinSize(minHeight = 40.dp)
                        .clip(buttonShape)
                        .background((if (isPaid) colors.emeraldContainer else colors.crimsonContainer).copy(alpha = 0.92f))
                        .border(
                            width = dimens.hairlineBorder,
                            color = if (isPaid) colors.emerald.copy(alpha = 0.52f) else colors.crimson.copy(alpha = 0.52f),
                            shape = buttonShape,
                        )
                        .clickable(role = Role.Button, onClick = onOpenPro)
                        .padding(horizontal = 12.dp, vertical = 8.dp)
                        .testTag("topbar_pro_button"),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(
                        text = if (isPaid) desktopString("topbar_pro_active") else desktopString("topbar_pro_upgrade"),
                        style = MaterialTheme.typography.labelMedium,
                        color = if (isPaid) colors.emerald else colors.onCrimsonContainer,
                        maxLines = 1,
                        softWrap = false,
                    )
                }
                Spacer(Modifier.width(8.dp))
            }
        }


        Box(
            modifier = Modifier
                .size(40.dp)
                .clip(buttonShape)
                .background(colors.glassSurface)
                .border(dimens.hairlineBorder, colors.cardHighlight, buttonShape)
                .clickable(role = Role.Button, onClick = onOpenSettings)
                .testTag("topbar_settings_button"),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = Icons.Filled.Settings,
                contentDescription = desktopString("cd_open_settings"),
                tint = colors.textPrimary,
                modifier = Modifier.size(18.dp),
            )
        }
        }
    }
}

@Composable
fun DesktopScreenTopBar(
    title: String,
    subtitle: String? = null,
    onBack: (() -> Unit)? = null,
    trailingIcon: ImageVector? = null,
    trailingContentDescription: String? = null,
    trailingTestTag: String? = null,
    onTrailingClick: (() -> Unit)? = null,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    val dimens = ShurikoDesktopThemeTokens.dimens

    Row(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = dimens.screenPaddingHorizontal, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (onBack != null) {
            DesktopCircleIconButton(
                icon = Icons.AutoMirrored.Filled.ArrowBack,
                contentDescription = desktopString("cd_navigate_back"),
                onClick = onBack,
                testTag = "topbar_back_button",
            )
            Spacer(Modifier.width(12.dp))
        }

        Column(Modifier.weight(1f)) {
            Text(
                text = title,
                style = MaterialTheme.typography.headlineMedium,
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

        if (trailingIcon != null && onTrailingClick != null) {
            Spacer(Modifier.width(8.dp))
            DesktopCircleIconButton(
                icon = trailingIcon,
                contentDescription = trailingContentDescription,
                onClick = onTrailingClick,
                testTag = trailingTestTag,
            )
        }
    }
}
