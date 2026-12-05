package dev.shuriko.vpn.desktop.core.platform

import androidx.compose.runtime.Composable
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.window.ApplicationScope
import androidx.compose.ui.window.Tray
import androidx.compose.ui.window.rememberTrayState
import dev.shuriko.vpn.desktop.core.ui.craft.drawShurikoLogo
import java.awt.Dimension
import java.awt.SystemTray
import java.awt.Window

/**
 * Checks whether the current desktop OS environment supports AWT [SystemTray].
 */
fun isDesktopSystemTraySupported(): Boolean =
    runCatching { SystemTray.isSupported() }.getOrDefault(false)

/**
 * Applies the enforced minimum window dimensions via AWT [Dimension].
 */
fun enforceMinimumWindowSize(
    window: Window,
    minWidthPx: Int = 380,
    minHeightPx: Int = 680,
) {
    window.minimumSize = Dimension(minWidthPx, minHeightPx)
}

/**
 * Desktop System Tray host providing quick connect/disconnect, window show/hide,
 * and full application exit controls while keeping the WireGuard tunnel alive in background.
 */
@Composable
fun ApplicationScope.DesktopTrayHost(
    traySupported: Boolean,
    iconPainter: Painter,
    isWindowVisible: Boolean,
    isConnected: Boolean,
    isBusy: Boolean,
    activeServerCountryName: String?,
    onToggleWindowVisibility: () -> Unit,
    onShowWindow: () -> Unit,
    onQuickConnect: () -> Unit,
    onCancelConnect: () -> Unit,
    onDisconnect: () -> Unit,
    onQuit: () -> Unit,
) {
    if (!traySupported) return

    val trayState = rememberTrayState()
    val tooltipText = when {
        isConnected && activeServerCountryName != null -> "Shuriko VPN · Protected ($activeServerCountryName)"
        isConnected -> "Shuriko VPN · Protected"
        isBusy -> "Shuriko VPN · Connecting…"
        else -> "Shuriko VPN · Disconnected"
    }

    Tray(
        state = trayState,
        icon = iconPainter,
        tooltip = tooltipText,
        onAction = onShowWindow,
        menu = {
            Item(
                text = if (isWindowVisible) "Hide Window" else "Open Shuriko VPN",
                onClick = onToggleWindowVisibility,
            )
            Separator()
            if (isConnected) {
                Item(
                    text = "Disconnect VPN",
                    onClick = onDisconnect,
                )
            } else {
                Item(
                    text = if (isBusy) "Cancel Connection" else "Quick Connect",
                    onClick = {
                        if (isBusy) onCancelConnect() else onQuickConnect()
                    },
                )
            }
            Separator()
            Item(
                text = "Quit Shuriko VPN",
                onClick = onQuit,
            )
        },
    )
}

/**
 * Dynamic status-colored vector tray & window icon painter reflecting active,
 * connecting, or disconnected tunnel states with the Shuriko shuriken emblem.
 */
class ShurikoTrayIconPainter(
    private val connected: Boolean,
    private val connecting: Boolean,
) : Painter() {
    override val intrinsicSize: Size = Size(64f, 64f)

    override fun DrawScope.onDraw() {
        val statusColor = when {
            connected -> Color(0xFF2ECC8A)
            connecting -> Color(0xFFE8A838)
            else -> Color(0xFFD4382A)
        }
        val bgColor = Color(0xFF141210)
        val center = Offset(size.width * 0.5f, size.height * 0.5f)
        val radius = size.minDimension * 0.48f

        drawCircle(color = bgColor, radius = radius, center = center)
        drawCircle(
            color = statusColor.copy(alpha = 0.85f),
            radius = radius * 0.90f,
            center = center,
            style = Stroke(width = size.minDimension * 0.065f),
        )
        val emblemSide = size.minDimension * 0.62f
        val emblemTopLeft = Offset(
            x = (size.width - emblemSide) * 0.5f,
            y = (size.height - emblemSide) * 0.5f,
        )
        drawShurikoLogo(
            color = if (connected || connecting) statusColor else Color(0xFFD4382A),
            topLeft = emblemTopLeft,
            boundsSize = Size(emblemSide, emblemSide),
        )
    }
}
