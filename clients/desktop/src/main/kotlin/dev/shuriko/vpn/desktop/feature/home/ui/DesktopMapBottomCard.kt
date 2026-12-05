package dev.shuriko.vpn.desktop.feature.home.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PowerSettingsNew
import androidx.compose.material.icons.filled.Public
import androidx.compose.material.icons.outlined.Bolt
import androidx.compose.material3.CircularProgressIndicator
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
import dev.shuriko.vpn.desktop.app.model.DesktopConnectionPhase
import dev.shuriko.vpn.desktop.app.model.DesktopServerNode
import dev.shuriko.vpn.desktop.app.model.DesktopTelemetryState
import dev.shuriko.vpn.desktop.core.i18n.LocalDesktopLocale
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.ui.components.DesktopCountryFlagBadge
import dev.shuriko.vpn.desktop.core.ui.components.DesktopLatencyBadge
import dev.shuriko.vpn.desktop.core.ui.components.formatDesktopSpeed
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopActionButton
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopButtonTier
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens

@Composable
internal fun DesktopMapModeBottomCard(
    phase: DesktopConnectionPhase,
    connectedNode: DesktopServerNode?,
    quickTargetNode: DesktopServerNode?,
    telemetry: DesktopTelemetryState,
    showLocationsTrigger: Boolean,
    onQuickConnect: () -> Unit,
    onCancelConnect: () -> Unit,
    onDisconnect: () -> Unit,
    onOpenLocations: () -> Unit,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    val dimens = ShurikoDesktopThemeTokens.dimens
    val activeLocale = LocalDesktopLocale.current
    val localRelayText = desktopString("home_local_relay")

    val isConnecting = phase == DesktopConnectionPhase.PREPARING ||
        phase == DesktopConnectionPhase.STARTING ||
        phase == DesktopConnectionPhase.STOPPING

    if (connectedNode != null && phase == DesktopConnectionPhase.ACTIVE) {
        val countryName = connectedNode.localizedCountryName(activeLocale, localRelayText)
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(MaterialTheme.shapes.large)
                .background(colors.surface.copy(alpha = if (colors.isDark) 0.96f else 0.98f))
                .border(dimens.activeBorder, colors.emerald.copy(alpha = 0.62f), MaterialTheme.shapes.large)
                .padding(dimens.cardPaddingCompact)
                .testTag("map_connected_node_card"),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable(enabled = showLocationsTrigger, role = Role.Button, onClick = onOpenLocations),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                DesktopCountryFlagBadge(
                    countryCode = connectedNode.country,
                    contentDescription = desktopString("cd_country_flag", countryName),
                    size = dimens.flagSize,
                )
                Spacer(Modifier.width(dimens.md))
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
                                .background(colors.emeraldContainer)
                                .padding(horizontal = 6.dp, vertical = 2.dp),
                        ) {
                            Text(
                                text = desktopString("map_connected_badge"),
                                style = MaterialTheme.typography.labelSmall,
                                color = colors.emerald,
                                maxLines = 1,
                            )
                        }
                    }
                    Text(
                        text = "${connectedNode.regionLabel} · ↓ ${formatDesktopSpeed(telemetry.downloadBps)} · ↑ ${formatDesktopSpeed(telemetry.uploadBps)}",
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.textMuted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                if (connectedNode.pingMs != null) {
                    Spacer(Modifier.width(8.dp))
                    DesktopLatencyBadge(pingMs = connectedNode.pingMs)
                }
            }

            Spacer(Modifier.height(12.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (showLocationsTrigger) {
                    Box(
                        modifier = Modifier
                            .defaultMinSize(minWidth = 40.dp, minHeight = 38.dp)
                            .clip(MaterialTheme.shapes.small)
                            .background(colors.surfaceHigh)
                            .border(dimens.hairlineBorder, colors.border, MaterialTheme.shapes.small)
                            .clickable(role = Role.Button, onClick = onOpenLocations)
                            .padding(horizontal = 10.dp)
                            .testTag("map_open_locations_button"),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = Icons.Filled.Public,
                            contentDescription = desktopString("map_cd_open_locations"),
                            tint = colors.textPrimary,
                            modifier = Modifier.size(16.dp),
                        )
                    }
                }
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .defaultMinSize(minHeight = 38.dp)
                        .clip(MaterialTheme.shapes.small)
                        .background(colors.surfaceHigh)
                        .border(dimens.hairlineBorder, colors.crimsonBright.copy(alpha = 0.55f), MaterialTheme.shapes.small)
                        .clickable(role = Role.Button, onClick = onDisconnect)
                        .padding(horizontal = 12.dp, vertical = 7.dp)
                        .testTag("map_connected_disconnect_button"),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(
                        imageVector = Icons.Filled.PowerSettingsNew,
                        contentDescription = null,
                        tint = colors.crimsonBright,
                        modifier = Modifier.size(16.dp),
                    )
                    Spacer(Modifier.width(8.dp))
                    Text(
                        text = desktopString("map_disconnect_action"),
                        style = MaterialTheme.typography.titleSmall,
                        color = colors.crimsonBright,
                        maxLines = 1,
                    )
                }
            }
        }
        return
    }

    // Disconnected or Connecting Quick Connect Card
    val targetCountry = quickTargetNode?.localizedCountryName(activeLocale, localRelayText)
    val subtitleText = if (targetCountry != null) {
        desktopString("map_quick_connect_subtitle_node", targetCountry)
    } else {
        desktopString("map_quick_connect_subtitle_auto")
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.large)
            .background(colors.surface.copy(alpha = if (colors.isDark) 0.96f else 0.98f))
            .border(dimens.hairlineBorder, colors.cardHighlight, MaterialTheme.shapes.large)
            .padding(dimens.cardPaddingCompact)
            .testTag("map_quick_connect_card"),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clickable(enabled = showLocationsTrigger, role = Role.Button, onClick = onOpenLocations),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .size(38.dp)
                    .clip(CircleShape)
                    .background(colors.crimsonContainer),
                contentAlignment = Alignment.Center,
            ) {
                if (isConnecting) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(18.dp),
                        color = colors.amber,
                        strokeWidth = 2.dp,
                    )
                } else {
                    Icon(
                        imageVector = Icons.Outlined.Bolt,
                        contentDescription = null,
                        tint = colors.crimsonBright,
                        modifier = Modifier.size(20.dp),
                    )
                }
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(
                    text = if (isConnecting) desktopString("map_connecting_action") else desktopString("map_quick_connect_title"),
                    style = MaterialTheme.typography.titleMedium,
                    color = colors.textPrimary,
                    maxLines = 1,
                )
                Text(
                    text = subtitleText,
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.textMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            if (showLocationsTrigger) {
                Box(
                    modifier = Modifier
                        .size(34.dp)
                        .clip(CircleShape)
                        .background(colors.surfaceHigh)
                        .clickable(role = Role.Button, onClick = onOpenLocations)
                        .testTag("map_open_locations_button"),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Filled.Public,
                        contentDescription = desktopString("map_cd_open_locations"),
                        tint = colors.textPrimary,
                        modifier = Modifier.size(16.dp),
                    )
                }
            }
        }

        Spacer(Modifier.height(12.dp))

        if (isConnecting) {
            DesktopActionButton(
                text = desktopString("map_cancel_connect_button"),
                tier = DesktopButtonTier.SECONDARY_OUTLINED,
                onClick = onCancelConnect,
                testTag = "map_cancel_connect_button",
            )
        } else {
            DesktopActionButton(
                text = desktopString("map_quick_connect_button"),
                tier = DesktopButtonTier.PRIMARY,
                leadingIcon = Icons.Filled.PowerSettingsNew,
                onClick = onQuickConnect,
                testTag = "map_quick_connect_button",
            )
        }
    }
}
