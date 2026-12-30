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
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Bolt
import androidx.compose.material.icons.filled.PowerSettingsNew
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.desktop.app.model.DesktopConnectionPhase
import dev.shuriko.vpn.desktop.app.model.DesktopServerNode
import dev.shuriko.vpn.desktop.app.model.DesktopTelemetryState
import dev.shuriko.vpn.desktop.core.i18n.LocalDesktopLocale
import dev.shuriko.vpn.desktop.core.i18n.desktopLocationDetail
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.i18n.desktopStringOrLiteral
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
    isAutoSelect: Boolean,
    telemetry: DesktopTelemetryState,
    statusMessage: String,
    killSwitchBlocked: Boolean,
    onQuickConnect: () -> Unit,
    onDisableKillSwitch: () -> Unit,
    onCancelConnect: () -> Unit,
    onDisconnect: () -> Unit,
    onConnectedCardClick: () -> Unit,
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
                .clickable(role = Role.Button, onClick = onConnectedCardClick)
                .padding(dimens.cardPaddingCompact)
                .testTag("map_connected_node_card"),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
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
                        text = "${desktopLocationDetail(connectedNode.region, connectedNode.displayName)} · ${connectedNode.load}% · ↓ ${formatDesktopSpeed(telemetry.downloadBps)}",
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

            Spacer(Modifier.height(14.dp))

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = 38.dp)
                    .clip(MaterialTheme.shapes.small)
                    .background(colors.surfaceHigh)
                    .border(dimens.hairlineBorder, colors.crimsonBright.copy(alpha = 0.55f), MaterialTheme.shapes.small)
                    .clickable(role = Role.Button, onClick = onDisconnect)
                    .padding(horizontal = 12.dp, vertical = 9.dp)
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
        return
    }

    if (isConnecting) {
        val targetNode = connectedNode ?: quickTargetNode
        val targetCountry = targetNode?.localizedCountryName(activeLocale, localRelayText)
        val activeLabel = if (statusMessage.isBlank()) {
            desktopString("map_connecting_action")
        } else {
            desktopStringOrLiteral(statusMessage)
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(MaterialTheme.shapes.large)
                .background(colors.surface.copy(alpha = if (colors.isDark) 0.96f else 0.98f))
                .border(dimens.activeBorder, colors.amber.copy(alpha = 0.48f), MaterialTheme.shapes.large)
                .padding(dimens.cardPaddingCompact)
                .testTag("map_connecting_card"),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(contentAlignment = Alignment.BottomEnd) {
                if (targetNode != null && targetCountry != null) {
                    DesktopCountryFlagBadge(
                        countryCode = targetNode.country,
                        contentDescription = desktopString("cd_country_flag", targetCountry),
                        size = dimens.flagSize,
                    )
                    Box(
                        modifier = Modifier
                            .size(16.dp)
                            .clip(MaterialTheme.shapes.extraSmall)
                            .background(colors.amberContainer)
                            .border(1.5.dp, colors.surface, MaterialTheme.shapes.extraSmall),
                        contentAlignment = Alignment.Center,
                    ) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(10.dp),
                            color = colors.amber,
                            strokeWidth = 1.8.dp,
                        )
                    }
                } else {
                    Box(
                        modifier = Modifier
                            .size(dimens.flagSize)
                            .clip(MaterialTheme.shapes.small)
                            .background(colors.amberContainer),
                        contentAlignment = Alignment.Center,
                    ) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(18.dp),
                            color = colors.amber,
                            strokeWidth = 2.5.dp,
                        )
                    }
                }
            }
            Spacer(Modifier.width(dimens.md))
            Column(Modifier.weight(1f)) {
                Text(
                    text = targetCountry ?: desktopString("map_connecting_action"),
                    style = MaterialTheme.typography.titleMedium,
                    color = colors.textPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(Modifier.height(2.dp))
                Text(
                    text = activeLabel,
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.textMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Spacer(Modifier.width(8.dp))
            Box(
                modifier = Modifier
                    .clip(MaterialTheme.shapes.small)
                    .background(colors.surfaceHigh)
                    .border(dimens.hairlineBorder, colors.border, MaterialTheme.shapes.small)
                    .clickable(role = Role.Button, onClick = onCancelConnect)
                    .padding(horizontal = 12.dp, vertical = 7.dp)
                    .testTag("map_cancel_connect_button"),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = desktopString("map_cancel_connect_button"),
                    style = MaterialTheme.typography.labelLarge,
                    color = colors.textPrimary,
                    maxLines = 1,
                    softWrap = false,
                )
            }
        }
        return
    }

    // Disconnected Quick Connect Card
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
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (quickTargetNode != null && targetCountry != null) {
                Box(contentAlignment = Alignment.BottomEnd) {
                    DesktopCountryFlagBadge(
                        countryCode = quickTargetNode.country,
                        contentDescription = desktopString("cd_country_flag", targetCountry),
                        size = dimens.flagSize,
                    )
                    if (isAutoSelect) {
                        Box(
                            modifier = Modifier
                                .size(14.dp)
                                .clip(MaterialTheme.shapes.extraSmall)
                                .background(colors.crimson)
                                .border(1.5.dp, colors.surface, MaterialTheme.shapes.extraSmall),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = Icons.Filled.Bolt,
                                contentDescription = null,
                                tint = Color.White,
                                modifier = Modifier.size(9.dp),
                            )
                        }
                    }
                }
            } else {
                Box(
                    modifier = Modifier
                        .size(dimens.flagSize)
                        .clip(MaterialTheme.shapes.small)
                        .background(colors.crimsonContainer)
                        .border(dimens.hairlineBorder, colors.crimson.copy(alpha = 0.35f), MaterialTheme.shapes.small),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Filled.Bolt,
                        contentDescription = null,
                        tint = colors.crimsonBright,
                        modifier = Modifier.size(19.dp),
                    )
                }
            }
            Spacer(Modifier.width(dimens.md))
            Column(Modifier.weight(1f)) {
                Text(
                    text = desktopString("map_quick_connect_title"),
                    style = MaterialTheme.typography.titleMedium,
                    color = colors.textPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(Modifier.height(2.dp))
                Text(
                    text = subtitleText,
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.textMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            if (quickTargetNode?.pingMs != null) {
                Spacer(Modifier.width(8.dp))
                DesktopLatencyBadge(pingMs = quickTargetNode.pingMs)
            }
        }

        Spacer(Modifier.height(14.dp))

        DesktopActionButton(
            text = desktopString("map_quick_connect_button"),
            tier = DesktopButtonTier.PRIMARY,
            leadingIcon = Icons.Filled.Bolt,
            onClick = onQuickConnect,
            testTag = "map_quick_connect_button",
        )
        if (killSwitchBlocked) {
            Spacer(Modifier.height(8.dp))
            DesktopActionButton(
                text = desktopString("desktop_home_disable_kill_switch"),
                tier = DesktopButtonTier.SECONDARY_OUTLINED,
                onClick = onDisableKillSwitch,
                testTag = "map_disable_kill_switch_button",
            )
        }
    }
}
