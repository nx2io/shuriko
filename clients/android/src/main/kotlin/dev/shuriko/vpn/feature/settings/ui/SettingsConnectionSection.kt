package dev.shuriko.vpn.feature.settings.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.AltRoute
import androidx.compose.material.icons.outlined.Dns
import androidx.compose.material.icons.outlined.Lan
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.platform.BatteryOptimizationHelper
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import dev.shuriko.vpn.feature.settings.model.DnsServerOption
import dev.shuriko.vpn.feature.settings.model.LocalNetworkOption
import dev.shuriko.vpn.feature.settings.model.SplitTunnelingMode
import dev.shuriko.vpn.feature.settings.model.VpnProtocolOption

@Composable
internal fun SettingsConnectionSection(
    @Suppress("UNUSED_PARAMETER") killSwitch: Boolean,
    vpnProtocol: VpnProtocolOption,
    localNetwork: LocalNetworkOption,
    dnsServer: DnsServerOption,
    splitTunnelingMode: SplitTunnelingMode,
    @Suppress("UNUSED_PARAMETER") onKillSwitchChange: (Boolean) -> Unit,
    onOpenPicker: (ActiveSettingsPicker) -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val context = LocalContext.current

    SettingsSection {
        val killSwitchTitle = stringResource(R.string.settings_kill_switch_title)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = dimens.settingsRowMinHeight)
                .clickable(
                    role = Role.Button,
                    onClickLabel = killSwitchTitle,
                    onClick = { BatteryOptimizationHelper.openSystemVpnSettings(context) },
                )
                .settingsRowPadding()
                .testTag("settings_kill_switch_row"),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            SettingsIconBadge(
                icon = Icons.Outlined.Shield,
                tint = colors.emerald,
                containerColor = colors.emeraldContainer,
            )
            Spacer(Modifier.width(dimens.lg))
            Column(Modifier.weight(1f)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = killSwitchTitle,
                        style = MaterialTheme.typography.titleMedium,
                        color = colors.textPrimary,
                        modifier = Modifier.weight(1f),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Spacer(Modifier.width(dimens.md))
                    Box(
                        modifier = Modifier
                            .clip(MaterialTheme.shapes.extraSmall)
                            .background(colors.emeraldContainer)
                            .padding(
                                horizontal = dimens.badgeHorizontalPadding,
                                vertical = dimens.badgeVerticalPadding,
                            )
                            .testTag("settings_kill_switch_action_badge"),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = stringResource(R.string.settings_kill_switch_action),
                            style = MaterialTheme.typography.labelSmall,
                            color = colors.emerald,
                            maxLines = 1,
                            softWrap = false,
                        )
                    }
                }
                Spacer(Modifier.height(dimens.xxs))
                Text(
                    text = stringResource(R.string.settings_kill_switch_desc),
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.textMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }

        SettingsDivider()

        SettingsOptionRow(
            icon = Icons.Outlined.Lock,
            title = stringResource(R.string.settings_protocol_title),
            selectedValue = stringResource(vpnProtocol.labelResId),
            description = stringResource(vpnProtocol.descriptionResId),
            testTag = "settings_vpn_protocol_row",
            onClick = { onOpenPicker(ActiveSettingsPicker.PROTOCOL) },
        )

        SettingsDivider()

        SettingsOptionRow(
            icon = Icons.Outlined.Dns,
            title = stringResource(R.string.settings_dns_title),
            selectedValue = stringResource(dnsServer.labelResId),
            description = stringResource(dnsServer.descriptionResId),
            testTag = "settings_dns_servers_row",
            onClick = { onOpenPicker(ActiveSettingsPicker.DNS_SERVERS) },
        )

        SettingsDivider()

        SettingsOptionRow(
            icon = Icons.AutoMirrored.Outlined.AltRoute,
            title = stringResource(R.string.settings_split_tunnel_title),
            selectedValue = stringResource(splitTunnelingMode.labelResId),
            description = stringResource(splitTunnelingMode.descriptionResId),
            testTag = "settings_split_tunneling_row",
            onClick = { onOpenPicker(ActiveSettingsPicker.SPLIT_TUNNELING) },
        )

        SettingsDivider()

        SettingsOptionRow(
            icon = Icons.Outlined.Lan,
            title = stringResource(R.string.settings_local_network_title),
            selectedValue = stringResource(localNetwork.labelResId),
            description = stringResource(localNetwork.descriptionResId),
            testTag = "settings_local_network_row",
            onClick = { onOpenPicker(ActiveSettingsPicker.LOCAL_NETWORK) },
        )
    }
}
