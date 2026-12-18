package dev.shuriko.vpn.feature.settings.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.ui.components.ShurikoAnimatedModal
import dev.shuriko.vpn.core.ui.components.ShurikoModalActionButton
import dev.shuriko.vpn.core.ui.components.ShurikoModalButtonStyle
import dev.shuriko.vpn.core.ui.theme.AppLanguage
import dev.shuriko.vpn.core.ui.theme.LocalShurikoLocale
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import dev.shuriko.vpn.core.ui.theme.uiFontFamilyForLanguage
import dev.shuriko.vpn.feature.settings.model.DnsServerOption
import dev.shuriko.vpn.feature.settings.model.LocalNetworkOption
import dev.shuriko.vpn.feature.settings.model.SplitTunnelingMode
import dev.shuriko.vpn.feature.settings.model.VpnProtocolOption
import java.util.Locale

@Composable
internal fun SettingsOptionPickerModal(
    activePicker: ActiveSettingsPicker,
    lastRenderedPicker: ActiveSettingsPicker,
    appLanguage: AppLanguage,
    vpnProtocol: VpnProtocolOption,
    localNetwork: LocalNetworkOption,
    dnsServer: DnsServerOption,
    splitTunnelingMode: SplitTunnelingMode,
    onAppLanguageChange: (AppLanguage) -> Unit,
    onVpnProtocolChange: (VpnProtocolOption) -> Unit,
    onLocalNetworkChange: (LocalNetworkOption) -> Unit,
    onDnsServerChange: (DnsServerOption) -> Unit,
    onSplitTunnelingModeChange: (SplitTunnelingMode) -> Unit,
    onDismiss: () -> Unit,
) {
    val pickerTitle = when (lastRenderedPicker) {
        ActiveSettingsPicker.LANGUAGE -> stringResource(R.string.settings_language_title)
        ActiveSettingsPicker.PROTOCOL -> stringResource(R.string.settings_protocol_title)
        ActiveSettingsPicker.LOCAL_NETWORK -> stringResource(R.string.settings_local_network_title)
        ActiveSettingsPicker.DNS_SERVERS -> stringResource(R.string.settings_dns_title)
        ActiveSettingsPicker.SPLIT_TUNNELING -> stringResource(R.string.settings_split_tunnel_title)
        ActiveSettingsPicker.NONE -> ""
    }

    SettingsSelectionDialog(
        visible = activePicker != ActiveSettingsPicker.NONE,
        title = pickerTitle,
        onDismiss = onDismiss,
    ) {
        when (lastRenderedPicker) {
            ActiveSettingsPicker.LANGUAGE -> {
                val activeLocale = LocalShurikoLocale.current
                val systemLocale = remember(activeLocale) {
                    AppLanguage.resolveDeviceSystemLocale()
                }
                val deviceLangName = remember(systemLocale, activeLocale) {
                    systemLocale.getDisplayLanguage(activeLocale)
                        .takeIf { it.isNotBlank() }
                        ?.replaceFirstChar { it.titlecase(activeLocale) }
                        ?: "English"
                }
                val autoBadgeText = stringResource(R.string.auto_server_badge)
                AppLanguage.entries.forEach { lang ->
                    val selected = lang == appLanguage
                    val title = if (lang == AppLanguage.SYSTEM) {
                        stringResource(R.string.settings_language_system)
                    } else {
                        lang.nativeLabel
                    }
                    val description = if (lang == AppLanguage.SYSTEM) {
                        stringResource(R.string.settings_language_system_desc, deviceLangName)
                    } else {
                        stringResource(lang.localizedNameResId)
                    }
                    val badge = if (lang == AppLanguage.SYSTEM) {
                        autoBadgeText
                    } else {
                        lang.languageTag.uppercase(Locale.US)
                    }
                    SettingsChoiceItem(
                        title = title,
                        description = description,
                        selected = selected,
                        enabled = true,
                        badgeText = badge,
                        titleFontFamily = if (lang == AppLanguage.SYSTEM) {
                            null
                        } else {
                            uiFontFamilyForLanguage(lang.languageTag)
                        },
                        testTag = "language_option_${lang.storageKey}",
                        onClick = {
                            onAppLanguageChange(lang)
                            onDismiss()
                        },
                    )
                }
            }

            ActiveSettingsPicker.PROTOCOL -> {
                VpnProtocolOption.entries.forEach { option ->
                    val selected = option == vpnProtocol
                    val badgeText = when {
                        !option.enabled -> stringResource(R.string.settings_badge_unavailable)
                        option.unstable -> stringResource(R.string.settings_badge_unstable)
                        else -> null
                    }
                    SettingsChoiceItem(
                        title = stringResource(option.labelResId),
                        description = stringResource(option.descriptionResId),
                        selected = selected,
                        enabled = option.enabled,
                        badgeText = badgeText,
                        testTag = "protocol_option_${option.storageKey}",
                        onClick = {
                            if (option.enabled) {
                                onVpnProtocolChange(option)
                                onDismiss()
                            }
                        },
                    )
                }
            }

            ActiveSettingsPicker.LOCAL_NETWORK -> {
                LocalNetworkOption.entries.forEach { option ->
                    SettingsChoiceItem(
                        title = stringResource(option.labelResId),
                        description = stringResource(option.descriptionResId),
                        selected = option == localNetwork,
                        enabled = true,
                        testTag = "local_network_option_${option.storageKey}",
                        onClick = {
                            onLocalNetworkChange(option)
                            onDismiss()
                        },
                    )
                }
            }

            ActiveSettingsPicker.DNS_SERVERS -> {
                DnsServerOption.entries.forEach { option ->
                    SettingsChoiceItem(
                        title = stringResource(option.labelResId),
                        description = stringResource(option.descriptionResId),
                        selected = option == dnsServer,
                        enabled = true,
                        badgeText = option.dnsValue.substringBefore(','),
                        testTag = "dns_option_${option.storageKey}",
                        onClick = {
                            onDnsServerChange(option)
                            onDismiss()
                        },
                    )
                }
            }

            ActiveSettingsPicker.SPLIT_TUNNELING -> {
                SplitTunnelingMode.entries.forEach { mode ->
                    SettingsChoiceItem(
                        title = stringResource(mode.labelResId),
                        description = stringResource(mode.descriptionResId),
                        selected = mode == splitTunnelingMode,
                        enabled = true,
                        testTag = "split_tunnel_mode_${mode.storageKey}",
                        onClick = {
                            onSplitTunnelingModeChange(mode)
                            onDismiss()
                        },
                    )
                }
            }

            ActiveSettingsPicker.NONE -> Unit
        }
    }
}

@Composable
private fun SettingsSelectionDialog(
    visible: Boolean,
    title: String,
    onDismiss: () -> Unit,
    content: @Composable ColumnScope.() -> Unit,
) {
    val dimens = ShurikoTheme.dimens

    ShurikoAnimatedModal(
        visible = visible,
        onDismissRequest = onDismiss,
        title = title,
        content = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 380.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(dimens.sm),
                content = content,
            )
        },
        actionsArrangement = Arrangement.End,
        actions = {
            ShurikoModalActionButton(
                text = stringResource(R.string.common_done),
                onClick = onDismiss,
                style = ShurikoModalButtonStyle.QUIET_TEXT,
            )
        },
    )
}

@Composable
private fun SettingsChoiceItem(
    title: String,
    description: String,
    selected: Boolean,
    enabled: Boolean,
    badgeText: String? = null,
    titleFontFamily: FontFamily? = null,
    testTag: String,
    onClick: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.medium)
            .background(if (selected) colors.selectedRowTint else colors.surfaceLow)
            .border(
                width = dimens.hairlineBorder,
                color = if (selected) colors.crimson.copy(alpha = 0.5f) else colors.borderSubtle,
                shape = MaterialTheme.shapes.medium,
            )
            .then(
                if (enabled) {
                    Modifier.clickable(
                        role = Role.RadioButton,
                        onClick = onClick,
                    )
                } else {
                    Modifier.alpha(0.52f)
                },
            )
            .padding(dimens.cardPaddingCompact)
            .testTag(testTag),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(dimens.sm),
            ) {
                Text(
                    text = title,
                    style = if (titleFontFamily != null) {
                        MaterialTheme.typography.titleMedium.copy(
                            fontFamily = titleFontFamily,
                            letterSpacing = 0.sp,
                            platformStyle = PlatformTextStyle(includeFontPadding = true),
                        )
                    } else {
                        MaterialTheme.typography.titleMedium
                    },
                    color = colors.textPrimary,
                )
                if (!badgeText.isNullOrBlank()) {
                    Box(
                        modifier = Modifier
                            .clip(MaterialTheme.shapes.extraSmall)
                            .background(colors.surfaceHigh)
                            .padding(
                                horizontal = dimens.badgeHorizontalPadding,
                                vertical = dimens.badgeVerticalPadding,
                            ),
                    ) {
                        Text(
                            text = badgeText,
                            style = MaterialTheme.typography.labelSmall,
                            color = colors.textMuted,
                        )
                    }
                }
            }
            Spacer(Modifier.height(dimens.xxs))
            Text(
                text = description,
                style = MaterialTheme.typography.bodySmall,
                color = colors.textMuted,
            )
        }

        Spacer(Modifier.width(dimens.md))

        Box(
            modifier = Modifier
                .size(dimens.checkCircleSize)
                .clip(CircleShape)
                .background(if (selected) colors.crimson else Color.Transparent)
                .border(
                    width = dimens.hairlineBorder,
                    color = if (selected) colors.crimson else colors.border,
                    shape = CircleShape,
                ),
            contentAlignment = Alignment.Center,
        ) {
            if (selected) {
                Icon(
                    imageVector = Icons.Filled.Check,
                    contentDescription = null,
                    tint = Color.White,
                    modifier = Modifier.size(dimens.checkIconSize),
                )
            }
        }
    }
}
