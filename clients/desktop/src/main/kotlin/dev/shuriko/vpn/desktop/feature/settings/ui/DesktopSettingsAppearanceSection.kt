package dev.shuriko.vpn.desktop.feature.settings.ui

import androidx.compose.runtime.Composable
import dev.shuriko.vpn.desktop.app.model.DesktopAppUiState
import dev.shuriko.vpn.desktop.app.model.DesktopHomeViewMode
import dev.shuriko.vpn.desktop.app.model.DesktopThemeMode
import dev.shuriko.vpn.desktop.core.i18n.DesktopAppLanguage
import dev.shuriko.vpn.desktop.core.i18n.desktopString

@Composable
internal fun DesktopSettingsAppearanceSection(
    uiState: DesktopAppUiState,
    expanded: ExpandedSettingSection,
    onToggleSection: (ExpandedSettingSection) -> Unit,
    onCollapse: () -> Unit,
    onSelectThemeMode: (DesktopThemeMode) -> Unit,
    onSelectHomeViewMode: (DesktopHomeViewMode) -> Unit,
    onSelectAppLanguage: (DesktopAppLanguage) -> Unit,
) {
    SettingsSectionLabel(desktopString("section_appearance"))
    SettingsCard {
        ExpandableSettingRow(
            title = desktopString("settings_theme_title"),
            value = desktopString(uiState.themeMode.labelKey),
            description = desktopString(uiState.themeMode.descKey),
            expanded = expanded == ExpandedSettingSection.THEME,
            onClick = { onToggleSection(ExpandedSettingSection.THEME) },
            testTag = "settings_theme_row",
        ) {
            DesktopThemeMode.entries.forEach { option ->
                RadioOptionItem(
                    title = desktopString(option.labelKey),
                    description = desktopString(option.descKey),
                    selected = uiState.themeMode == option,
                    onClick = {
                        onSelectThemeMode(option)
                        onCollapse()
                    },
                    testTag = "settings_theme_${option.storageKey}",
                )
            }
        }

        SettingsDivider()

        val layoutLabel = if (uiState.homeViewMode == DesktopHomeViewMode.MAP) {
            desktopString("home_mode_map")
        } else {
            desktopString("home_mode_simple")
        }
        val layoutDesc = if (uiState.homeViewMode == DesktopHomeViewMode.MAP) {
            desktopString("home_mode_map_desc")
        } else {
            desktopString("home_mode_simple_desc")
        }
        ExpandableSettingRow(
            title = desktopString("settings_home_layout_title"),
            value = layoutLabel,
            description = layoutDesc,
            expanded = expanded == ExpandedSettingSection.HOME_LAYOUT,
            onClick = { onToggleSection(ExpandedSettingSection.HOME_LAYOUT) },
            testTag = "settings_home_layout_row",
        ) {
            RadioOptionItem(
                title = desktopString("layout_onboarding_map_title"),
                description = desktopString("home_mode_map_desc"),
                selected = uiState.homeViewMode == DesktopHomeViewMode.MAP,
                onClick = {
                    onSelectHomeViewMode(DesktopHomeViewMode.MAP)
                    onCollapse()
                },
                testTag = "settings_layout_map",
            )
            RadioOptionItem(
                title = desktopString("layout_onboarding_simple_title"),
                description = desktopString("home_mode_simple_desc"),
                selected = uiState.homeViewMode == DesktopHomeViewMode.SIMPLE,
                onClick = {
                    onSelectHomeViewMode(DesktopHomeViewMode.SIMPLE)
                    onCollapse()
                },
                testTag = "settings_layout_simple",
            )
        }

        SettingsDivider()

        val currentLangLabel = if (uiState.appLanguage == DesktopAppLanguage.SYSTEM) {
            desktopString("settings_language_system")
        } else {
            uiState.appLanguage.nativeLabel
        }
        ExpandableSettingRow(
            title = desktopString("settings_language_title"),
            value = currentLangLabel,
            description = desktopString("settings_language_desc"),
            expanded = expanded == ExpandedSettingSection.LANGUAGE,
            onClick = { onToggleSection(ExpandedSettingSection.LANGUAGE) },
            testTag = "settings_language_row",
        ) {
            DesktopAppLanguage.entries.forEach { lang ->
                val title = if (lang == DesktopAppLanguage.SYSTEM) {
                    desktopString("settings_language_system")
                } else {
                    lang.nativeLabel
                }
                val desc = if (lang == DesktopAppLanguage.SYSTEM) {
                    val sysResolved = DesktopAppLanguage.resolveEffective(DesktopAppLanguage.SYSTEM)
                    desktopString("settings_language_system_desc", sysResolved.nativeLabel)
                } else {
                    desktopString(lang.englishNameKey)
                }
                RadioOptionItem(
                    title = title,
                    description = desc,
                    selected = uiState.appLanguage == lang,
                    onClick = {
                        onSelectAppLanguage(lang)
                        onCollapse()
                    },
                    testTag = "settings_lang_${lang.languageTag.ifEmpty { "system" }}",
                )
            }
        }
    }
}
