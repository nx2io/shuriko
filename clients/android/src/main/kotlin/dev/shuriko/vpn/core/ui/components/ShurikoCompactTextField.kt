package dev.shuriko.vpn.core.ui.components

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.sp
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme

/**
 * Compact, proportional text input field that pairs a 15sp medium script-aware text style with a
 * 42dp field container and smooth focus transitions.
 */
@Composable
fun ShurikoCompactTextField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    placeholder: String,
    inputTestTag: String,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    visualTransformation: VisualTransformation = VisualTransformation.None,
    keyboardOptions: KeyboardOptions = KeyboardOptions.Default,
    keyboardActions: KeyboardActions = KeyboardActions.Default,
    trailingContent: (@Composable () -> Unit)? = null,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val inputTextStyle = MaterialTheme.typography.bodyLarge.copy(
        fontWeight = FontWeight.Medium,
        fontSize = 15.sp,
        lineHeight = 21.sp,
    )
    val interactionSource = remember { MutableInteractionSource() }
    val isFocused by interactionSource.collectIsFocusedAsState()

    val borderColor by animateColorAsState(
        targetValue = if (isFocused) colors.crimson else colors.cardHighlight,
        animationSpec = tween(durationMillis = 180),
        label = "compact-input-border",
    )
    val labelColor by animateColorAsState(
        targetValue = if (isFocused) colors.crimsonBright else colors.textSecondary,
        animationSpec = tween(durationMillis = 180),
        label = "compact-input-label",
    )
    val borderWidth = if (isFocused) dimens.activeBorder else dimens.hairlineBorder

    Column(modifier = modifier.fillMaxWidth()) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelLarge,
            color = labelColor,
        )

        Spacer(Modifier.height(dimens.xs))

        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            enabled = enabled,
            singleLine = true,
            textStyle = inputTextStyle.copy(
                color = if (enabled) colors.textPrimary else colors.textMuted,
            ),
            cursorBrush = SolidColor(colors.crimson),
            visualTransformation = visualTransformation,
            keyboardOptions = keyboardOptions,
            keyboardActions = keyboardActions,
            interactionSource = interactionSource,
            modifier = Modifier
                .fillMaxWidth()
                .testTag(inputTestTag),
            decorationBox = { innerTextField ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(dimens.compactInputHeight)
                        .clip(MaterialTheme.shapes.medium)
                        .background(colors.surfaceLow)
                        .border(
                            width = borderWidth,
                            color = borderColor,
                            shape = MaterialTheme.shapes.medium,
                        )
                        .padding(
                            horizontal = dimens.compactInputHorizontalPadding,
                            vertical = dimens.compactInputVerticalPadding,
                        ),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(
                        modifier = Modifier.weight(1f),
                        contentAlignment = Alignment.CenterStart,
                    ) {
                        if (value.isEmpty()) {
                            Text(
                                text = placeholder,
                                style = inputTextStyle,
                                color = colors.textFaint,
                                maxLines = 1,
                            )
                        }
                        innerTextField()
                    }
                    if (trailingContent != null) {
                        Spacer(Modifier.width(dimens.xs))
                        trailingContent()
                    }
                }
            },
        )
    }
}
