package dev.shuriko.vpn.desktop.feature.settings.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.desktop.app.model.DesktopAppUiState
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.i18n.desktopStringOrLiteral
import dev.shuriko.vpn.desktop.core.ui.components.DesktopAnimatedModal
import dev.shuriko.vpn.desktop.core.ui.components.DesktopConfirmModal
import dev.shuriko.vpn.desktop.core.ui.components.DesktopStatusWarningBanner
import dev.shuriko.vpn.desktop.core.ui.components.DesktopTextField
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopActionButton
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopButtonTier
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens
import dev.shuriko.vpn.desktop.feature.auth.ui.DesktopGoogleBrowserWaitingBanner

@Composable
internal fun DesktopSettingsDialogs(
    uiState: DesktopAppUiState,
    showResetModal: Boolean,
    showLogoutModal: Boolean,
    showDeleteStep1Modal: Boolean,
    showDeleteStep2Modal: Boolean,
    deletePassword: String,
    onDeletePasswordChange: (String) -> Unit,
    onDismissReset: () -> Unit,
    onConfirmReset: () -> Unit,
    onDismissLogout: () -> Unit,
    onConfirmLogout: () -> Unit,
    onDismissDeleteStep1: () -> Unit,
    onConfirmDeleteStep1: () -> Unit,
    onDismissDeleteStep2: () -> Unit,
    onConfirmDeleteAccount: (String) -> Unit,
    onConfirmDeleteAccountWithGoogle: () -> Unit,
    onCopyGoogleAuthLink: () -> Boolean,
    onCancelGoogleAuth: () -> Unit,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    val deleteGoogleState = uiState.deleteGoogleState
    val useGoogleReauth = uiState.useGoogleReauthForDelete
    val deleteBusy = uiState.deleteAccountLoading || deleteGoogleState != null
    val deleteDismissAllowed = !uiState.deleteAccountLoading && deleteGoogleState?.finalizing != true

    DesktopConfirmModal(
        visible = showResetModal,
        title = desktopString("settings_reset_modal_title"),
        message = desktopString("settings_reset_modal_message"),
        confirmText = desktopString("settings_reset_confirm"),
        destructive = true,
        onConfirm = onConfirmReset,
        onDismiss = onDismissReset,
    )

    DesktopConfirmModal(
        visible = showLogoutModal,
        title = if (uiState.isGuest) desktopString("settings_logout_guest_title") else desktopString("settings_logout_user_title"),
        message = if (uiState.isGuest) desktopString("settings_logout_guest_message") else desktopString("settings_logout_user_message"),
        confirmText = if (uiState.isGuest) desktopString("settings_logout_guest_confirm") else desktopString("settings_logout_user_confirm"),
        destructive = true,
        onConfirm = onConfirmLogout,
        onDismiss = onDismissLogout,
    )

    DesktopConfirmModal(
        visible = showDeleteStep1Modal,
        title = if (uiState.isGuest) desktopString("settings_delete_guest_title") else desktopString("settings_delete_user_title"),
        message = if (uiState.isGuest) desktopString("settings_delete_guest_message") else desktopString("settings_delete_user_message"),
        confirmText = if (uiState.isGuest) desktopString("settings_delete_forever") else desktopString("settings_yes_continue"),
        destructive = true,
        onConfirm = onConfirmDeleteStep1,
        onDismiss = onDismissDeleteStep1,
    )

    DesktopAnimatedModal(
        visible = showDeleteStep2Modal,
        onDismissRequest = {
            if (deleteDismissAllowed) onDismissDeleteStep2()
        },
        maxWidth = 440.dp,
    ) {
        Text(
            text = desktopString("settings_delete_step2_title"),
            style = MaterialTheme.typography.headlineMedium,
            color = colors.textPrimary,
        )
        Spacer(Modifier.height(10.dp))
        Text(
            text = if (useGoogleReauth) {
                desktopString("settings_delete_step2_google_message")
            } else {
                desktopString("settings_delete_step2_message")
            },
            style = MaterialTheme.typography.bodyMedium,
            color = colors.textSecondary,
        )
        if (!useGoogleReauth) {
            Spacer(Modifier.height(14.dp))
            DesktopTextField(
                value = deletePassword,
                onValueChange = onDeletePasswordChange,
                label = desktopString("settings_confirm_password_label"),
                placeholder = desktopString("settings_confirm_password_placeholder"),
                enabled = !deleteBusy,
                visualTransformation = PasswordVisualTransformation(),
                containerColor = Color.Transparent,
                inputTestTag = "delete_account_password_input",
            )
        } else {
            DesktopGoogleBrowserWaitingBanner(
                browserState = deleteGoogleState,
                onCopyLink = onCopyGoogleAuthLink,
                onCancel = onCancelGoogleAuth,
                modifier = Modifier.padding(top = 14.dp),
            )
        }
        if (!uiState.deleteAccountError.isNullOrBlank()) {
            Spacer(Modifier.height(10.dp))
            DesktopStatusWarningBanner(
                message = desktopStringOrLiteral(uiState.deleteAccountError),
                isError = true,
            )
        }
        Spacer(Modifier.height(18.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            DesktopActionButton(
                text = desktopString("common_cancel"),
                tier = DesktopButtonTier.SECONDARY_OUTLINED,
                enabled = deleteDismissAllowed,
                onClick = onDismissDeleteStep2,
                fillWidth = false,
                modifier = Modifier.weight(1f),
            )
            if (useGoogleReauth) {
                DesktopActionButton(
                    text = if (deleteBusy) {
                        desktopString("settings_delete_verifying_google_button")
                    } else {
                        desktopString("settings_delete_verify_google_button")
                    },
                    tier = DesktopButtonTier.PRIMARY,
                    containerColorOverride = colors.crimsonBright,
                    enabled = !deleteBusy,
                    loading = deleteBusy,
                    onClick = onConfirmDeleteAccountWithGoogle,
                    fillWidth = false,
                    modifier = Modifier.weight(1.35f),
                    testTag = "delete_account_google_verify_button",
                )
            } else {
                DesktopActionButton(
                    text = desktopString("settings_delete_forever"),
                    tier = DesktopButtonTier.PRIMARY,
                    containerColorOverride = colors.crimsonBright,
                    enabled = !deleteBusy,
                    loading = uiState.deleteAccountLoading,
                    onClick = { onConfirmDeleteAccount(deletePassword) },
                    fillWidth = false,
                    modifier = Modifier.weight(1f),
                    testTag = "delete_account_final_confirm_button",
                )
            }
        }
    }
}
