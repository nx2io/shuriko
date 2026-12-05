package dev.shuriko.vpn.desktop.feature.auth.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens

@Composable
internal fun AuthModeTab(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
    testTag: String,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    Box(
        modifier = modifier
            .clip(MaterialTheme.shapes.small)
            .background(if (selected) colors.surface else colors.surfaceLow)
            .border(
                width = if (selected) 1.dp else 0.dp,
                color = if (selected) colors.border else colors.surfaceLow,
                shape = MaterialTheme.shapes.small,
            )
            .clickable(role = Role.Tab, onClick = onClick)
            .padding(vertical = 7.dp)
            .testTag(testTag),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.titleSmall,
            color = if (selected) colors.textPrimary else colors.textMuted,
            maxLines = 1,
        )
    }
}

@Composable
internal fun AuthFeaturePill(text: String) {
    val colors = ShurikoDesktopThemeTokens.colors
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(999.dp))
            .background(colors.surface)
            .border(1.dp, colors.borderSubtle, RoundedCornerShape(999.dp))
            .padding(horizontal = 10.dp, vertical = 5.dp),
    ) {
        Text(
            text = text,
            style = MaterialTheme.typography.labelSmall,
            color = colors.textSecondary,
        )
    }
}
