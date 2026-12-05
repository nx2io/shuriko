package dev.shuriko.vpn.desktop.core.ui.components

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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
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
    testTag: String? = null,
) {
    val dimens = ShurikoDesktopThemeTokens.dimens
    Box(
        modifier = modifier
            .size(size)
            .clip(CircleShape)
            .background(containerColor)
            .border(dimens.hairlineBorder, borderColor, CircleShape)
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
    onOpenPro: () -> Unit,
    onOpenSettings: () -> Unit,
    modifier: Modifier = Modifier,
    glassBackdrop: Boolean = false,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    val dimens = ShurikoDesktopThemeTokens.dimens
    val floatingShape = RoundedCornerShape(16.dp)

    Row(
        modifier = modifier
            .fillMaxWidth()
            .then(
                if (glassBackdrop) {
                    Modifier
                        .clip(floatingShape)
                        .background(colors.glassSurface)
                        .border(dimens.hairlineBorder, colors.cardHighlight, floatingShape)
                        .padding(horizontal = 12.dp, vertical = 6.dp)
                } else {
                    Modifier.padding(horizontal = dimens.screenPaddingHorizontal, vertical = 10.dp)
                },
            ),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier.weight(1f),
        ) {
            DesktopShurikoLogo(
                tint = colors.crimson,
                size = if (glassBackdrop) 20.dp else 22.dp,
            )
            Text(
                text = "SHURIKO",
                style = if (glassBackdrop) {
                    MaterialTheme.typography.titleMedium.copy(
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 2.2.sp,
                    )
                } else {
                    MaterialTheme.typography.titleLarge.copy(
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 2.4.sp,
                    )
                },
                color = colors.textPrimary,
                maxLines = 1,
            )
        }

        // Quiet Pro Pill
        Row(
            modifier = Modifier
                .defaultMinSize(minHeight = 30.dp)
                .clip(RoundedCornerShape(999.dp))
                .background(if (isPaid) colors.emeraldContainer else colors.crimsonContainer)
                .border(
                    width = dimens.hairlineBorder,
                    color = if (isPaid) colors.emerald.copy(alpha = 0.45f) else colors.crimson.copy(alpha = 0.45f),
                    shape = RoundedCornerShape(999.dp),
                )
                .clickable(role = Role.Button, onClick = onOpenPro)
                .padding(horizontal = 10.dp, vertical = 4.dp)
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

        DesktopCircleIconButton(
            icon = Icons.Filled.Settings,
            contentDescription = desktopString("cd_open_settings"),
            onClick = onOpenSettings,
            size = if (glassBackdrop) 32.dp else dimens.iconButtonSize,
            iconSize = if (glassBackdrop) 16.dp else 17.dp,
            testTag = "topbar_settings_button",
        )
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
