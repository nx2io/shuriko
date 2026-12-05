package dev.shuriko.vpn.desktop.feature.auth.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.desktop.app.model.DesktopGoogleBrowserState
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.i18n.desktopStringOrLiteral
import dev.shuriko.vpn.desktop.core.ui.components.DesktopAnimatedModal
import dev.shuriko.vpn.desktop.core.ui.components.DesktopStatusWarningBanner
import dev.shuriko.vpn.desktop.core.ui.components.DesktopTextField
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopActionButton
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopButtonTier
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens

/**
 * Upgrade Guest Account modal binding either a Google account (via system browser)
 * or an email + password to the active guest session.
 */
@Composable
fun DesktopUpgradeGuestModal(
    visible: Boolean,
    loading: Boolean,
    googleBrowserState: DesktopGoogleBrowserState?,
    errorKeyOrMessage: String?,
    onSubmit: (String, String) -> Unit,
    onContinueWithGoogle: () -> Unit,
    onCopyGoogleAuthLink: () -> Boolean,
    onCancelGoogleAuth: () -> Unit,
    onDismiss: () -> Unit,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    val googleActive = googleBrowserState != null
    val anyLoading = loading || googleActive
    val dismissAllowed = !loading && googleBrowserState?.finalizing != true

    DesktopAnimatedModal(
        visible = visible,
        onDismissRequest = { if (dismissAllowed) onDismiss() },
        maxWidth = 440.dp,
    ) {
        Text(
            text = desktopString("settings_upgrade_modal_title"),
            style = MaterialTheme.typography.headlineMedium,
            color = colors.textPrimary,
        )
        Spacer(Modifier.height(8.dp))
        Text(
            text = desktopString("settings_upgrade_modal_message"),
            style = MaterialTheme.typography.bodyMedium,
            color = colors.textSecondary,
        )
        Spacer(Modifier.height(14.dp))

        DesktopGoogleSignInButton(
            text = desktopString("auth_google_button"),
            loadingText = desktopString("auth_google_submitting_button"),
            loading = googleActive,
            enabled = !anyLoading,
            onClick = onContinueWithGoogle,
            testTag = "upgrade_guest_google_button",
        )

        DesktopGoogleBrowserWaitingBanner(
            browserState = googleBrowserState,
            onCopyLink = onCopyGoogleAuthLink,
            onCancel = onCancelGoogleAuth,
            modifier = Modifier.padding(top = 10.dp),
        )

        Spacer(Modifier.height(14.dp))

        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(Modifier.weight(1f).height(1.dp).background(colors.borderSubtle))
            Text(
                text = desktopString("settings_upgrade_or_email_divider"),
                style = MaterialTheme.typography.labelSmall,
                color = colors.textMuted,
            )
            Box(Modifier.weight(1f).height(1.dp).background(colors.borderSubtle))
        }

        Spacer(Modifier.height(14.dp))

        DesktopTextField(
            value = email,
            onValueChange = { email = it },
            label = desktopString("auth_email_label"),
            placeholder = desktopString("auth_email_placeholder"),
            enabled = !anyLoading,
            containerColor = Color.Transparent,
            inputTestTag = "upgrade_guest_email_input",
        )
        Spacer(Modifier.height(10.dp))
        DesktopTextField(
            value = password,
            onValueChange = { password = it },
            label = desktopString("auth_password_label"),
            placeholder = desktopString("auth_password_placeholder"),
            enabled = !anyLoading,
            visualTransformation = PasswordVisualTransformation(),
            containerColor = Color.Transparent,
            inputTestTag = "upgrade_guest_password_input",
        )
        if (!errorKeyOrMessage.isNullOrBlank()) {
            Spacer(Modifier.height(10.dp))
            DesktopStatusWarningBanner(
                message = desktopStringOrLiteral(errorKeyOrMessage),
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
                enabled = dismissAllowed,
                onClick = onDismiss,
                fillWidth = false,
                modifier = Modifier.weight(1f),
            )
            DesktopActionButton(
                text = desktopString("settings_save_account"),
                tier = DesktopButtonTier.PRIMARY,
                enabled = !anyLoading,
                loading = loading,
                onClick = { onSubmit(email, password) },
                fillWidth = false,
                modifier = Modifier.weight(1f),
                testTag = "upgrade_guest_submit_button",
            )
        }
    }
}
