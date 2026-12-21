package dev.shuriko.vpn.desktop.feature.home.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.PowerSettingsNew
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
import dev.shuriko.vpn.desktop.app.model.DesktopServerNode
import dev.shuriko.vpn.desktop.core.i18n.LocalDesktopLocale
import dev.shuriko.vpn.desktop.core.i18n.desktopLocationDetail
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.ui.components.DesktopCountryFlagBadge
import dev.shuriko.vpn.desktop.core.ui.components.DesktopLatencyBadge
import dev.shuriko.vpn.desktop.core.ui.components.DesktopLoadIndicator
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopActionButton
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopButtonTier
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens

@Composable
internal fun DesktopMapNodeDetailPopup(
    node: DesktopServerNode,
    isCurrentlyConnectedToThisNode: Boolean,
    isAnyConnected: Boolean,
    isConnecting: Boolean,
    onConnect: () -> Unit,
    onDisconnect: () -> Unit,
    onClose: () -> Unit,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    val dimens = ShurikoDesktopThemeTokens.dimens
    val activeLocale = LocalDesktopLocale.current
    val localRelayText = desktopString("home_local_relay")
    val countryName = node.localizedCountryName(activeLocale, localRelayText)

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.large)
            .background(colors.surface.copy(alpha = if (colors.isDark) 0.96f else 0.98f))
            .border(
                width = dimens.activeBorder,
                color = if (isCurrentlyConnectedToThisNode) colors.emerald.copy(alpha = 0.65f) else colors.cardHighlight,
                shape = MaterialTheme.shapes.large,
            )
            .padding(14.dp)
            .testTag("map_node_detail_popup"),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            DesktopCountryFlagBadge(
                countryCode = node.country,
                contentDescription = desktopString("cd_country_flag", countryName),
                size = 34.dp,
            )
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        text = countryName,
                        style = MaterialTheme.typography.titleMedium,
                        color = colors.textPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    Box(
                        modifier = Modifier
                            .clip(MaterialTheme.shapes.extraSmall)
                            .background(if (isCurrentlyConnectedToThisNode) colors.emeraldContainer else colors.surfaceHigh)
                            .padding(horizontal = 6.dp, vertical = 2.dp),
                    ) {
                        Text(
                            text = if (isCurrentlyConnectedToThisNode) {
                                desktopString("map_connected_badge")
                            } else {
                                desktopString("map_ready_badge")
                            },
                            style = MaterialTheme.typography.labelSmall,
                            color = if (isCurrentlyConnectedToThisNode) colors.emerald else colors.textSecondary,
                            maxLines = 1,
                        )
                    }
                }
                Text(
                    text = "${desktopLocationDetail(node.region, node.displayName)} · ${node.load}%",
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.textMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Box(
                modifier = Modifier
                    .size(36.dp)
                    .clip(MaterialTheme.shapes.small)
                    .background(colors.surfaceHigh)
                    .border(dimens.hairlineBorder, colors.borderSubtle, MaterialTheme.shapes.small)
                    .clickable(role = Role.Button, onClick = onClose)
                    .testTag("map_popup_close_button"),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Filled.Close,
                    contentDescription = desktopString("map_cd_close_popup"),
                    tint = colors.textSecondary,
                    modifier = Modifier.size(16.dp),
                )
            }
        }

        Spacer(Modifier.height(12.dp))

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(MaterialTheme.shapes.small)
                .background(colors.surfaceLow)
                .border(dimens.hairlineBorder, colors.borderSubtle, MaterialTheme.shapes.small)
                .padding(horizontal = 12.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            DesktopLoadIndicator(loadPercent = node.load)
            DesktopLatencyBadge(pingMs = node.pingMs)
        }

        Spacer(Modifier.height(12.dp))

        if (isCurrentlyConnectedToThisNode) {
            DesktopActionButton(
                text = desktopString("map_disconnect_action"),
                tier = DesktopButtonTier.SECONDARY_OUTLINED,
                leadingIcon = Icons.Filled.PowerSettingsNew,
                contentColorOverride = colors.crimsonBright,
                onClick = onDisconnect,
                testTag = "map_popup_disconnect_button",
            )
        } else {
            val ctaText = if (isAnyConnected) {
                desktopString("map_change_server")
            } else {
                desktopString("map_connect_to_server", countryName)
            }
            DesktopActionButton(
                text = if (isConnecting) desktopString("map_connecting_action") else ctaText,
                tier = DesktopButtonTier.PRIMARY,
                loading = isConnecting,
                onClick = onConnect,
                testTag = "map_popup_connect_button",
            )
        }
    }
}
