package dev.shuriko.vpn.core.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme

/**
 * Visual hierarchy for Shuriko action buttons, anchored to the crisp `10.dp` geometry
 * and proportions of the Map Quick Connect button.
 */
enum class ShurikoButtonStyle {
    /** Slightly bolder primary conversion CTA (e.g., Shuriko Pro Subscribe). */
    HERO_PRIMARY,

    /** Standard primary CTA matching Map Quick Connect proportions. */
    PRIMARY,

    /** Neutral outlined action matching Map Quick Connect proportions. */
    SECONDARY_OUTLINED,

    /** Compact outlined destructive action with subtle vermilion surface tint. */
    DESTRUCTIVE_OUTLINED,

    /** Quiet utility or legal text action. */
    QUIET_TEXT,
}

/**
 * Unified Shuriko action button with crisp `10.dp` shoji-joinery corners, balanced padding,
 * font-scale-safe natural height (no rigid `.height(...)` clipping), and accessible touch targets.
 */
@Composable
fun ShurikoActionButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    style: ShurikoButtonStyle = ShurikoButtonStyle.PRIMARY,
    enabled: Boolean = true,
    loading: Boolean = false,
    loadingText: String? = null,
    leadingIcon: ImageVector? = null,
    fullWidth: Boolean = true,
    containerColorOverride: Color? = null,
    contentColorOverride: Color? = null,
    disabledContainerColorOverride: Color? = null,
    disabledContentColorOverride: Color? = null,
    textStyleOverride: TextStyle? = null,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val isInteractive = enabled && !loading
    val shape = MaterialTheme.shapes.small

    val baseContainerColor = when (style) {
        ShurikoButtonStyle.HERO_PRIMARY,
        ShurikoButtonStyle.PRIMARY,
        -> containerColorOverride ?: colors.crimson

        ShurikoButtonStyle.SECONDARY_OUTLINED ->
            containerColorOverride ?: if (colors.isDark) colors.surfaceHigh else colors.surfaceLow

        ShurikoButtonStyle.DESTRUCTIVE_OUTLINED ->
            containerColorOverride ?: colors.crimsonContainer.copy(alpha = if (colors.isDark) 0.36f else 0.68f)

        ShurikoButtonStyle.QUIET_TEXT ->
            containerColorOverride ?: Color.Transparent
    }

    val baseContentColor = when (style) {
        ShurikoButtonStyle.HERO_PRIMARY,
        ShurikoButtonStyle.PRIMARY,
        -> contentColorOverride ?: Color.White

        ShurikoButtonStyle.SECONDARY_OUTLINED ->
            contentColorOverride ?: colors.textPrimary

        ShurikoButtonStyle.DESTRUCTIVE_OUTLINED ->
            contentColorOverride ?: colors.crimsonBright

        ShurikoButtonStyle.QUIET_TEXT ->
            contentColorOverride ?: colors.textSecondary
    }

    val containerColor = if (enabled || loading) {
        baseContainerColor
    } else {
        disabledContainerColorOverride ?: when (style) {
            ShurikoButtonStyle.HERO_PRIMARY,
            ShurikoButtonStyle.PRIMARY,
            -> colors.surfaceHigh

            ShurikoButtonStyle.QUIET_TEXT -> Color.Transparent

            else -> baseContainerColor.copy(alpha = 0.5f)
        }
    }

    val contentColor = if (enabled || loading) {
        baseContentColor
    } else {
        disabledContentColorOverride ?: colors.textMuted
    }

    val borderColor: Color? = when (style) {
        ShurikoButtonStyle.SECONDARY_OUTLINED ->
            if (enabled || loading) colors.cardHighlight else colors.borderSubtle

        ShurikoButtonStyle.DESTRUCTIVE_OUTLINED ->
            if (enabled || loading) colors.crimson.copy(alpha = 0.50f) else colors.borderSubtle

        else -> null
    }

    val horizontalPadding = when (style) {
        ShurikoButtonStyle.HERO_PRIMARY -> dimens.heroCtaHorizontalPadding
        ShurikoButtonStyle.QUIET_TEXT -> dimens.quietButtonHorizontalPadding
        else -> dimens.actionButtonHorizontalPadding
    }
    val verticalPadding = when (style) {
        ShurikoButtonStyle.HERO_PRIMARY -> dimens.heroCtaVerticalPadding
        ShurikoButtonStyle.QUIET_TEXT -> dimens.quietButtonVerticalPadding
        else -> dimens.actionButtonVerticalPadding
    }
    val minHeight = when (style) {
        ShurikoButtonStyle.HERO_PRIMARY -> dimens.heroCtaMinHeight
        ShurikoButtonStyle.QUIET_TEXT -> 36.dp
        else -> dimens.actionButtonMinHeight
    }
    val iconSize = if (style == ShurikoButtonStyle.HERO_PRIMARY) {
        dimens.heroCtaIconSize
    } else {
        dimens.actionButtonIconSize
    }
    val resolvedTextStyle = textStyleOverride ?: when (style) {
        ShurikoButtonStyle.HERO_PRIMARY -> MaterialTheme.typography.titleMedium
        ShurikoButtonStyle.QUIET_TEXT -> MaterialTheme.typography.labelLarge
        else -> MaterialTheme.typography.titleSmall
    }

    Row(
        modifier = modifier
            .then(if (fullWidth) Modifier.fillMaxWidth() else Modifier)
            .minimumInteractiveComponentSize()
            .defaultMinSize(minHeight = minHeight)
            .clip(shape)
            .background(containerColor)
            .then(
                if (borderColor != null) {
                    Modifier.border(
                        width = dimens.hairlineBorder,
                        color = borderColor,
                        shape = shape,
                    )
                } else {
                    Modifier
                },
            )
            .clickable(
                enabled = isInteractive,
                role = Role.Button,
                onClick = onClick,
            )
            .padding(horizontal = horizontalPadding, vertical = verticalPadding),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (loading) {
            CircularProgressIndicator(
                color = contentColor,
                strokeWidth = dimens.activeBorder,
                modifier = Modifier.size(iconSize),
            )
            if (!loadingText.isNullOrBlank()) {
                Spacer(Modifier.width(dimens.md))
                Text(
                    text = loadingText,
                    style = resolvedTextStyle,
                    color = contentColor,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        } else {
            if (leadingIcon != null) {
                Icon(
                    imageVector = leadingIcon,
                    contentDescription = null,
                    tint = contentColor,
                    modifier = Modifier.size(iconSize),
                )
                Spacer(Modifier.width(dimens.md))
            }
            Text(
                text = text,
                style = resolvedTextStyle,
                color = contentColor,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}
