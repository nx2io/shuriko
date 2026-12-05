package dev.shuriko.vpn.desktop.feature.settings.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ExitToApp
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.desktop.app.model.DesktopAppUiState
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopActionButton
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopButtonTier
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens

@Composable
internal fun DesktopSettingsAccountSection(
    uiState: DesktopAppUiState,
    isPaid: Boolean,
    onOpenPro: () -> Unit,
    onPromptUpgradeGuest: () -> Unit,
    onRequestLogout: () -> Unit,
    onRequestDeleteAccount: () -> Unit,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    SettingsSectionLabel(desktopString("section_account_access"))
    SettingsCard {
        // Account identity header
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column(Modifier.weight(1f)) {
                Text(
                    text = if (uiState.isGuest) desktopString("settings_guest_badge") else uiState.email.ifBlank { desktopString("settings_guest_badge") },
                    style = MaterialTheme.typography.titleMedium,
                    color = colors.textPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = if (isPaid) desktopString("settings_plan_pro_value") else desktopString("settings_plan_free_value"),
                    style = MaterialTheme.typography.bodySmall,
                    color = if (isPaid) colors.emerald else colors.textMuted,
                )
            }
            if (uiState.isGuest) {
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(colors.amberContainer)
                        .padding(horizontal = 8.dp, vertical = 3.dp),
                ) {
                    Text(
                        text = desktopString("settings_guest_badge"),
                        style = MaterialTheme.typography.labelSmall,
                        color = colors.amber,
                    )
                }
            }
        }

        SettingsDivider()

        ActionSettingRow(
            title = desktopString("settings_plan_title"),
            value = if (isPaid) desktopString("settings_plan_pro_value") else desktopString("settings_plan_free_value"),
            description = if (isPaid) desktopString("settings_plan_pro_desc") else desktopString("settings_plan_free_desc"),
            onClick = onOpenPro,
            testTag = "settings_plan_row",
        )

        if (uiState.isGuest) {
            SettingsDivider()
            Box(Modifier.padding(horizontal = 16.dp, vertical = 12.dp)) {
                DesktopActionButton(
                    text = desktopString("settings_upgrade_account_button"),
                    tier = DesktopButtonTier.PRIMARY,
                    onClick = onPromptUpgradeGuest,
                    testTag = "settings_upgrade_guest_button",
                )
            }
        }

        SettingsDivider()

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = 52.dp)
                .clickable(role = Role.Button, onClick = onRequestLogout)
                .padding(horizontal = 16.dp, vertical = 12.dp)
                .testTag("settings_logout_row"),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Icon(
                imageVector = Icons.AutoMirrored.Filled.ExitToApp,
                contentDescription = null,
                tint = colors.textPrimary,
                modifier = Modifier.size(20.dp),
            )
            Text(
                text = if (uiState.isGuest) desktopString("settings_end_guest_session") else desktopString("settings_sign_out_device"),
                style = MaterialTheme.typography.titleSmall,
                color = colors.textPrimary,
            )
        }

        SettingsDivider()

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = 52.dp)
                .clickable(role = Role.Button, onClick = onRequestDeleteAccount)
                .padding(horizontal = 16.dp, vertical = 12.dp)
                .testTag("settings_delete_account_row"),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Icon(
                imageVector = Icons.Outlined.DeleteOutline,
                contentDescription = null,
                tint = colors.crimsonBright,
                modifier = Modifier.size(20.dp),
            )
            Text(
                text = if (uiState.isGuest) desktopString("settings_delete_guest_data") else desktopString("settings_delete_account"),
                style = MaterialTheme.typography.titleSmall,
                color = colors.crimsonBright,
            )
        }
    }
}
