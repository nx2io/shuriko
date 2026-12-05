package dev.shuriko.vpn.core.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme

/**
 * Shared modal for converting a Guest session into a permanent Shuriko account
 * using either Google Sign-In or an email and password.
 * Used by both ProScreen and SettingsScreen.
 */
@Composable
fun UpgradeGuestModal(
    visible: Boolean,
    title: String,
    message: String,
    email: String,
    password: String,
    loading: Boolean,
    error: String?,
    onEmailChange: (String) -> Unit,
    onPasswordChange: (String) -> Unit,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
    googleLoading: Boolean = false,
    onConfirmWithGoogle: () -> Unit = {},
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val anyLoading = loading || googleLoading

    ShurikoAnimatedModal(
        visible = visible,
        onDismissRequest = { if (!anyLoading) onDismiss() },
        dismissOnBackPress = !anyLoading,
        dismissOnClickOutside = !anyLoading,
        title = title,
        content = {
            Text(
                text = message,
                style = MaterialTheme.typography.bodyMedium,
                color = colors.textSecondary,
            )
            Spacer(Modifier.height(dimens.lg))
            if (!error.isNullOrBlank()) {
                Text(
                    text = error,
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.crimsonBright,
                    modifier = Modifier.padding(bottom = dimens.md),
                )
            }
            GoogleSignInButton(
                text = stringResource(R.string.auth_google_button),
                loadingText = stringResource(R.string.auth_google_submitting_button),
                loading = googleLoading,
                enabled = !anyLoading,
                onClick = onConfirmWithGoogle,
                testTag = "upgrade_google_button",
            )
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
                    text = stringResource(R.string.settings_upgrade_or_email_divider),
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
            ShurikoCompactTextField(
                value = email,
                onValueChange = onEmailChange,
                label = stringResource(R.string.auth_email_label),
                placeholder = stringResource(R.string.auth_email_placeholder),
                inputTestTag = "upgrade_email_input",
                enabled = !anyLoading,
                keyboardOptions = KeyboardOptions(
                    keyboardType = KeyboardType.Email,
                    imeAction = ImeAction.Next,
                ),
            )
            Spacer(Modifier.height(dimens.md))
            ShurikoCompactTextField(
                value = password,
                onValueChange = onPasswordChange,
                label = stringResource(R.string.auth_password_label),
                placeholder = stringResource(R.string.auth_password_placeholder),
                inputTestTag = "upgrade_password_input",
                enabled = !anyLoading,
                visualTransformation = PasswordVisualTransformation(),
                keyboardOptions = KeyboardOptions(
                    keyboardType = KeyboardType.Password,
                    imeAction = ImeAction.Done,
                ),
            )
        },
        actionsArrangement = Arrangement.spacedBy(dimens.sm, Alignment.End),
        actions = {
            ShurikoModalActionButton(
                text = stringResource(R.string.common_cancel),
                onClick = onDismiss,
                style = ShurikoModalButtonStyle.OUTLINED,
                enabled = !anyLoading,
            )
            ShurikoModalActionButton(
                text = stringResource(R.string.settings_save_account),
                onClick = onConfirm,
                style = ShurikoModalButtonStyle.PRIMARY,
                enabled = !anyLoading && email.isNotBlank() && password.isNotBlank(),
                loading = loading,
                modifier = Modifier.testTag("confirm_upgrade_account_button"),
            )
        },
    )
}
