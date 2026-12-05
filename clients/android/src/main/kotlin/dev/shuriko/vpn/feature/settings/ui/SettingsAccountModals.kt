package dev.shuriko.vpn.feature.settings.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.PasswordVisualTransformation
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.ui.components.GoogleSignInButton
import dev.shuriko.vpn.core.ui.components.ShurikoAnimatedModal
import dev.shuriko.vpn.core.ui.components.ShurikoCompactTextField
import dev.shuriko.vpn.core.ui.components.ShurikoConfirmModal
import dev.shuriko.vpn.core.ui.components.ShurikoModalActionButton
import dev.shuriko.vpn.core.ui.components.ShurikoModalButtonStyle
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme

@Composable
internal fun SettingsAccountModals(
    isGuest: Boolean,
    hasPassword: Boolean,
    googleLinked: Boolean,
    showResetConfirm: Boolean,
    showLogoutConfirm: Boolean,
    showDeleteStep1Confirm: Boolean,
    deleteDialogVisible: Boolean,
    deletePassword: String,
    deleteLoading: Boolean,
    deleteError: String?,
    onConfirmReset: () -> Unit,
    onDismissReset: () -> Unit,
    onConfirmLogout: () -> Unit,
    onDismissLogout: () -> Unit,
    onConfirmDeleteStep1: () -> Unit,
    onDismissDeleteStep1: () -> Unit,
    onDismissDeleteDialog: () -> Unit,
    onDeletePasswordChange: (String) -> Unit,
    onConfirmDeleteAccount: () -> Unit,
    onConfirmDeleteAccountWithGoogle: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val useGoogleReauthForDelete = !hasPassword && googleLinked

    // 1. Reset Settings Confirmation Modal
    ShurikoConfirmModal(
        visible = showResetConfirm,
        title = stringResource(R.string.settings_reset_modal_title),
        message = stringResource(R.string.settings_reset_modal_message),
        confirmText = stringResource(R.string.settings_reset_confirm),
        dismissText = stringResource(R.string.common_cancel),
        onConfirm = onConfirmReset,
        onDismiss = onDismissReset,
        confirmTestTag = "reset_settings_confirm_button",
        dismissTestTag = "reset_settings_cancel_button",
    )

    // 2. Sign Out Confirmation Modal
    ShurikoConfirmModal(
        visible = showLogoutConfirm,
        title = if (isGuest) stringResource(R.string.settings_logout_guest_title) else stringResource(R.string.settings_logout_user_title),
        message = if (isGuest) {
            stringResource(R.string.settings_logout_guest_message)
        } else {
            stringResource(R.string.settings_logout_user_message)
        },
        confirmText = if (isGuest) stringResource(R.string.settings_logout_guest_confirm) else stringResource(R.string.settings_logout_user_confirm),
        dismissText = stringResource(R.string.common_cancel),
        onConfirm = onConfirmLogout,
        onDismiss = onDismissLogout,
        confirmTestTag = "logout_confirm_button",
        dismissTestTag = "logout_cancel_button",
    )

    // 3a. Delete Account Permanently — Confirmation Step 1 (Initial Warning)
    ShurikoConfirmModal(
        visible = showDeleteStep1Confirm,
        title = if (isGuest) stringResource(R.string.settings_delete_guest_title) else stringResource(R.string.settings_delete_user_title),
        message = if (isGuest) {
            stringResource(R.string.settings_delete_guest_message)
        } else {
            stringResource(R.string.settings_delete_user_message)
        },
        confirmText = if (isGuest) stringResource(R.string.settings_delete_forever) else stringResource(R.string.settings_yes_continue),
        dismissText = stringResource(R.string.common_cancel),
        onConfirm = onConfirmDeleteStep1,
        onDismiss = onDismissDeleteStep1,
        confirmTestTag = "delete_step1_confirm_button",
        dismissTestTag = "delete_step1_cancel_button",
    )

    // 3b. Delete Account Permanently — Confirmation Step 2 (Password or Google Re-Confirmation)
    ShurikoAnimatedModal(
        visible = deleteDialogVisible,
        onDismissRequest = { if (!deleteLoading) onDismissDeleteDialog() },
        dismissOnBackPress = !deleteLoading,
        dismissOnClickOutside = !deleteLoading,
        title = stringResource(R.string.settings_delete_step2_title),
        content = {
            Text(
                text = if (useGoogleReauthForDelete) {
                    stringResource(R.string.settings_delete_step2_google_message)
                } else {
                    stringResource(R.string.settings_delete_step2_message)
                },
                style = MaterialTheme.typography.bodyMedium,
                color = colors.textSecondary,
            )
            Spacer(Modifier.height(dimens.xl))
            if (!deleteError.isNullOrBlank()) {
                Text(
                    text = deleteError,
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.crimsonBright,
                    modifier = Modifier.padding(bottom = dimens.md),
                )
            }
            if (useGoogleReauthForDelete) {
                GoogleSignInButton(
                    text = stringResource(R.string.settings_delete_verify_google_button),
                    loadingText = stringResource(R.string.settings_delete_verifying_google_button),
                    loading = deleteLoading,
                    enabled = !deleteLoading,
                    onClick = onConfirmDeleteAccountWithGoogle,
                    testTag = "confirm_delete_google_button",
                )
            } else {
                ShurikoCompactTextField(
                    value = deletePassword,
                    onValueChange = onDeletePasswordChange,
                    label = stringResource(R.string.settings_confirm_password_label),
                    placeholder = stringResource(R.string.settings_confirm_password_placeholder),
                    inputTestTag = "delete_password_input",
                    enabled = !deleteLoading,
                    visualTransformation = PasswordVisualTransformation(),
                )
            }
        },
        actionsArrangement = Arrangement.spacedBy(dimens.sm, Alignment.End),
        actions = {
            ShurikoModalActionButton(
                text = stringResource(R.string.common_cancel),
                onClick = onDismissDeleteDialog,
                style = ShurikoModalButtonStyle.OUTLINED,
                enabled = !deleteLoading,
            )
            if (!useGoogleReauthForDelete) {
                ShurikoModalActionButton(
                    text = stringResource(R.string.settings_delete_forever),
                    onClick = onConfirmDeleteAccount,
                    style = ShurikoModalButtonStyle.PRIMARY,
                    enabled = !deleteLoading && deletePassword.isNotBlank(),
                    loading = deleteLoading,
                    modifier = Modifier.testTag("confirm_delete_account_button"),
                )
            }
        },
    )
}
