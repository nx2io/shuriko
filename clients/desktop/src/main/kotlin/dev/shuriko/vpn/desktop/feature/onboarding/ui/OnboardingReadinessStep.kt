package dev.shuriko.vpn.desktop.feature.onboarding.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.outlined.GppGood
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.connect.TargetOs
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopActionButton
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopButtonTier
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens

@Composable
internal fun OnboardingDesktopReadinessStep(
    wireGuardInstalled: Boolean,
    wireGuardInstalling: Boolean,
    wireGuardInstallMessage: String?,
    wireGuardInstallError: Boolean,
    hostOs: TargetOs,
    onInstallWireGuard: () -> Unit,
    onRecheck: () -> Unit,
    onContinue: () -> Unit,
    onSkip: () -> Unit,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    val engineCommand = when (hostOs) {
        TargetOs.WINDOWS -> "wireguard.exe / wg.exe (winget, Chocolatey, or official installer)"
        TargetOs.MACOS -> "wg-quick (Homebrew wireguard-tools)"
        else -> "wg-quick / pkexec (wireguard-tools)"
    }

    Text(
        text = desktopString("onboarding_perm_vpn_title"),
        style = MaterialTheme.typography.headlineLarge,
        color = colors.textPrimary,
        textAlign = TextAlign.Center,
    )
    Spacer(Modifier.height(8.dp))
    Text(
        text = desktopString("onboarding_perm_vpn_desc"),
        style = MaterialTheme.typography.bodyMedium,
        color = colors.textSecondary,
        textAlign = TextAlign.Center,
    )
    Spacer(Modifier.height(20.dp))

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.large)
            .background(colors.surface)
            .border(
                width = 1.dp,
                color = if (wireGuardInstalled) colors.emerald.copy(alpha = 0.55f) else colors.amber.copy(alpha = 0.55f),
                shape = MaterialTheme.shapes.large,
            )
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Icon(
                    imageVector = if (wireGuardInstalled) Icons.Filled.CheckCircle else Icons.Outlined.GppGood,
                    contentDescription = null,
                    tint = if (wireGuardInstalled) colors.emerald else colors.amber,
                    modifier = Modifier.size(22.dp),
                )
                Text(
                    text = "WireGuard® CLI Engine",
                    style = MaterialTheme.typography.titleMedium,
                    color = colors.textPrimary,
                )
            }
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(999.dp))
                    .background(if (wireGuardInstalled) colors.emeraldContainer else colors.amberContainer)
                    .padding(horizontal = 8.dp, vertical = 3.dp),
            ) {
                Text(
                    text = if (wireGuardInstalled) desktopString("onboarding_perm_status_granted") else "Required to tunnel",
                    style = MaterialTheme.typography.labelSmall,
                    color = if (wireGuardInstalled) colors.emerald else colors.amber,
                )
            }
        }
        Text(
            text = "Detected driver target: $engineCommand. Ephemeral interface configs are created with 0600 permissions and shredded on disconnect.",
            style = MaterialTheme.typography.bodySmall,
            color = colors.textMuted,
        )
        if (!wireGuardInstallMessage.isNullOrBlank()) {
            Text(
                text = wireGuardInstallMessage,
                style = MaterialTheme.typography.bodySmall,
                color = when {
                    wireGuardInstalling -> colors.textSecondary
                    wireGuardInstallError -> colors.crimson
                    else -> colors.emerald
                },
            )
        }
        if (!wireGuardInstalled) {
            DesktopActionButton(
                text = if (wireGuardInstalling) "Installing WireGuard…" else "Install WireGuard Automatically",
                tier = DesktopButtonTier.PRIMARY,
                leadingIcon = Icons.Filled.Download,
                loading = wireGuardInstalling,
                enabled = !wireGuardInstalling,
                onClick = onInstallWireGuard,
                testTag = "onboarding_install_wg_button",
            )
        }
        DesktopActionButton(
            text = "Re-check WireGuard Engine",
            tier = DesktopButtonTier.SECONDARY_OUTLINED,
            leadingIcon = Icons.Filled.Refresh,
            enabled = !wireGuardInstalling,
            onClick = onRecheck,
            testTag = "onboarding_recheck_wg_button",
        )
    }

    Spacer(Modifier.height(14.dp))

    OnboardingTrustCard(
        icon = Icons.Outlined.Shield,
        title = "System Tray & Background Protection",
        body = "Closing the main Shuriko VPN window minimizes to the system tray so your encrypted tunnel stays active until you explicitly disconnect or quit.",
    )

    Spacer(Modifier.height(24.dp))

    DesktopActionButton(
        text = desktopString("onboarding_perm_continue"),
        tier = DesktopButtonTier.HERO_PRIMARY,
        onClick = onContinue,
        testTag = "onboarding_perms_continue_button",
    )
    Spacer(Modifier.height(6.dp))
    DesktopActionButton(
        text = desktopString("onboarding_perm_skip"),
        tier = DesktopButtonTier.QUIET_TEXT,
        onClick = onSkip,
        testTag = "onboarding_perms_skip_button",
    )
}
