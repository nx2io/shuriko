package dev.shuriko.vpn.feature.settings.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Logout
import androidx.compose.material.icons.outlined.BugReport
import androidx.compose.material.icons.outlined.DeleteForever
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Gavel
import androidx.compose.material.icons.outlined.Hub
import androidx.compose.material.icons.outlined.Key
import androidx.compose.material.icons.outlined.Lightbulb
import androidx.compose.material.icons.outlined.ManageAccounts
import androidx.compose.material.icons.outlined.AlternateEmail
import androidx.compose.material.icons.outlined.PrivacyTip
import androidx.compose.material.icons.outlined.SupportAgent
import androidx.compose.material.icons.outlined.Sync
import androidx.compose.material.icons.outlined.WarningAmber
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import dev.shuriko.vpn.BuildConfig
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.ui.components.ShurikoActionButton
import dev.shuriko.vpn.core.ui.components.ShurikoButtonStyle
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme

@Composable
internal fun SettingsAccountSection(
    isGuest: Boolean,
    showManageSubscription: Boolean,
    onManageSubscription: () -> Unit,
    onOpenUpgradeDialog: () -> Unit,
    onRequestLogout: () -> Unit,
    onRequestDeleteAccount: () -> Unit,
) {
    val dimens = ShurikoTheme.dimens
    val hasTopRows = showManageSubscription || isGuest

    SettingsSection {
        if (showManageSubscription) {
            SettingsOptionRow(
                icon = Icons.Outlined.ManageAccounts,
                title = stringResource(R.string.settings_manage_subscription_title),
                selectedValue = stringResource(R.string.settings_manage_subscription_value),
                description = stringResource(R.string.settings_manage_subscription_desc),
                testTag = "settings_manage_subscription_row",
                onClick = onManageSubscription,
            )
        }

        if (isGuest) {
            if (showManageSubscription) {
                SettingsDivider()
            }

            SettingsOptionRow(
                icon = Icons.Outlined.Sync,
                title = stringResource(R.string.settings_sync_account_title),
                selectedValue = stringResource(R.string.settings_sync_account_value),
                description = stringResource(R.string.settings_sync_account_desc),
                testTag = "settings_sync_account_row",
                onClick = onOpenUpgradeDialog,
            )
        }

        if (hasTopRows) {
            SettingsDivider()
        }

        if (isGuest) {
            ShurikoActionButton(
                text = stringResource(R.string.settings_upgrade_account_button),
                onClick = onOpenUpgradeDialog,
                style = ShurikoButtonStyle.PRIMARY,
                leadingIcon = Icons.Outlined.Key,
                modifier = Modifier
                    .padding(top = dimens.xl)
                    .settingsHorizontalInset()
                    .testTag("upgrade_guest_account_button"),
            )

            Spacer(Modifier.height(dimens.lg))
        }

        ShurikoActionButton(
            text = if (isGuest) {
                stringResource(R.string.settings_end_guest_session)
            } else {
                stringResource(R.string.settings_sign_out_device)
            },
            onClick = onRequestLogout,
            style = ShurikoButtonStyle.SECONDARY_OUTLINED,
            leadingIcon = Icons.AutoMirrored.Filled.Logout,
            modifier = Modifier
                .padding(top = if (isGuest) dimens.md else dimens.cardPadding)
                .settingsHorizontalInset()
                .testTag("logout_button"),
        )

        Spacer(Modifier.height(dimens.lg))

        ShurikoActionButton(
            text = if (isGuest) {
                stringResource(R.string.settings_delete_guest_data)
            } else {
                stringResource(R.string.settings_delete_account)
            },
            onClick = onRequestDeleteAccount,
            style = ShurikoButtonStyle.DESTRUCTIVE_OUTLINED,
            leadingIcon = Icons.Outlined.DeleteForever,
            modifier = Modifier
                .settingsHorizontalInset()
                .padding(bottom = dimens.cardPadding)
                .testTag("delete_account_button"),
        )
    }
}

@Composable
internal fun SettingsLegalSection(
    diagnosticsEnabled: Boolean,
    onDiagnosticsEnabledChange: (Boolean) -> Unit,
    onRequestDevTestCrash: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val uriHandler = LocalUriHandler.current
    val legalBaseUrl = BuildConfig.LEGAL_BASE_URL.trimEnd('/')

    SettingsSection {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = dimens.settingsRowMinHeight)
                .clickable(
                    role = Role.Switch,
                    onClickLabel = stringResource(R.string.settings_diagnostics_title),
                    onClick = { onDiagnosticsEnabledChange(!diagnosticsEnabled) },
                )
                .settingsRowPadding()
                .testTag("settings_diagnostics_row"),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            SettingsIconBadge(
                icon = Icons.Outlined.BugReport,
                tint = if (diagnosticsEnabled) colors.crimson else colors.textMuted,
                containerColor = if (diagnosticsEnabled) colors.crimsonContainer else colors.surfaceHigh,
            )
            Spacer(Modifier.width(dimens.lg))
            Column(Modifier.weight(1f)) {
                Text(
                    text = stringResource(R.string.settings_diagnostics_title),
                    style = MaterialTheme.typography.titleMedium,
                    color = colors.textPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(Modifier.height(dimens.xxs))
                Text(
                    text = stringResource(R.string.settings_diagnostics_desc),
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.textMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Spacer(Modifier.width(dimens.md))
            Switch(
                checked = diagnosticsEnabled,
                onCheckedChange = onDiagnosticsEnabledChange,
                modifier = Modifier
                    .scale(dimens.switchScale)
                    .testTag("settings_diagnostics_switch"),
                colors = SwitchDefaults.colors(
                    checkedThumbColor = Color.White,
                    checkedTrackColor = colors.crimson,
                    checkedBorderColor = colors.crimson,
                    uncheckedThumbColor = colors.textMuted,
                    uncheckedTrackColor = colors.surfaceHigh,
                    uncheckedBorderColor = colors.border,
                ),
            )
        }

        SettingsDivider()

        SettingsOptionRow(
            icon = Icons.Outlined.PrivacyTip,
            title = stringResource(R.string.legal_privacy_policy),
            selectedValue = stringResource(R.string.legal_open_action),
            description = stringResource(R.string.legal_privacy_policy_desc),
            testTag = "settings_privacy_policy_row",
            onClick = { runCatching { uriHandler.openUri("$legalBaseUrl/privacy") } },
        )

        SettingsDivider()

        SettingsOptionRow(
            icon = Icons.Outlined.Gavel,
            title = stringResource(R.string.legal_terms_of_use),
            selectedValue = stringResource(R.string.legal_open_action),
            description = stringResource(R.string.legal_terms_of_use_desc),
            testTag = "settings_terms_of_use_row",
            onClick = { runCatching { uriHandler.openUri("$legalBaseUrl/terms") } },
        )

        SettingsDivider()

        SettingsOptionRow(
            icon = Icons.Outlined.Description,
            title = stringResource(R.string.legal_data_safety),
            selectedValue = stringResource(R.string.legal_open_action),
            description = stringResource(R.string.legal_data_safety_desc),
            testTag = "settings_data_safety_row",
            onClick = { runCatching { uriHandler.openUri("$legalBaseUrl/data-safety") } },
        )

        SettingsDivider()

        SettingsOptionRow(
            icon = Icons.Outlined.Hub,
            title = stringResource(R.string.settings_github_title),
            selectedValue = stringResource(R.string.legal_open_action),
            description = stringResource(R.string.settings_github_desc),
            testTag = "settings_github_row",
            onClick = { runCatching { uriHandler.openUri("https://github.com/nx2io/shuriko") } },
        )

        SettingsDivider()

        SettingsOptionRow(
            icon = Icons.Outlined.AlternateEmail,
            title = stringResource(R.string.settings_x_title),
            selectedValue = stringResource(R.string.legal_open_action),
            description = stringResource(R.string.settings_x_desc),
            testTag = "settings_x_row",
            onClick = { runCatching { uriHandler.openUri("https://x.com/ShurikoVPN") } },
        )

        SettingsDivider()

        SettingsOptionRow(
            icon = Icons.Outlined.SupportAgent,
            title = stringResource(R.string.settings_contact_support_title),
            selectedValue = stringResource(R.string.legal_open_action),
            description = stringResource(R.string.settings_contact_support_desc),
            testTag = "settings_contact_support_row",
            onClick = { runCatching { uriHandler.openUri("mailto:support@shuriko.cc") } },
        )

        SettingsDivider()

        SettingsOptionRow(
            icon = Icons.Outlined.PrivacyTip,
            title = stringResource(R.string.settings_contact_privacy_title),
            selectedValue = stringResource(R.string.legal_open_action),
            description = stringResource(R.string.settings_contact_privacy_desc),
            testTag = "settings_contact_privacy_row",
            onClick = { runCatching { uriHandler.openUri("mailto:privacy@shuriko.cc") } },
        )

        SettingsDivider()

        SettingsOptionRow(
            icon = Icons.Outlined.BugReport,
            title = stringResource(R.string.settings_contact_bugs_title),
            selectedValue = stringResource(R.string.legal_open_action),
            description = stringResource(R.string.settings_contact_bugs_desc),
            testTag = "settings_contact_bugs_row",
            onClick = { runCatching { uriHandler.openUri("mailto:bugs@shuriko.cc") } },
        )

        SettingsDivider()

        SettingsOptionRow(
            icon = Icons.Outlined.Lightbulb,
            title = stringResource(R.string.settings_contact_feedback_title),
            selectedValue = stringResource(R.string.legal_open_action),
            description = stringResource(R.string.settings_contact_feedback_desc),
            testTag = "settings_contact_feedback_row",
            onClick = { runCatching { uriHandler.openUri("mailto:feedback@shuriko.cc") } },
        )

        if (BuildConfig.DEBUG || BuildConfig.DEV) {
            SettingsDivider()

            SettingsOptionRow(
                icon = Icons.Outlined.WarningAmber,
                title = stringResource(R.string.settings_dev_test_crash_title),
                selectedValue = stringResource(R.string.settings_dev_test_crash_value),
                description = stringResource(R.string.settings_dev_test_crash_desc),
                testTag = "settings_dev_test_crash_row",
                onClick = onRequestDevTestCrash,
            )
        }
    }
}
