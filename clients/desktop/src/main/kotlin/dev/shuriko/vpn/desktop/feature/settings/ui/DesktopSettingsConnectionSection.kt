package dev.shuriko.vpn.desktop.feature.settings.ui

import androidx.compose.runtime.Composable
import dev.shuriko.vpn.desktop.app.model.DesktopAppUiState
import dev.shuriko.vpn.desktop.app.model.DesktopDnsServerOption
import dev.shuriko.vpn.desktop.app.model.DesktopLocalNetworkOption
import dev.shuriko.vpn.desktop.app.model.DesktopVpnProtocolOption
import dev.shuriko.vpn.desktop.core.i18n.desktopString

@Composable
internal fun DesktopSettingsConnectionSection(
    uiState: DesktopAppUiState,
    expanded: ExpandedSettingSection,
    onToggleSection: (ExpandedSettingSection) -> Unit,
    onCollapse: () -> Unit,
    onToggleKillSwitch: (Boolean) -> Unit,
    onSelectProtocol: (DesktopVpnProtocolOption) -> Unit,
    onSelectLocalNetwork: (DesktopLocalNetworkOption) -> Unit,
    onSelectDnsServer: (DesktopDnsServerOption) -> Unit,
) {
    SettingsSectionLabel(desktopString("section_tunnel_crypto"))
    SettingsCard {
        ToggleSettingRow(
            title = desktopString("settings_kill_switch_title"),
            description = "Keeps the VPN route enforced on path drops and protocol switches until you explicitly disconnect or the token expires.",
            checked = uiState.killSwitch,
            onCheckedChange = onToggleKillSwitch,
            testTag = "settings_kill_switch_toggle",
        )

        SettingsDivider()

        ExpandableSettingRow(
            title = desktopString("settings_protocol_title"),
            value = desktopString(uiState.vpnProtocol.labelKey),
            description = desktopString(uiState.vpnProtocol.descKey),
            expanded = expanded == ExpandedSettingSection.PROTOCOL,
            onClick = { onToggleSection(ExpandedSettingSection.PROTOCOL) },
            testTag = "settings_protocol_row",
        ) {
            DesktopVpnProtocolOption.entries.forEach { proto ->
                RadioOptionItem(
                    title = desktopString(proto.labelKey),
                    description = desktopString(proto.descKey),
                    selected = uiState.vpnProtocol == proto,
                    enabled = proto.enabled,
                    badgeText = if (!proto.enabled) "Unstable" else null,
                    onClick = {
                        onSelectProtocol(proto)
                        onCollapse()
                    },
                    testTag = "settings_protocol_${proto.storageKey}",
                )
            }
        }

        SettingsDivider()

        ExpandableSettingRow(
            title = desktopString("settings_local_network_title"),
            value = desktopString(uiState.localNetworkOption.labelKey),
            description = desktopString(uiState.localNetworkOption.descKey),
            expanded = expanded == ExpandedSettingSection.LOCAL_NETWORK,
            onClick = { onToggleSection(ExpandedSettingSection.LOCAL_NETWORK) },
            testTag = "settings_local_network_row",
        ) {
            DesktopLocalNetworkOption.entries.forEach { net ->
                RadioOptionItem(
                    title = desktopString(net.labelKey),
                    description = desktopString(net.descKey),
                    selected = uiState.localNetworkOption == net,
                    onClick = {
                        onSelectLocalNetwork(net)
                        onCollapse()
                    },
                    testTag = "settings_local_net_${net.storageKey}",
                )
            }
        }

        SettingsDivider()

        ExpandableSettingRow(
            title = desktopString("settings_dns_title"),
            value = desktopString(uiState.dnsServerOption.labelKey),
            description = desktopString(uiState.dnsServerOption.descKey),
            expanded = expanded == ExpandedSettingSection.DNS,
            onClick = { onToggleSection(ExpandedSettingSection.DNS) },
            testTag = "settings_dns_row",
        ) {
            DesktopDnsServerOption.entries.forEach { dns ->
                RadioOptionItem(
                    title = desktopString(dns.labelKey),
                    description = desktopString(dns.descKey),
                    selected = uiState.dnsServerOption == dns,
                    onClick = {
                        onSelectDnsServer(dns)
                        onCollapse()
                    },
                    testTag = "settings_dns_${dns.storageKey}",
                )
            }
        }
    }
}
