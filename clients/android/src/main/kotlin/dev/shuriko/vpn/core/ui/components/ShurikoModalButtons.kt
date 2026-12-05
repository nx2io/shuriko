package dev.shuriko.vpn.core.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme

/**
 * Visual style for inline action buttons inside Shuriko modals.
 */
enum class ShurikoModalButtonStyle {
    PRIMARY,
    OUTLINED,
    QUIET_TEXT,
}

/**
 * Compact, font-scale-safe inline action button for modal action rows.
 * Replaces cramped `34.dp` fixed-height modal buttons with balanced `16.dp x 9.dp` padding
 * and `13.sp` SemiBold typography matching Quick Connect.
 */
@Composable
fun ShurikoModalActionButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    style: ShurikoModalButtonStyle = ShurikoModalButtonStyle.PRIMARY,
    enabled: Boolean = true,
    loading: Boolean = false,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val isInteractive = enabled && !loading
    val shape = MaterialTheme.shapes.small

    val containerColor = when (style) {
        ShurikoModalButtonStyle.PRIMARY ->
            if (enabled || loading) colors.crimson else colors.surfaceHigh

        ShurikoModalButtonStyle.OUTLINED ->
            if (colors.isDark) colors.surfaceLow else colors.surface

        ShurikoModalButtonStyle.QUIET_TEXT -> Color.Transparent
    }

    val contentColor = when (style) {
        ShurikoModalButtonStyle.PRIMARY ->
            if (enabled || loading) Color.White else colors.textMuted

        ShurikoModalButtonStyle.OUTLINED ->
            if (enabled || loading) colors.textPrimary else colors.textMuted

        ShurikoModalButtonStyle.QUIET_TEXT ->
            if (enabled || loading) colors.crimsonBright else colors.textMuted
    }

    val borderColor = if (style == ShurikoModalButtonStyle.OUTLINED) {
        if (enabled || loading) colors.border else colors.borderSubtle
    } else {
        null
    }

    Row(
        modifier = modifier
            .minimumInteractiveComponentSize()
            .defaultMinSize(minHeight = dimens.modalButtonMinHeight)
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
            .padding(
                horizontal = dimens.modalButtonHorizontalPadding,
                vertical = dimens.modalButtonVerticalPadding,
            ),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (loading) {
            CircularProgressIndicator(
                color = contentColor,
                strokeWidth = dimens.activeBorder,
                modifier = Modifier.size(dimens.actionButtonIconSize),
            )
        } else {
            Text(
                text = text,
                style = MaterialTheme.typography.titleSmall,
                color = contentColor,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

private val SegmentedInnerTabShape = RoundedCornerShape(8.dp)

/**
 * Crisp shoji-styled segmented selector used in Settings (Theme & Home Layout).
 * Uses `10.dp` outer track / `8.dp` concentric inner active tab corners, balanced
 * `10.dp x 9.dp` tab padding, and `13.sp` typography that reads clearly in both dark & light themes.
 */
@Composable
fun <T> ShurikoSegmentedSelector(
    options: List<T>,
    selectedOption: T,
    optionLabel: @Composable (T) -> String,
    optionTestTag: (T) -> String,
    onSelect: (T) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val activeTabSurface = if (colors.isDark) colors.surfaceHigh else colors.surface

    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.small)
            .background(colors.surfaceLow)
            .border(
                width = dimens.hairlineBorder,
                color = colors.borderSubtle,
                shape = MaterialTheme.shapes.small,
            )
            .padding(dimens.segmentedControlPadding),
        horizontalArrangement = Arrangement.spacedBy(dimens.xs),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        options.forEach { option ->
            val selected = option == selectedOption
            val label = optionLabel(option)
            Box(
                modifier = Modifier
                    .weight(1f)
                    .defaultMinSize(minHeight = dimens.segmentedTabMinHeight)
                    .clip(SegmentedInnerTabShape)
                    .background(if (selected) activeTabSurface else Color.Transparent)
                    .then(
                        if (selected) {
                            Modifier.border(
                                width = dimens.hairlineBorder,
                                color = colors.cardHighlight,
                                shape = SegmentedInnerTabShape,
                            )
                        } else {
                            Modifier
                        },
                    )
                    .clickable(
                        role = Role.RadioButton,
                        onClickLabel = label,
                        onClick = { onSelect(option) },
                    )
                    .padding(
                        horizontal = dimens.segmentedTabHorizontalPadding,
                        vertical = dimens.segmentedTabVerticalPadding,
                    )
                    .testTag(optionTestTag(option)),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = label,
                    style = if (selected) {
                        MaterialTheme.typography.titleSmall
                    } else {
                        MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Medium)
                    },
                    color = if (selected) colors.textPrimary else colors.textMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.alpha(if (selected) 1f else 0.92f),
                )
            }
        }
    }
}
