package dev.shuriko.vpn.desktop.feature.settings.ui

import androidx.compose.runtime.Composable
import dev.shuriko.vpn.desktop.core.i18n.desktopString

@Composable
internal fun DesktopSettingsPrivacyLegalSection(
    diagnosticsEnabled: Boolean,
    onToggleDiagnostics: (Boolean) -> Unit,
    onOpenPrivacyPolicy: () -> Unit,
    onOpenTermsOfUse: () -> Unit,
    onOpenDataSafety: () -> Unit,
    onOpenDeletionPortal: () -> Unit,
    onOpenGitHub: () -> Unit,
    onOpenX: () -> Unit,
    onOpenSupportEmail: () -> Unit,
    onOpenPrivacyEmail: () -> Unit,
    onOpenBugsEmail: () -> Unit,
    onOpenFeedbackEmail: () -> Unit,
) {
    SettingsSectionLabel(desktopString("section_legal_privacy"))
    SettingsCard {
        LegalLinkRow(
            title = desktopString("legal_privacy_policy"),
            description = desktopString("legal_privacy_policy_desc"),
            onClick = onOpenPrivacyPolicy,
            testTag = "settings_privacy_policy_row",
        )
        SettingsDivider()
        LegalLinkRow(
            title = desktopString("legal_terms_of_use"),
            description = desktopString("legal_terms_of_use_desc"),
            onClick = onOpenTermsOfUse,
            testTag = "settings_terms_row",
        )
        SettingsDivider()
        LegalLinkRow(
            title = desktopString("legal_data_safety"),
            description = desktopString("legal_data_safety_desc"),
            onClick = onOpenDataSafety,
            testTag = "settings_data_safety_row",
        )
        SettingsDivider()
        LegalLinkRow(
            title = desktopString("legal_web_deletion"),
            description = desktopString("legal_web_deletion_desc"),
            onClick = onOpenDeletionPortal,
            testTag = "settings_web_deletion_row",
        )
        SettingsDivider()
        ToggleSettingRow(
            title = desktopString("settings_diagnostics_title"),
            description = desktopString("settings_diagnostics_desc"),
            checked = diagnosticsEnabled,
            onCheckedChange = onToggleDiagnostics,
            testTag = "settings_diagnostics_toggle",
        )
    }

    SettingsSectionLabel(desktopString("section_connect_with_us"))
    SettingsCard {
        LegalLinkRow(
            title = desktopString("settings_github_title"),
            description = desktopString("settings_github_desc"),
            onClick = onOpenGitHub,
            testTag = "settings_github_row",
        )
        SettingsDivider()
        LegalLinkRow(
            title = desktopString("settings_x_title"),
            description = desktopString("settings_x_desc"),
            onClick = onOpenX,
            testTag = "settings_x_row",
        )
        SettingsDivider()
        LegalLinkRow(
            title = desktopString("settings_contact_support_title"),
            description = desktopString("settings_contact_support_desc"),
            onClick = onOpenSupportEmail,
            testTag = "settings_contact_support_row",
        )
        SettingsDivider()
        LegalLinkRow(
            title = desktopString("settings_contact_privacy_title"),
            description = desktopString("settings_contact_privacy_desc"),
            onClick = onOpenPrivacyEmail,
            testTag = "settings_contact_privacy_row",
        )
        SettingsDivider()
        LegalLinkRow(
            title = desktopString("settings_contact_bugs_title"),
            description = desktopString("settings_contact_bugs_desc"),
            onClick = onOpenBugsEmail,
            testTag = "settings_contact_bugs_row",
        )
        SettingsDivider()
        LegalLinkRow(
            title = desktopString("settings_contact_feedback_title"),
            description = desktopString("settings_contact_feedback_desc"),
            onClick = onOpenFeedbackEmail,
            testTag = "settings_contact_feedback_row",
        )
    }
}
