package dev.shuriko.vpn.desktop.feature.home.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.FormatListBulleted
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.desktop.app.model.DesktopAppUiState
import dev.shuriko.vpn.desktop.app.model.DesktopConnectionPhase
import dev.shuriko.vpn.desktop.app.model.DesktopServerNode
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.i18n.desktopStringOrLiteral
import dev.shuriko.vpn.desktop.core.ui.components.DesktopConnectionStatusChip
import dev.shuriko.vpn.desktop.core.ui.components.DesktopHomeTopBar
import dev.shuriko.vpn.desktop.core.ui.components.DesktopMonthlyQuotaPill
import dev.shuriko.vpn.desktop.core.ui.components.DesktopStatusWarningBanner
import dev.shuriko.vpn.desktop.core.ui.components.formatDesktopSpeed
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens
import dev.shuriko.vpn.desktop.feature.home.map.DesktopInteractiveWorldMap

/**
 * Full-bleed Map Home mode matching Android's MapHomeContent, MapNodeDetailPopup,
 * and MapModeBottomCard (Quick Connect / Connecting / Connected Node).
 */
@Composable
fun DesktopMapHomeContent(
    uiState: DesktopAppUiState,
    selectedServer: DesktopServerNode?,
    optimalServer: DesktopServerNode?,
    focusedServer: DesktopServerNode?,
    onServerDotClick: (DesktopServerNode) -> Unit,
    onDismissPopup: () -> Unit,
    onQuickConnect: () -> Unit,
    onDisableKillSwitch: () -> Unit,
    onConnectToNode: (DesktopServerNode) -> Unit,
    onDisconnect: () -> Unit,
    onCancelConnect: () -> Unit,
    onOpenLocations: () -> Unit,
    onOpenPro: () -> Unit,
    onOpenSettings: () -> Unit,
    showLocationsTrigger: Boolean = true,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    val dimens = ShurikoDesktopThemeTokens.dimens
    val isPaid = uiState.plan == "paid"
    val isConnected = uiState.connectionPhase == DesktopConnectionPhase.ACTIVE
    val isConnecting = uiState.connectionPhase == DesktopConnectionPhase.PREPARING ||
        uiState.connectionPhase == DesktopConnectionPhase.STARTING ||
        uiState.connectionPhase == DesktopConnectionPhase.STOPPING
    val isError = uiState.connectionPhase == DesktopConnectionPhase.ERROR

    Box(modifier = modifier.fillMaxSize()) {
        // 1. Full-bleed offline interactive vector world map
        DesktopInteractiveWorldMap(
            servers = uiState.servers,
            selectedServerId = selectedServer?.id,
            focusedServerId = focusedServer?.id,
            connected = isConnected,
            connecting = isConnecting,
            onServerClick = onServerDotClick,
            onMapEmptyClick = onDismissPopup,
            modifier = Modifier.fillMaxSize(),
        )

        // 2. Subtle top readability gradient so top controls remain crisp over the map (no navbar box)
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(156.dp)
                .align(Alignment.TopCenter)
                .background(
                    Brush.verticalGradient(
                        colors = listOf(
                            colors.canvas.copy(alpha = if (colors.isDark) 0.88f else 0.90f),
                            colors.canvas.copy(alpha = if (colors.isDark) 0.42f else 0.45f),
                            Color.Transparent,
                        ),
                    ),
                ),
        )

        // 3. Floating Map Overlay Chrome (Top bar + status strip + Node Popup + Bottom Card)
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(top = 12.dp),
        ) {
            DesktopHomeTopBar(
                isPaid = isPaid,
                showProBadge = uiState.showProUpgradeBadge,
                onOpenPro = onOpenPro,
                onOpenSettings = onOpenSettings,
                glassBackdrop = false,
            )

            if (uiState.killSwitchBlocked) {
                DesktopStatusWarningBanner(
                    message = desktopString("desktop_home_msg_kill_switch_blocking"),
                    isError = true,
                    modifier = Modifier.padding(
                        horizontal = dimens.screenPaddingHorizontal,
                        vertical = 4.dp,
                    ),
                )
            } else if (uiState.warnSoon && isConnected) {
                DesktopStatusWarningBanner(
                    message = desktopString("home_warn_soon_banner"),
                    modifier = Modifier.padding(
                        horizontal = dimens.screenPaddingHorizontal,
                        vertical = 4.dp,
                    ),
                )
            } else if (isError && uiState.statusMessage.isNotBlank()) {
                DesktopStatusWarningBanner(
                    message = desktopStringOrLiteral(uiState.statusMessage),
                    isError = true,
                    modifier = Modifier.padding(
                        horizontal = dimens.screenPaddingHorizontal,
                        vertical = 4.dp,
                    ),
                )
            }

            // Compact floating status & speed bar over map
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = dimens.screenPaddingHorizontal, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                DesktopConnectionStatusChip(
                    phase = uiState.connectionPhase,
                    modifier = Modifier.clickable(
                        enabled = isConnected || isConnecting,
                        role = Role.Button,
                        onClick = {
                            if (isConnected) onDisconnect()
                            else if (isConnecting) onCancelConnect()
                        },
                    ),
                )

                if (isConnected) {
                    Row(
                        modifier = Modifier
                            .clip(MaterialTheme.shapes.small)
                            .background(colors.glassSurface)
                            .border(dimens.hairlineBorder, colors.cardHighlight, MaterialTheme.shapes.small)
                            .padding(horizontal = 10.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "↓ ${formatDesktopSpeed(uiState.telemetry.downloadBps)}",
                            style = MaterialTheme.typography.labelMedium,
                            color = colors.emerald,
                            maxLines = 1,
                            softWrap = false,
                        )
                    }
                }

                Spacer(Modifier.weight(1f))

                if (showLocationsTrigger) {
                    val locationsCd = desktopString("map_cd_open_locations")
                    Box(
                        modifier = Modifier
                            .size(40.dp)
                            .clip(MaterialTheme.shapes.small)
                            .background(colors.glassSurface)
                            .border(dimens.hairlineBorder, colors.cardHighlight, MaterialTheme.shapes.small)
                            .clickable(role = Role.Button, onClick = onOpenLocations)
                            .testTag("map_open_locations_sheet_button"),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Outlined.FormatListBulleted,
                            contentDescription = locationsCd,
                            tint = colors.textPrimary,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }
            }

            // Transient status feedback pill when connecting or error in Map Mode
            AnimatedVisibility(
                visible = (isConnecting || isError) && uiState.statusMessage.isNotBlank(),
                enter = fadeIn(),
                exit = fadeOut(),
            ) {
                Box(
                    modifier = Modifier
                        .padding(horizontal = dimens.screenPaddingHorizontal, vertical = 4.dp)
                        .clip(MaterialTheme.shapes.small)
                        .background(colors.surface.copy(alpha = 0.94f))
                        .border(
                            width = dimens.hairlineBorder,
                            color = if (isError) colors.crimsonBright.copy(alpha = 0.5f) else colors.cardHighlight,
                            shape = MaterialTheme.shapes.small,
                        )
                        .padding(horizontal = dimens.cardPaddingCompact, vertical = 6.dp),
                ) {
                    Text(
                        text = desktopStringOrLiteral(uiState.statusMessage),
                        style = MaterialTheme.typography.bodySmall,
                        color = if (isError) colors.crimsonBright else colors.textSecondary,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.testTag("hero_status_message_text"),
                    )
                }
            }

            // Open map interaction space
            Spacer(Modifier.weight(1f))

            // Bottom Stack: Node Detail Popup / Bottom Action Card + Free Quota Pill
            Box(
                modifier = Modifier.fillMaxWidth(),
                contentAlignment = Alignment.BottomCenter,
            ) {
                Column(
                    modifier = Modifier
                        .widthIn(max = 480.dp)
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    val popupServerCache = remember { HashMap<String, DesktopServerNode>() }
                    focusedServer?.let { popupServerCache[it.id] = it }
                    AnimatedContent(
                        targetState = focusedServer?.id,
                        transitionSpec = {
                            (
                                fadeIn(tween(durationMillis = 220, easing = FastOutSlowInEasing)) +
                                    slideInVertically(tween(durationMillis = 220, easing = FastOutSlowInEasing)) { it / 3 }
                                ) togetherWith (
                                fadeOut(tween(durationMillis = 170, easing = FastOutSlowInEasing)) +
                                    slideOutVertically(tween(durationMillis = 170, easing = FastOutSlowInEasing)) { -it / 3 }
                                ) using SizeTransform(clip = false) { _, _ -> snap() }
                        },
                        contentAlignment = Alignment.BottomCenter,
                        label = "desktop-map-node-popup",
                        modifier = Modifier.fillMaxWidth(),
                    ) { popupServerId ->
                        val popupServer = popupServerId?.let { popupServerCache[it] }
                        if (popupServer != null) {
                            DesktopMapNodeDetailPopup(
                                node = popupServer,
                                isCurrentlyConnectedToThisNode = isConnected && selectedServer?.id == popupServer.id,
                                isAnyConnected = isConnected,
                                isConnecting = isConnecting,
                                onConnect = { onConnectToNode(popupServer) },
                                onDisconnect = onDisconnect,
                                onClose = onDismissPopup,
                            )
                        } else {
                            DesktopMapModeBottomCard(
                                phase = uiState.connectionPhase,
                                connectedNode = if (isConnected) selectedServer else null,
                                quickTargetNode = if (uiState.autoSelectServer) optimalServer ?: selectedServer else selectedServer ?: optimalServer,
                                isAutoSelect = uiState.autoSelectServer,
                                telemetry = uiState.telemetry,
                                statusMessage = uiState.statusMessage,
                                killSwitchBlocked = uiState.killSwitchBlocked,
                                onQuickConnect = onQuickConnect,
                                onDisableKillSwitch = onDisableKillSwitch,
                                onCancelConnect = onCancelConnect,
                                onDisconnect = onDisconnect,
                                onConnectedCardClick = {
                                    selectedServer?.let(onServerDotClick)
                                },
                            )
                        }
                    }

                    if (!isPaid) {
                        DesktopMonthlyQuotaPill(
                            quota = uiState.quota,
                            onClick = onOpenPro,
                        )
                    }
                }
            }
        }
    }
}
