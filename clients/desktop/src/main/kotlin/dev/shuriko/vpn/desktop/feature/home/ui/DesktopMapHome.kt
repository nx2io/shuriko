package dev.shuriko.vpn.desktop.feature.home.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.desktop.app.model.DesktopAppUiState
import dev.shuriko.vpn.desktop.app.model.DesktopConnectionPhase
import dev.shuriko.vpn.desktop.app.model.DesktopServerNode
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.ui.components.DesktopConnectionStatusChip
import dev.shuriko.vpn.desktop.core.ui.components.DesktopHomeTopBar
import dev.shuriko.vpn.desktop.core.ui.components.DesktopMonthlyQuotaPill
import dev.shuriko.vpn.desktop.core.ui.components.DesktopStatusWarningBanner
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens
import dev.shuriko.vpn.desktop.feature.home.map.DesktopInteractiveWorldMap
import dev.shuriko.vpn.format.formatDurationHms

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
    val isPaid = uiState.plan == "paid"
    val isConnected = uiState.connectionPhase == DesktopConnectionPhase.ACTIVE
    val isConnecting = uiState.connectionPhase == DesktopConnectionPhase.PREPARING ||
        uiState.connectionPhase == DesktopConnectionPhase.STARTING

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

        // 2. Floating Top Bar + Status Chip + Optional Free Quota Pill
        Column(
            modifier = Modifier
                .align(Alignment.TopCenter)
                .widthIn(max = 520.dp)
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 12.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            DesktopHomeTopBar(
                isPaid = isPaid,
                onOpenPro = onOpenPro,
                onOpenSettings = onOpenSettings,
                glassBackdrop = true,
            )

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                DesktopConnectionStatusChip(phase = uiState.connectionPhase)
                if (isConnected) {
                    Box(
                        modifier = Modifier
                            .clip(MaterialTheme.shapes.extraSmall)
                            .background(colors.glassSurface)
                            .border(1.dp, colors.border, MaterialTheme.shapes.extraSmall)
                            .padding(horizontal = 10.dp, vertical = 5.dp),
                    ) {
                        Text(
                            text = formatDurationHms(uiState.telemetry.durationSec),
                            style = MaterialTheme.typography.labelMedium,
                            color = colors.textPrimary,
                            maxLines = 1,
                        )
                    }
                }
            }

            if (!isPaid) {
                DesktopMonthlyQuotaPill(
                    quota = uiState.quota,
                    onClick = onOpenPro,
                    modifier = Modifier.widthIn(max = 420.dp),
                )
            }

            if (uiState.warnSoon && isConnected) {
                DesktopStatusWarningBanner(
                    message = desktopString("home_warn_soon_banner"),
                    modifier = Modifier.widthIn(max = 420.dp),
                )
            } else if (uiState.connectionPhase == DesktopConnectionPhase.ERROR && uiState.statusMessage.isNotBlank()) {
                DesktopStatusWarningBanner(
                    message = uiState.statusMessage,
                    isError = true,
                    modifier = Modifier.widthIn(max = 420.dp),
                )
            }
        }

        // 3. Bottom Stack: Node Detail Popup (when a map dot is focused) + Bottom Action Card
        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .widthIn(max = 480.dp)
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            AnimatedVisibility(
                visible = focusedServer != null,
                enter = fadeIn() + slideInVertically { it / 3 },
                exit = fadeOut() + slideOutVertically { it / 3 },
            ) {
                if (focusedServer != null) {
                    DesktopMapNodeDetailPopup(
                        node = focusedServer,
                        isCurrentlyConnectedToThisNode = isConnected && selectedServer?.id == focusedServer.id,
                        isAnyConnected = isConnected,
                        isConnecting = isConnecting,
                        onConnect = { onConnectToNode(focusedServer) },
                        onDisconnect = onDisconnect,
                        onClose = onDismissPopup,
                    )
                }
            }

            DesktopMapModeBottomCard(
                phase = uiState.connectionPhase,
                connectedNode = if (isConnected) selectedServer else null,
                quickTargetNode = if (uiState.autoSelectServer) optimalServer ?: selectedServer else selectedServer ?: optimalServer,
                telemetry = uiState.telemetry,
                showLocationsTrigger = showLocationsTrigger,
                onQuickConnect = onQuickConnect,
                onCancelConnect = onCancelConnect,
                onDisconnect = onDisconnect,
                onOpenLocations = onOpenLocations,
            )
        }
    }
}
