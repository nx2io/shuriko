// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 KYRAZO LLC and contributors
// Additional terms under AGPL section 7 apply. See ADDITIONAL_TERMS.md.
package dev.shuriko.vpn.desktop.core.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.hoverable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsHoveredAsState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.window.WindowDraggableArea
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.FilterNone
import androidx.compose.material.icons.filled.Maximize
import androidx.compose.material.icons.filled.Minimize
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.FrameWindowScope
import androidx.compose.ui.window.WindowPlacement
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopColors

/** Height of the custom title bar, exposed so sibling panels can reserve the same space. */
val TITLE_BAR_HEIGHT: Dp = 36.dp

/**
 * Localized labels for the custom window title bar controls, resolved from the
 * active string bundle so screen readers announce the window actions correctly.
 */
@Immutable
data class DesktopTitleBarLabels(
    val minimize: String,
    val maximize: String,
    val restore: String,
    val close: String,
)

/**
 * Custom title bar that floats over the window content. The content fills the full
 * window (including behind the bar), so the map gradient and the right panel both
 * scroll/layout without a hard top boundary — the panel adds padding(top =
 * TITLE_BAR_HEIGHT) separately, and the map's existing top gradient already covers
 * this zone.
 *
 * The title bar itself has a transparent background so it blends into whatever
 * surface is beneath it (canvas on the right panel, map gradient on the left).
 * Only the window-control buttons carry their own hover backgrounds.
 *
 * The settings drawer slides in from the left over the full window, including this
 * bar, which is the correct behavior (settings covers everything).
 */
@Composable
fun FrameWindowScope.DesktopWindowChrome(
    palette: ShurikoDesktopColors,
    labels: DesktopTitleBarLabels,
    onCloseRequest: () -> Unit,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    val isMaximized = window.placement == WindowPlacement.Maximized
    val savedFloatingBounds = remember { mutableStateOf<java.awt.Rectangle?>(null) }

    Box(modifier = modifier.fillMaxSize()) {
        // Screen content occupies the full window; the title bar floats above it.
        content()

        // Title bar row — transparent background, floats over the content.
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(TITLE_BAR_HEIGHT)
                .align(Alignment.TopStart),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            // Draggable zone — double-click toggles maximize.
            WindowDraggableArea(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxHeight()
                    .pointerInput(Unit) {
                        detectTapGestures(
                            onDoubleTap = {
                                toggleWindowMaximized(window, savedFloatingBounds)
                            },
                        )
                    },
            ) {
                // Intentionally empty drag target — no logo/title here so the
                // map view and the top bar inside the screen can own that space.
                Box(Modifier.fillMaxSize())
            }

            // Window control buttons — right-aligned, canvas background to match the
            // right panel's surface color and avoid a floating transparent strip.
            Row(
                modifier = Modifier
                    .fillMaxHeight()
                    .background(palette.canvas),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                DesktopTitleBarButton(
                    icon = Icons.Filled.Minimize,
                    contentDescription = labels.minimize,
                    palette = palette,
                    onClick = { window.isMinimized = true },
                )
                DesktopTitleBarButton(
                    icon = if (isMaximized) Icons.Filled.FilterNone else Icons.Filled.Maximize,
                    contentDescription = if (isMaximized) labels.restore else labels.maximize,
                    palette = palette,
                    onClick = { toggleWindowMaximized(window, savedFloatingBounds) },
                )
                DesktopTitleBarButton(
                    icon = Icons.Filled.Close,
                    contentDescription = labels.close,
                    palette = palette,
                    isClose = true,
                    onClick = onCloseRequest,
                )
            }
        }
    }
}

@Composable
private fun DesktopTitleBarButton(
    icon: ImageVector,
    contentDescription: String,
    palette: ShurikoDesktopColors,
    isClose: Boolean = false,
    onClick: () -> Unit,
) {
    val interactionSource = remember { MutableInteractionSource() }
    val isHovered by interactionSource.collectIsHoveredAsState()
    val backgroundColor = when {
        isClose && isHovered -> palette.crimson
        isHovered -> palette.surfaceHighest
        else -> Color.Transparent
    }
    val iconTint = if (isClose && isHovered) Color.White else palette.textPrimary

    Box(
        modifier = Modifier
            .width(TITLE_BAR_BUTTON_WIDTH)
            .fillMaxHeight()
            .background(backgroundColor)
            .hoverable(interactionSource)
            .clickable(
                interactionSource = interactionSource,
                indication = null,
                onClick = onClick,
            ),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            imageVector = icon,
            contentDescription = contentDescription,
            tint = iconTint,
            modifier = Modifier.size(TITLE_BAR_BUTTON_ICON_SIZE),
        )
    }
}

private val TITLE_BAR_LEADING_PADDING = 14.dp
private val TITLE_BAR_LOGO_SIZE = 18.dp
private val TITLE_BAR_LOGO_SPACING = 10.dp
private val TITLE_BAR_BUTTON_WIDTH: Dp = 46.dp
private val TITLE_BAR_BUTTON_ICON_SIZE = 16.dp
