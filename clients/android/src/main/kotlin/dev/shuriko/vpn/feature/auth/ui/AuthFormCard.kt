package dev.shuriko.vpn.feature.auth.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.PersonOutline
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.ui.components.GoogleSignInButton
import dev.shuriko.vpn.core.ui.components.ShurikoCompactTextField
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme

@Composable
internal fun AuthFormCard(
    email: String,
    password: String,
    isLoading: Boolean,
    isGoogleLoading: Boolean,
    isGuestLoading: Boolean,
    errorMessage: String?,
    onEmailChange: (String) -> Unit,
    onPasswordChange: (String) -> Unit,
    onSubmit: () -> Unit,
    onContinueWithGoogle: () -> Unit,
    onContinueAsGuest: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val focusManager = LocalFocusManager.current
    var passwordVisible by rememberSaveable { mutableStateOf(false) }
    val anyLoading = isLoading || isGoogleLoading || isGuestLoading

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.large)
            .background(colors.glassSurface)
            .border(
                width = dimens.hairlineBorder,
                color = colors.cardHighlight,
                shape = MaterialTheme.shapes.large,
            )
            .padding(dimens.cardPadding),
    ) {
        Text(
            text = stringResource(R.string.auth_card_title),
            style = MaterialTheme.typography.titleLarge,
            color = colors.textPrimary,
        )

        Spacer(Modifier.height(dimens.xxs))

        Text(
            text = stringResource(R.string.auth_card_subtitle),
            style = MaterialTheme.typography.bodySmall,
            color = colors.textMuted,
        )

        Spacer(Modifier.height(dimens.xl))

        AnimatedVisibility(visible = !errorMessage.isNullOrBlank()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = dimens.lg)
                    .clip(MaterialTheme.shapes.small)
                    .background(colors.crimsonContainer)
                    .padding(
                        horizontal = dimens.cardPaddingCompact,
                        vertical = dimens.sm,
                    )
                    .testTag("auth_error_banner"),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(
                    imageVector = Icons.Outlined.ErrorOutline,
                    contentDescription = null,
                    tint = colors.onCrimsonContainer,
                    modifier = Modifier.size(dimens.inlineIconMedium),
                )
                Spacer(Modifier.width(dimens.sm))
                Text(
                    text = errorMessage.orEmpty(),
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.onCrimsonContainer,
                )
            }
        }

        ShurikoCompactTextField(
            value = email,
            onValueChange = onEmailChange,
            label = stringResource(R.string.auth_email_label),
            placeholder = stringResource(R.string.auth_email_placeholder),
            inputTestTag = "email_input",
            enabled = !anyLoading,
            keyboardOptions = KeyboardOptions(
                keyboardType = KeyboardType.Email,
                imeAction = ImeAction.Next,
            ),
        )

        Spacer(Modifier.height(dimens.lg))

        ShurikoCompactTextField(
            value = password,
            onValueChange = onPasswordChange,
            label = stringResource(R.string.auth_password_label),
            placeholder = stringResource(R.string.auth_password_placeholder),
            inputTestTag = "password_input",
            enabled = !anyLoading,
            visualTransformation = if (passwordVisible) {
                VisualTransformation.None
            } else {
                PasswordVisualTransformation()
            },
            keyboardOptions = KeyboardOptions(
                keyboardType = KeyboardType.Password,
                imeAction = ImeAction.Done,
            ),
            keyboardActions = KeyboardActions(
                onDone = {
                    focusManager.clearFocus()
                    if (!anyLoading) onSubmit()
                },
            ),
            trailingContent = {
                val toggleDesc = if (passwordVisible) {
                    stringResource(R.string.auth_hide_password)
                } else {
                    stringResource(R.string.auth_show_password)
                }
                Box(
                    modifier = Modifier
                        .size(26.dp)
                        .clip(MaterialTheme.shapes.extraSmall)
                        .clickable(
                            role = Role.Button,
                            onClickLabel = toggleDesc,
                            onClick = { passwordVisible = !passwordVisible },
                        )
                        .testTag("toggle_password_visibility"),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = if (passwordVisible) {
                            Icons.Filled.VisibilityOff
                        } else {
                            Icons.Filled.Visibility
                        },
                        contentDescription = toggleDesc,
                        tint = colors.textMuted,
                        modifier = Modifier.size(dimens.inlineIconMedium),
                    )
                }
            },
        )

        Spacer(Modifier.height(dimens.xl))

        Button(
            onClick = {
                focusManager.clearFocus()
                onSubmit()
            },
            enabled = !anyLoading,
            shape = MaterialTheme.shapes.medium,
            contentPadding = PaddingValues(
                horizontal = dimens.compactPrimaryButtonHorizontalPadding,
                vertical = dimens.compactPrimaryButtonVerticalPadding,
            ),
            colors = ButtonDefaults.buttonColors(
                containerColor = colors.crimson,
                contentColor = Color.White,
                disabledContainerColor = colors.surfaceHigh,
                disabledContentColor = colors.textMuted,
            ),
            modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minWidth = 1.dp, minHeight = dimens.compactPrimaryButtonHeight)
                .height(dimens.compactPrimaryButtonHeight)
                .testTag("auth_submit_button"),
        ) {
            if (isLoading) {
                CircularProgressIndicator(
                    color = Color.White,
                    strokeWidth = dimens.activeBorder,
                    modifier = Modifier.size(dimens.inlineIconSmall),
                )
                Spacer(Modifier.width(dimens.sm))
                Text(
                    text = stringResource(R.string.auth_submitting_button),
                    style = MaterialTheme.typography.titleSmall,
                )
            } else {
                Text(
                    text = stringResource(R.string.auth_submit_button),
                    style = MaterialTheme.typography.titleSmall,
                )
            }
        }

        Spacer(Modifier.height(dimens.md))

        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(dimens.md),
        ) {
            Box(
                modifier = Modifier
                    .weight(1f)
                    .height(dimens.dividerHeight)
                    .background(colors.borderSubtle),
            )
            Text(
                text = stringResource(R.string.auth_or_divider),
                style = MaterialTheme.typography.labelSmall,
                color = colors.textMuted,
            )
            Box(
                modifier = Modifier
                    .weight(1f)
                    .height(dimens.dividerHeight)
                    .background(colors.borderSubtle),
            )
        }

        Spacer(Modifier.height(dimens.md))

        GoogleSignInButton(
            text = stringResource(R.string.auth_google_button),
            loadingText = stringResource(R.string.auth_google_submitting_button),
            loading = isGoogleLoading,
            enabled = !anyLoading,
            onClick = {
                focusManager.clearFocus()
                onContinueWithGoogle()
            },
            testTag = "google_login_button",
        )

        Spacer(Modifier.height(dimens.sm))

        OutlinedButton(
            onClick = {
                focusManager.clearFocus()
                onContinueAsGuest()
            },
            enabled = !anyLoading,
            shape = MaterialTheme.shapes.medium,
            contentPadding = PaddingValues(
                horizontal = dimens.compactPrimaryButtonHorizontalPadding,
                vertical = dimens.compactPrimaryButtonVerticalPadding,
            ),
            border = BorderStroke(dimens.hairlineBorder, colors.cardHighlight),
            colors = ButtonDefaults.outlinedButtonColors(
                containerColor = colors.surfaceLow.copy(alpha = 0.5f),
                contentColor = colors.textPrimary,
                disabledContentColor = colors.textMuted,
            ),
            modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minWidth = 1.dp, minHeight = dimens.compactPrimaryButtonHeight)
                .height(dimens.compactPrimaryButtonHeight)
                .testTag("guest_login_button"),
        ) {
            if (isGuestLoading) {
                CircularProgressIndicator(
                    color = colors.crimson,
                    strokeWidth = dimens.activeBorder,
                    modifier = Modifier.size(dimens.inlineIconSmall),
                )
                Spacer(Modifier.width(dimens.sm))
                Text(
                    text = stringResource(R.string.auth_guest_submitting_button),
                    style = MaterialTheme.typography.titleSmall,
                )
            } else {
                Icon(
                    imageVector = Icons.Outlined.PersonOutline,
                    contentDescription = null,
                    tint = colors.textSecondary,
                    modifier = Modifier.size(dimens.inlineIconMedium),
                )
                Spacer(Modifier.width(dimens.sm))
                Text(
                    text = stringResource(R.string.auth_guest_button),
                    style = MaterialTheme.typography.titleSmall,
                )
            }
        }
    }
}
