package dev.shuriko.vpn.feature.settings.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.DarkMode
import androidx.compose.material.icons.outlined.Language
import androidx.compose.material.icons.outlined.Public
import androidx.compose.material.icons.outlined.Vibration
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.ui.components.ShurikoSegmentedSelector
import dev.shuriko.vpn.core.ui.theme.AppLanguage
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import dev.shuriko.vpn.core.ui.theme.ThemeMode
import dev.shuriko.vpn.feature.home.model.HomeViewMode

@Composable
internal fun SettingsAppearanceSection(
    themeMode: ThemeMode,
    homeViewMode: HomeViewMode,
    appLanguage: AppLanguage,
    hapticFeedback: Boolean,
    onThemeModeChange: (ThemeMode) -> Unit,
    onHomeViewModeChange: (HomeViewMode) -> Unit,
    onOpenLanguagePicker: () -> Unit,
    onHapticFeedbackChange: (Boolean) -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val themeDescription = stringResource(themeMode.descriptionResId)

    SettingsSection {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .settingsRowPadding(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            SettingsIconBadge(
                icon = Icons.Outlined.DarkMode,
                tint = colors.crimson,
                containerColor = colors.crimsonContainer,
            )
            Spacer(Modifier.width(dimens.lg))
            Column(Modifier.weight(1f)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = stringResource(R.string.settings_theme_title),
                        style = MaterialTheme.typography.titleMedium,
                        color = colors.textPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = stringResource(themeMode.labelResId),
                        style = MaterialTheme.typography.labelLarge,
                        color = colors.textSecondary,
                        maxLines = 1,
                        softWrap = false,
                    )
                }
                Spacer(Modifier.height(dimens.xxs))
                Text(
                    text = themeDescription,
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.textMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        ShurikoSegmentedSelector(
            options = ThemeMode.entries,
            selectedOption = themeMode,
            optionLabel = { mode -> stringResource(mode.labelResId) },
            optionTestTag = { mode -> "theme_mode_${mode.storageKey}" },
            onSelect = onThemeModeChange,
            modifier = Modifier.padding(
                start = dimens.cardPadding,
                end = dimens.cardPadding,
                bottom = dimens.xl,
            ),
        )

        SettingsDivider()

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .settingsRowPadding(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            SettingsIconBadge(
                icon = Icons.Outlined.Public,
                tint = colors.crimson,
                containerColor = colors.crimsonContainer,
            )
            Spacer(Modifier.width(dimens.lg))
            Column(Modifier.weight(1f)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = stringResource(R.string.settings_home_layout_title),
                        style = MaterialTheme.typography.titleMedium,
                        color = colors.textPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = stringResource(homeViewMode.labelResId),
                        style = MaterialTheme.typography.labelLarge,
                        color = colors.textSecondary,
                        maxLines = 1,
                        softWrap = false,
                    )
                }
                Spacer(Modifier.height(dimens.xxs))
                Text(
                    text = stringResource(homeViewMode.descriptionResId),
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.textMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        ShurikoSegmentedSelector(
            options = HomeViewMode.entries,
            selectedOption = homeViewMode,
            optionLabel = { mode -> stringResource(mode.labelResId) },
            optionTestTag = { mode -> "settings_home_mode_${mode.storageKey}" },
            onSelect = onHomeViewModeChange,
            modifier = Modifier.padding(
                start = dimens.cardPadding,
                end = dimens.cardPadding,
                bottom = dimens.xl,
            ),
        )

        SettingsDivider()

        val selectedLanguageText = if (appLanguage == AppLanguage.SYSTEM) {
            stringResource(R.string.settings_language_system)
        } else {
            appLanguage.nativeLabel
        }
        SettingsOptionRow(
            icon = Icons.Outlined.Language,
            title = stringResource(R.string.settings_language_title),
            selectedValue = selectedLanguageText,
            description = stringResource(R.string.settings_language_desc),
            testTag = "settings_app_language_row",
            onClick = onOpenLanguagePicker,
        )

        SettingsDivider()

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = dimens.settingsRowMinHeight)
                .clickable(
                    role = Role.Switch,
                    onClickLabel = stringResource(R.string.settings_haptic_feedback_title),
                    onClick = { onHapticFeedbackChange(!hapticFeedback) },
                )
                .settingsRowPadding()
                .testTag("settings_haptic_feedback_row"),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            SettingsIconBadge(
                icon = Icons.Outlined.Vibration,
                tint = if (hapticFeedback) colors.crimson else colors.textMuted,
                containerColor = if (hapticFeedback) colors.crimsonContainer else colors.surfaceHigh,
            )
            Spacer(Modifier.width(dimens.lg))
            Column(Modifier.weight(1f)) {
                Text(
                    text = stringResource(R.string.settings_haptic_feedback_title),
                    style = MaterialTheme.typography.titleMedium,
                    color = colors.textPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = stringResource(R.string.settings_haptic_feedback_desc),
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.textMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Spacer(Modifier.width(dimens.md))
            Switch(
                checked = hapticFeedback,
                onCheckedChange = onHapticFeedbackChange,
                modifier = Modifier.scale(dimens.switchScale),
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
    }
}
