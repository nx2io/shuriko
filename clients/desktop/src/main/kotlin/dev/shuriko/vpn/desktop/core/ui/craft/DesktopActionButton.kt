package dev.shuriko.vpn.desktop.core.ui.craft

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens

enum class DesktopButtonTier {
    HERO_PRIMARY,
    PRIMARY,
    SECONDARY_OUTLINED,
    QUIET_TEXT,
}

@Composable
fun DesktopActionButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    tier: DesktopButtonTier = DesktopButtonTier.PRIMARY,
    leadingIcon: ImageVector? = null,
    enabled: Boolean = true,
    loading: Boolean = false,
    fillWidth: Boolean = true,
    containerColorOverride: Color? = null,
    contentColorOverride: Color? = null,
    testTag: String? = null,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    val dimens = ShurikoDesktopThemeTokens.dimens
    val height = if (tier == DesktopButtonTier.HERO_PRIMARY) dimens.buttonHeightHero else dimens.buttonHeight
    val shape = if (tier == DesktopButtonTier.HERO_PRIMARY) MaterialTheme.shapes.medium else MaterialTheme.shapes.small
    val baseMod = modifier
        .then(if (fillWidth) Modifier.fillMaxWidth() else Modifier)
        .defaultMinSize(minWidth = dimens.touchTargetMin, minHeight = height)
        .then(if (testTag != null) Modifier.testTag(testTag) else Modifier)

    val labelContent: @Composable (Color) -> Unit = { fg ->
        Row(
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (loading) {
                CircularProgressIndicator(
                    modifier = Modifier.size(14.dp),
                    color = fg,
                    strokeWidth = 1.8.dp,
                )
                Spacer(Modifier.width(dimens.sm))
            } else if (leadingIcon != null) {
                Icon(
                    imageVector = leadingIcon,
                    contentDescription = null,
                    tint = fg,
                    modifier = Modifier.size(16.dp),
                )
                Spacer(Modifier.width(dimens.sm))
            }
            Text(
                text = text,
                style = if (tier == DesktopButtonTier.HERO_PRIMARY) {
                    MaterialTheme.typography.titleSmall
                } else {
                    MaterialTheme.typography.labelLarge
                },
                color = fg,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }

    when (tier) {
        DesktopButtonTier.HERO_PRIMARY, DesktopButtonTier.PRIMARY -> {
            val bg = containerColorOverride ?: colors.crimson
            val fg = contentColorOverride ?: Color.White
            Button(
                onClick = onClick,
                enabled = enabled && !loading,
                shape = shape,
                colors = ButtonDefaults.buttonColors(
                    containerColor = bg,
                    contentColor = fg,
                    disabledContainerColor = bg.copy(alpha = 0.45f),
                    disabledContentColor = fg.copy(alpha = 0.65f),
                ),
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 7.dp),
                modifier = baseMod,
            ) {
                labelContent(fg)
            }
        }
        DesktopButtonTier.SECONDARY_OUTLINED -> {
            val fg = contentColorOverride ?: colors.textPrimary
            OutlinedButton(
                onClick = onClick,
                enabled = enabled && !loading,
                shape = shape,
                border = BorderStroke(dimens.hairlineBorder, colors.border),
                colors = ButtonDefaults.outlinedButtonColors(
                    containerColor = containerColorOverride ?: colors.surface,
                    contentColor = fg,
                ),
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 7.dp),
                modifier = baseMod,
            ) {
                labelContent(fg)
            }
        }
        DesktopButtonTier.QUIET_TEXT -> {
            val fg = contentColorOverride ?: colors.textMuted
            TextButton(
                onClick = onClick,
                enabled = enabled && !loading,
                shape = shape,
                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                modifier = baseMod,
            ) {
                labelContent(fg)
            }
        }
    }
}
