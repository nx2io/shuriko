package dev.shuriko.vpn.desktop.feature.pro.ui

import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.ui.components.DesktopAnimatedModal
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopActionButton
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopButtonTier
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens

@Composable
internal fun DesktopPrivateBillingModal(
    visible: Boolean,
    onDismiss: () -> Unit,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    DesktopAnimatedModal(
        visible = visible,
        onDismissRequest = onDismiss,
    ) {
        Text(
            text = desktopString("pro_private_billing_modal_title"),
            style = MaterialTheme.typography.headlineMedium,
            color = colors.textPrimary,
        )
        Spacer(Modifier.height(10.dp))
        Text(
            text = desktopString("pro_private_billing_modal_summary"),
            style = MaterialTheme.typography.bodyMedium,
            color = colors.textSecondary,
        )
        Spacer(Modifier.height(14.dp))
        Text(
            text = desktopString("pro_private_billing_modal_tech_title"),
            style = MaterialTheme.typography.titleSmall,
            color = colors.textPrimary,
        )
        Spacer(Modifier.height(6.dp))
        Text(
            text = "RevenueCat Web Billing only ever receives an opaque random billing account UUID—never your Shuriko account email or VPN traffic. To connect, your device exchanges RSAPBSSA-SHA384-PSS blind signatures for unblinded RSA-PSS access tokens, so VPN exit nodes verify your access without ever knowing who you are.",
            style = MaterialTheme.typography.bodySmall,
            color = colors.textMuted,
        )
        Spacer(Modifier.height(18.dp))
        DesktopActionButton(
            text = desktopString("common_done"),
            tier = DesktopButtonTier.PRIMARY,
            onClick = onDismiss,
            testTag = "pro_private_billing_done_button",
        )
    }
}
