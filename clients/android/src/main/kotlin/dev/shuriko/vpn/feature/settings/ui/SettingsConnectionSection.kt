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
import androidx.compose.material.icons.outlined.BatteryChargingFull
import androidx.compose.material.icons.outlined.BatterySaver
import androidx.compose.material.icons.outlined.Dns
import androidx.compose.material.icons.outlined.Lan
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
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

    SettingsSection(title = stringResource(R.string.section_tunnel_crypto)) {
        val killSwitchTitle = stringResource(R.string.settings_kill_switch_title)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = dimens.settingsRowMinHeight)
                .clip(MaterialTheme.shapes.small)
                .clickable(
                    role = Role.Button,
                    onClickLabel = killSwitchTitle,
                    onClick = { BatteryOptimizationHelper.openSystemVpnSettings(context) },
                )
                .padding(vertical = dimens.xxs)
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
                )
            }
        }

        SettingsDivider()

        BatteryOptimizationRow()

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
            icon = Icons.Outlined.Lan,
            title = stringResource(R.string.settings_local_network_title),
            selectedValue = stringResource(localNetwork.labelResId),
            description = stringResource(localNetwork.descriptionResId),
            testTag = "settings_local_network_row",
            onClick = { onOpenPicker(ActiveSettingsPicker.LOCAL_NETWORK) },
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
    }
}

@Composable
private fun BatteryOptimizationRow() {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current

    var isExcluded by remember {
        mutableStateOf(BatteryOptimizationHelper.isIgnoringBatteryOptimizations(context))
    }

    DisposableEffect(lifecycleOwner, context) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                isExcluded = BatteryOptimizationHelper.isIgnoringBatteryOptimizations(context)
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
        }
    }

    val title = stringResource(R.string.settings_battery_opt_title)
    val badgeText = if (isExcluded) {
        stringResource(R.string.settings_battery_opt_excluded_badge)
    } else {
        stringResource(R.string.settings_battery_opt_restricted_badge)
    }
    val description = if (isExcluded) {
        stringResource(R.string.settings_battery_opt_excluded_desc)
    } else {
        stringResource(R.string.settings_battery_opt_restricted_desc)
    }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = dimens.settingsRowMinHeight)
            .clip(MaterialTheme.shapes.small)
            .clickable(
                role = Role.Button,
                onClickLabel = title,
                onClick = { BatteryOptimizationHelper.openBatteryOptimizationSettings(context, isExcluded) },
            )
            .padding(vertical = dimens.xxs)
            .testTag("settings_battery_optimization_row"),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        SettingsIconBadge(
            icon = if (isExcluded) {
                Icons.Outlined.BatteryChargingFull
            } else {
                Icons.Outlined.BatterySaver
            },
            tint = if (isExcluded) colors.emerald else colors.amber,
            containerColor = if (isExcluded) colors.emeraldContainer else colors.amberContainer,
        )
        Spacer(Modifier.width(dimens.lg))
        Column(Modifier.weight(1f)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleMedium,
                    color = colors.textPrimary,
                )
                Spacer(Modifier.width(dimens.md))
                Box(
                    modifier = Modifier
                        .clip(MaterialTheme.shapes.extraSmall)
                        .background(if (isExcluded) colors.emeraldContainer else colors.amberContainer)
                        .padding(
                            horizontal = dimens.badgeHorizontalPadding,
                            vertical = dimens.badgeVerticalPadding,
                        )
                        .testTag("settings_battery_optimization_badge"),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = badgeText,
                        style = MaterialTheme.typography.labelSmall,
                        color = if (isExcluded) colors.emerald else colors.amber,
                        maxLines = 1,
                        softWrap = false,
                    )
                }
            }
            Spacer(Modifier.height(dimens.xxs))
            Text(
                text = description,
                style = MaterialTheme.typography.bodySmall,
                color = colors.textMuted,
            )
        }
    }
}
