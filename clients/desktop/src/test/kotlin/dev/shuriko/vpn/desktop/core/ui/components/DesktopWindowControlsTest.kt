// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 KYRAZO LLC and contributors
// Additional terms under AGPL section 7 apply. See ADDITIONAL_TERMS.md.
package dev.shuriko.vpn.desktop.core.ui.components

import androidx.compose.ui.window.WindowPlacement
import java.awt.Rectangle
import kotlin.test.Test
import kotlin.test.assertEquals

class DesktopWindowControlsTest {

    @Test
    fun toggleFromFloatingMaximizes() {
        assertEquals(
            WindowPlacement.Maximized,
            DesktopWindowControls.placementAfterToggle(WindowPlacement.Floating),
        )
    }

    @Test
    fun toggleFromMaximizedRestoresFloating() {
        assertEquals(
            WindowPlacement.Floating,
            DesktopWindowControls.placementAfterToggle(WindowPlacement.Maximized),
        )
    }

    @Test
    fun toggleFromFullscreenMaximizesRatherThanFloating() {
        assertEquals(
            WindowPlacement.Maximized,
            DesktopWindowControls.placementAfterToggle(WindowPlacement.Fullscreen),
        )
    }

    @Test
    fun restoreUsesSavedBoundsWhenAvailable() {
        val saved = Rectangle(120, 80, 960, 720)
        val fallback = Rectangle(0, 0, 1920, 1080)
        assertEquals(saved, DesktopWindowControls.restoreBoundsAfterUnmaximize(saved, fallback))
    }

    @Test
    fun restoreFallsBackToCurrentBoundsWhenNothingWasSaved() {
        val fallback = Rectangle(0, 0, 1920, 1080)
        assertEquals(
            fallback,
            DesktopWindowControls.restoreBoundsAfterUnmaximize(null, fallback),
        )
    }
}
