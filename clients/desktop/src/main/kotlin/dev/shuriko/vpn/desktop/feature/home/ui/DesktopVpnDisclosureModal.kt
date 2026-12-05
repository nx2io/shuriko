package dev.shuriko.vpn.desktop.feature.home.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.ui.components.DesktopAnimatedModal
import dev.shuriko.vpn.desktop.core.ui.components.DesktopLegalAgreementText
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopActionButton
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopButtonTier
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens

/**
 * Prominent Zero-Log & WireGuard® disclosure shown prior to first VPN connection.
 */
@Composable
fun DesktopVpnDisclosureModal(
    visible: Boolean,
    onAccept: () -> Unit,
    onDecline: () -> Unit,
    onOpenTerms: () -> Unit,
    onOpenPrivacy: () -> Unit,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    DesktopAnimatedModal(
        visible = visible,
        onDismissRequest = onDecline,
        maxWidth = 440.dp,
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(38.dp)
                    .clip(CircleShape)
                    .background(colors.crimsonContainer),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Outlined.Shield,
                    contentDescription = null,
                    tint = colors.crimsonBright,
                    modifier = Modifier.size(20.dp),
                )
            }
            Text(
                text = desktopString("vpn_disclosure_title"),
                style = MaterialTheme.typography.headlineMedium,
                color = colors.textPrimary,
                modifier = Modifier.weight(1f),
            )
        }
        Spacer(Modifier.height(12.dp))
        Text(
            text = "Shuriko VPN configures a local WireGuard® tunnel interface to encrypt your traffic. Exit nodes verify unlinkable blind tokens, hold active peer entries only in RAM until session expiry, and never log browsing activity or sell user data.",
            style = MaterialTheme.typography.bodyMedium,
            color = colors.textSecondary,
        )
        Spacer(Modifier.height(12.dp))
        DesktopLegalAgreementText(onOpenTerms = onOpenTerms, onOpenPrivacy = onOpenPrivacy)
        Spacer(Modifier.height(20.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            DesktopActionButton(
                text = desktopString("vpn_disclosure_decline"),
                tier = DesktopButtonTier.SECONDARY_OUTLINED,
                onClick = onDecline,
                fillWidth = false,
                modifier = Modifier.weight(1f),
                testTag = "vpn_disclosure_decline_button",
            )
            DesktopActionButton(
                text = desktopString("vpn_disclosure_accept"),
                tier = DesktopButtonTier.PRIMARY,
                onClick = onAccept,
                fillWidth = false,
                modifier = Modifier.weight(1f),
                testTag = "vpn_disclosure_accept_button",
            )
        }
    }
}
