package dev.shuriko.vpn.desktop.core.platform

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.painter.BitmapPainter
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.graphics.toComposeImageBitmap
import androidx.compose.ui.window.ApplicationScope
import androidx.compose.ui.window.Tray
import androidx.compose.ui.window.rememberTrayState
import dev.shuriko.vpn.desktop.core.i18n.DesktopAppLanguage
import dev.shuriko.vpn.desktop.core.i18n.DesktopStringsLoader
import dev.shuriko.vpn.desktop.core.ui.craft.drawShurikoLogo
import java.awt.Dimension
import java.awt.Image
import java.awt.SystemTray
import java.awt.Taskbar
import java.awt.Window
import java.awt.image.BufferedImage
import javax.imageio.ImageIO

/**
 * Checks whether the current desktop OS environment supports AWT [SystemTray].
 */
fun isDesktopSystemTraySupported(): Boolean =
    runCatching { SystemTray.isSupported() }.getOrDefault(false)

private const val DESKTOP_APP_ICON_RESOURCE = "icons/shuriko-app-icon.png"

private fun loadDesktopAppIconBufferedImage(): BufferedImage? = runCatching {
    val stream = Thread.currentThread().contextClassLoader
        ?.getResourceAsStream(DESKTOP_APP_ICON_RESOURCE)
        ?: object {}.javaClass.classLoader?.getResourceAsStream(DESKTOP_APP_ICON_RESOURCE)
    stream?.use { ImageIO.read(it) }
}.getOrNull()

/**
 * Loads the rounded dark Shuriko app icon as a Compose [Painter] for the desktop window.
 */
fun loadDesktopAppIconPainter(): Painter? = runCatching {
    loadDesktopAppIconBufferedImage()?.toComposeImageBitmap()?.let { BitmapPainter(it) }
}.getOrNull()

/**
 * Applies multi-resolution AWT window icon images (for Windows taskbar/Alt+Tab and Linux WMs)
 * and sets the OS taskbar/dock icon when supported (e.g. macOS Dock).
 */
fun applyDesktopAppWindowIcon(window: Window) {
    val base = loadDesktopAppIconBufferedImage() ?: return
    val sizes = listOf(16, 24, 32, 48, 64, 128, 256)
    val scaled: List<Image> = sizes.map { size ->
        base.getScaledInstance(size, size, Image.SCALE_SMOOTH)
    }
    runCatching { window.setIconImages(scaled) }
    runCatching {
        if (Taskbar.isTaskbarSupported()) {
            val taskbar = Taskbar.getTaskbar()
            if (taskbar.isSupported(Taskbar.Feature.ICON_IMAGE)) {
                taskbar.iconImage = base
            }
        }
    }
}

/**
 * Applies the enforced minimum window dimensions via AWT [Dimension].
 */
fun enforceMinimumWindowSize(
    window: Window,
    minWidthPx: Int = 640,
    minHeightPx: Int = 480,
) {
    window.minimumSize = Dimension(minWidthPx, minHeightPx)
}

/**
 * Desktop System Tray host providing quick connect/disconnect, window show/hide,
 * and full application exit controls while keeping the WireGuard tunnel alive in background.
 */
@Composable
fun ApplicationScope.DesktopTrayHost(
    appLanguage: DesktopAppLanguage,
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
    val trayBundle = remember(appLanguage) { DesktopStringsLoader.loadBundle(appLanguage) }
    val tooltipText = when {
        isConnected && activeServerCountryName != null ->
            trayBundle.get("tray_tooltip_protected_with_location", activeServerCountryName)
        isConnected -> trayBundle.get("tray_tooltip_protected")
        isBusy -> trayBundle.get("tray_tooltip_connecting")
        else -> trayBundle.get("tray_tooltip_disconnected")
    }

    Tray(
        state = trayState,
        icon = iconPainter,
        tooltip = tooltipText,
        onAction = onShowWindow,
        menu = {
            Item(
                text = if (isWindowVisible) {
                    trayBundle.get("tray_menu_hide_window")
                } else {
                    trayBundle.get("tray_menu_open_app")
                },
                onClick = onToggleWindowVisibility,
            )
            Separator()
            if (isConnected) {
                Item(
                    text = trayBundle.get("tray_menu_disconnect"),
                    onClick = onDisconnect,
                )
            } else {
                Item(
                    text = if (isBusy) {
                        trayBundle.get("tray_menu_cancel_connection")
                    } else {
                        trayBundle.get("tray_menu_quick_connect")
                    },
                    onClick = {
                        if (isBusy) onCancelConnect() else onQuickConnect()
                    },
                )
            }
            Separator()
            Item(
                text = trayBundle.get("tray_menu_quit"),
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
