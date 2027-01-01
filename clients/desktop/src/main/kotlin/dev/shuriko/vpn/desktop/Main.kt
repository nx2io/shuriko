// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 KYRAZO LLC and contributors
// Additional terms under AGPL section 7 apply. See ADDITIONAL_TERMS.md.
package dev.shuriko.vpn.desktop

import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Window
import androidx.compose.ui.window.WindowPosition
import androidx.compose.ui.window.application
import androidx.compose.ui.window.rememberWindowState
import dev.shuriko.vpn.desktop.app.DesktopAppController
import dev.shuriko.vpn.desktop.app.ShurikoDesktopApp
import dev.shuriko.vpn.desktop.app.model.DesktopConnectionPhase
import dev.shuriko.vpn.desktop.core.i18n.DesktopStringsLoader
import dev.shuriko.vpn.desktop.core.platform.DesktopCrashReporter
import dev.shuriko.vpn.desktop.core.platform.DesktopSingleInstanceGuard
import dev.shuriko.vpn.desktop.core.platform.DesktopTrayHost
import dev.shuriko.vpn.desktop.core.platform.ShurikoTrayIconPainter
import dev.shuriko.vpn.desktop.core.platform.applyDesktopAppWindowIcon
import dev.shuriko.vpn.desktop.core.platform.enforceMinimumWindowSize
import dev.shuriko.vpn.desktop.core.platform.isDesktopSystemTraySupported
import dev.shuriko.vpn.desktop.core.platform.loadDesktopAppIconPainter
import dev.shuriko.vpn.desktop.core.ui.components.DesktopTitleBarLabels
import dev.shuriko.vpn.desktop.core.ui.components.DesktopWindowChrome
import dev.shuriko.vpn.desktop.core.ui.theme.DarkShurikoDesktopPalette
import dev.shuriko.vpn.desktop.core.ui.theme.LightShurikoDesktopPalette
import dev.shuriko.vpn.desktop.core.ui.theme.resolveDesktopDarkTheme

/**
 * Entry point for the Shuriko VPN Desktop application (Windows, macOS & Linux).
 * - 4:3 default desktop window (960x720dp) with enforced 4:3 minimum size (640x480dp).
 * - Uses a split-pane desktop layout when >= 840dp wide and collapses cleanly when narrower.
 * - Closing the window hides it to the system tray while keeping the WireGuard tunnel connected.
 * - Only one instance owns the tray icon; later launches hand focus back to it.
 */
fun main() {
    val instanceGuard = DesktopSingleInstanceGuard()
    if (!instanceGuard.acquire()) {
        // A running instance already owns the tray icon. Ask it to surface its
        // window and exit instead of adding another identical tray icon.
        instanceGuard.requestShowWindow()
        instanceGuard.release()
        return
    }
    application {
        val controller = remember {
            DesktopAppController().also {
                DesktopCrashReporter.fromBuild { it.client.diagnosticsEnabled }.install()
            }
        }
        val uiState by controller.uiState.collectAsState()
        val traySupported = remember { isDesktopSystemTraySupported() }
        var isWindowVisible by remember { mutableStateOf(true) }

        val windowState = rememberWindowState(
            size = DpSize(960.dp, 720.dp),
            position = WindowPosition(Alignment.Center),
        )

        val isConnected = uiState.connectionPhase == DesktopConnectionPhase.ACTIVE
        val isBusy = uiState.connectionPhase == DesktopConnectionPhase.PREPARING ||
            uiState.connectionPhase == DesktopConnectionPhase.STARTING
        val appLanguage = uiState.appLanguage
        val trayBundle = remember(appLanguage) { DesktopStringsLoader.loadBundle(appLanguage) }
        val activeServer = controller.effectiveSelectedServer(uiState)
        val activeServerCountryName = activeServer?.localizedCountryName(
            trayBundle.locale,
            trayBundle.get("home_local_relay"),
        )
        val appWindowIconPainter = remember { loadDesktopAppIconPainter() }
        val trayIconPainter = remember(isConnected, isBusy) {
            ShurikoTrayIconPainter(connected = isConnected, connecting = isBusy)
        }
        val titleBarPalette = remember(uiState.themeMode) {
            if (resolveDesktopDarkTheme(uiState.themeMode)) {
                DarkShurikoDesktopPalette
            } else {
                LightShurikoDesktopPalette
            }
        }
        val titleBarLabels = remember(trayBundle) {
            DesktopTitleBarLabels(
                minimize = trayBundle.get("window_action_minimize"),
                maximize = trayBundle.get("window_action_maximize"),
                restore = trayBundle.get("window_action_restore"),
                close = trayBundle.get("window_action_close"),
            )
        }
        var isQuitting by remember { mutableStateOf(false) }
        val requestQuit: () -> Unit = {
            if (!isQuitting) {
                isQuitting = true
                isWindowVisible = false
                controller.shutdownAndExit {
                    instanceGuard.release()
                    exitApplication()
                }
            }
        }

        // Close button on the custom title bar mirrors the native close behavior:
        // hide to tray where supported, otherwise quit the app.
        val requestWindowClose: () -> Unit = {
            if (traySupported) {
                isWindowVisible = false
            } else {
                requestQuit()
            }
        }

        // Surface the window when another launch asks this instance to come forward.
        LaunchedEffect(instanceGuard) {
            instanceGuard.showRequests.collect {
                isWindowVisible = true
            }
        }

        DesktopTrayHost(
            appLanguage = appLanguage,
            traySupported = traySupported,
            iconPainter = trayIconPainter,
            isWindowVisible = isWindowVisible,
            isConnected = isConnected,
            isBusy = isBusy,
            activeServerCountryName = activeServerCountryName,
            onToggleWindowVisibility = { isWindowVisible = !isWindowVisible },
            onShowWindow = { isWindowVisible = true },
            onQuickConnect = controller::quickConnect,
            onCancelConnect = controller::cancelConnect,
            onDisconnect = controller::disconnect,
            onQuit = requestQuit,
        )

        Window(
            onCloseRequest = requestWindowClose,
            visible = isWindowVisible,
            title = "Shuriko VPN",
            icon = appWindowIconPainter ?: trayIconPainter,
            state = windowState,
            undecorated = true,
        ) {
            LaunchedEffect(window) {
                enforceMinimumWindowSize(window)
                applyDesktopAppWindowIcon(window)
                // Widens the built-in AWT undecorated window resizer grab area on the window edges.
                window.undecoratedResizerThickness = 8.dp
            }
            DesktopWindowChrome(
                palette = titleBarPalette,
                labels = titleBarLabels,
                onCloseRequest = requestWindowClose,
            ) {
                ShurikoDesktopApp(controller = controller)
            }
        }
    }
}
