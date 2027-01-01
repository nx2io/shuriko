// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 KYRAZO LLC and contributors
// Additional terms under AGPL section 7 apply. See ADDITIONAL_TERMS.md.
package dev.shuriko.vpn.desktop.core.ui.components

import androidx.compose.runtime.MutableState
import androidx.compose.ui.awt.ComposeWindow
import androidx.compose.ui.window.WindowPlacement
import java.awt.Rectangle

/**
 * Pure placement math for the custom desktop title bar, kept free of Compose
 * composition so it stays unit-testable.
 */
object DesktopWindowControls {

    /**
     * Returns the placement a window should move to when the maximize/restore
     * affordance (button or title bar double-click) is triggered.
     */
    fun placementAfterToggle(current: WindowPlacement): WindowPlacement =
        if (current == WindowPlacement.Maximized) WindowPlacement.Floating else WindowPlacement.Maximized

    /**
     * Bounds applied when leaving maximized state. Falls back to the current bounds
     * when no pre-maximize rectangle was captured.
     */
    fun restoreBoundsAfterUnmaximize(saved: Rectangle?, fallback: Rectangle): Rectangle =
        saved ?: fallback
}

/**
 * Toggles the owning [window] between floating and maximized placement. Captures the
 * floating bounds before maximizing so restoring returns the window to the size and
 * position it had before, mirroring native title bar behavior.
 */
internal fun toggleWindowMaximized(
    window: ComposeWindow,
    savedFloatingBounds: MutableState<Rectangle?>,
) {
    val target = DesktopWindowControls.placementAfterToggle(window.placement)
    if (target == WindowPlacement.Maximized) {
        savedFloatingBounds.value = window.bounds
        window.placement = WindowPlacement.Maximized
    } else {
        window.placement = WindowPlacement.Floating
        window.bounds = DesktopWindowControls.restoreBoundsAfterUnmaximize(
            saved = savedFloatingBounds.value,
            fallback = window.bounds,
        )
        savedFloatingBounds.value = null
    }
}
