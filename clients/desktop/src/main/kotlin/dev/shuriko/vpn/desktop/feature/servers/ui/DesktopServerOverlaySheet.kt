package dev.shuriko.vpn.desktop.feature.servers.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.desktop.app.model.DesktopAppUiState
import dev.shuriko.vpn.desktop.app.model.DesktopServerFilter
import dev.shuriko.vpn.desktop.app.model.DesktopServerNode
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens

/**
 * Slide-up modal sheet overlay for compact windows matching Android's SimpleServerBottomSheet.
 */
@Composable
fun DesktopServerOverlaySheet(
    visible: Boolean,
    uiState: DesktopAppUiState,
    optimalServer: DesktopServerNode?,
    onSearchChange: (String) -> Unit,
    onFilterChange: (DesktopServerFilter) -> Unit,
    onRefresh: () -> Unit,
    onSelectAuto: () -> Unit,
    onSelectServer: (DesktopServerNode) -> Unit,
    onDismiss: () -> Unit,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    AnimatedVisibility(
        visible = visible,
        enter = fadeIn(),
        exit = fadeOut(),
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(colors.modalScrim)
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    onClick = onDismiss,
                ),
            contentAlignment = Alignment.BottomCenter,
        ) {
            AnimatedVisibility(
                visible = visible,
                enter = slideInVertically { it },
                exit = slideOutVertically { it },
            ) {
                Column(
                    modifier = Modifier
                        .widthIn(max = 560.dp)
                        .fillMaxWidth()
                        .fillMaxHeight(0.84f)
                        .clip(RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp))
                        .background(colors.canvas)
                        .border(
                            width = 1.dp,
                            color = colors.cardHighlight,
                            shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp),
                        )
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            onClick = {},
                        ),
                ) {
                    // Drag handle visual cue
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(top = 10.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Box(
                            modifier = Modifier
                                .width(36.dp)
                                .height(4.dp)
                                .clip(RoundedCornerShape(999.dp))
                                .background(colors.borderStrong),
                        )
                    }

                    DesktopLocationsPanel(
                        serversState = uiState.serversState,
                        servers = uiState.servers,
                        optimalServer = optimalServer,
                        selectedServerId = uiState.selectedServerId,
                        autoSelectServer = uiState.autoSelectServer,
                        searchQuery = uiState.serverSearchQuery,
                        filter = uiState.serverFilter,
                        userPlan = uiState.plan,
                        onSearchChange = onSearchChange,
                        onFilterChange = onFilterChange,
                        onRefresh = onRefresh,
                        onSelectAuto = {
                            onSelectAuto()
                            onDismiss()
                        },
                        onSelectServer = { node ->
                            onSelectServer(node)
                            onDismiss()
                        },
                        onClose = onDismiss,
                    )
                }
            }
        }
    }
}
