package dev.shuriko.vpn.desktop.core.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.ClickableText
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens

/**
 * Shared selection indicator circle used across server rows, settings radios,
 * onboarding use-case cards, and home layout chooser cards.
 */
@Composable
fun DesktopSelectionRadioCircle(
    selected: Boolean,
    modifier: Modifier = Modifier,
    size: Dp = 20.dp,
    iconSize: Dp = 13.dp,
    selectedColor: Color = ShurikoDesktopThemeTokens.colors.crimson,
    unselectedColor: Color = Color.Transparent,
    unselectedBorderColor: Color = ShurikoDesktopThemeTokens.colors.borderStrong,
    borderWidth: Dp = 1.5.dp,
    selectedContentDescription: String? = null,
) {
    Box(
        modifier = modifier
            .size(size)
            .clip(CircleShape)
            .background(if (selected) selectedColor else unselectedColor)
            .border(
                width = borderWidth,
                color = if (selected) selectedColor else unselectedBorderColor,
                shape = CircleShape,
            ),
        contentAlignment = Alignment.Center,
    ) {
        if (selected) {
            Icon(
                imageVector = Icons.Filled.Check,
                contentDescription = selectedContentDescription,
                tint = Color.White,
                modifier = Modifier.size(iconSize),
            )
        }
    }
}

/**
 * Compact native-desktop text field (`40.dp` input box height) built on [BasicTextField]
 * to avoid Material 3 mobile `56.dp` text-field height and clipped floating labels.
 */
@Composable
fun DesktopTextField(
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    label: String? = null,
    placeholder: String? = null,
    enabled: Boolean = true,
    singleLine: Boolean = true,
    visualTransformation: VisualTransformation = VisualTransformation.None,
    leadingIcon: (@Composable () -> Unit)? = null,
    trailingIcon: (@Composable () -> Unit)? = null,
    containerColor: Color = ShurikoDesktopThemeTokens.colors.surfaceLow,
    unfocusedBorderColor: Color = ShurikoDesktopThemeTokens.colors.border,
    inputTestTag: String? = null,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    val dimens = ShurikoDesktopThemeTokens.dimens
    var isFocused by remember { mutableStateOf(false) }

    val borderColor = when {
        !enabled -> colors.borderSubtle
        isFocused -> colors.crimsonBright
        else -> unfocusedBorderColor
    }
    val borderWidth = if (isFocused && enabled) 1.25.dp else dimens.hairlineBorder
    val shape = MaterialTheme.shapes.small

    Column(modifier = modifier.fillMaxWidth()) {
        if (!label.isNullOrBlank()) {
            Text(
                text = label,
                style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.Medium),
                color = if (isFocused) colors.textPrimary else colors.textSecondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.padding(start = 2.dp, bottom = 5.dp),
            )
        }

        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            enabled = enabled,
            singleLine = singleLine,
            visualTransformation = visualTransformation,
            textStyle = MaterialTheme.typography.bodyMedium.copy(
                color = if (enabled) colors.textPrimary else colors.textMuted,
            ),
            cursorBrush = SolidColor(colors.crimsonBright),
            modifier = Modifier
                .fillMaxWidth()
                .onFocusChanged { isFocused = it.isFocused }
                .then(if (inputTestTag != null) Modifier.testTag(inputTestTag) else Modifier),
            decorationBox = { innerTextField ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(dimens.inputHeight)
                        .clip(shape)
                        .background(if (enabled) containerColor else containerColor.copy(alpha = 0.65f))
                        .border(borderWidth, borderColor, shape)
                        .padding(
                            start = if (leadingIcon != null) 10.dp else 12.dp,
                            end = if (trailingIcon != null) 6.dp else 12.dp,
                        ),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (leadingIcon != null) {
                        Box(contentAlignment = Alignment.Center) {
                            leadingIcon()
                        }
                        Spacer(Modifier.width(8.dp))
                    }

                    Box(
                        modifier = Modifier.weight(1f),
                        contentAlignment = Alignment.CenterStart,
                    ) {
                        if (value.isEmpty() && !placeholder.isNullOrBlank()) {
                            Text(
                                text = placeholder,
                                style = MaterialTheme.typography.bodyMedium,
                                color = colors.textMuted,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        innerTextField()
                    }

                    if (trailingIcon != null) {
                        Spacer(Modifier.width(6.dp))
                        Box(contentAlignment = Alignment.Center) {
                            trailingIcon()
                        }
                    }
                }
            },
        )
    }
}

@Suppress("DEPRECATION")
@Composable
fun DesktopLegalAgreementText(
    onOpenTerms: () -> Unit,
    onOpenPrivacy: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    val prefix = desktopString("vpn_disclosure_legal_prefix")
    val terms = desktopString("legal_terms_of_use")
    val conj = desktopString("vpn_disclosure_legal_conjunction")
    val privacy = desktopString("legal_privacy_policy")
    val suffix = desktopString("vpn_disclosure_legal_suffix")

    val annotated = buildAnnotatedString {
        withStyle(SpanStyle(color = colors.textMuted)) { append(prefix) }
        pushStringAnnotation(tag = "TERMS", annotation = "terms")
        withStyle(
            SpanStyle(
                color = colors.textPrimary,
                fontWeight = FontWeight.SemiBold,
                textDecoration = TextDecoration.Underline,
            ),
        ) { append(terms) }
        pop()
        withStyle(SpanStyle(color = colors.textMuted)) { append(conj) }
        pushStringAnnotation(tag = "PRIVACY", annotation = "privacy")
        withStyle(
            SpanStyle(
                color = colors.textPrimary,
                fontWeight = FontWeight.SemiBold,
                textDecoration = TextDecoration.Underline,
            ),
        ) { append(privacy) }
        pop()
        withStyle(SpanStyle(color = colors.textMuted)) { append(suffix) }
    }

    ClickableText(
        text = annotated,
        style = MaterialTheme.typography.bodySmall,
        modifier = modifier,
        onClick = { offset ->
            annotated.getStringAnnotations(offset, offset).firstOrNull()?.let { ann ->
                when (ann.tag) {
                    "TERMS" -> onOpenTerms()
                    "PRIVACY" -> onOpenPrivacy()
                }
            }
        },
    )
}
