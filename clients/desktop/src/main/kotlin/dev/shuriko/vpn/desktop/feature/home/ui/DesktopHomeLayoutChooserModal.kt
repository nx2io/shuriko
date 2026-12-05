package dev.shuriko.vpn.desktop.feature.home.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PowerSettingsNew
import androidx.compose.material.icons.outlined.Public
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.desktop.app.model.DesktopHomeViewMode
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.ui.components.DesktopAnimatedModal
import dev.shuriko.vpn.desktop.core.ui.components.DesktopSelectionRadioCircle
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopActionButton
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopButtonTier
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens

/**
 * First-launch Home Layout Chooser modal matching Android's HomeLayoutChooserModal.
 */
@Composable
fun DesktopHomeLayoutChooserModal(
    visible: Boolean,
    initialMode: DesktopHomeViewMode,
    onConfirmMode: (DesktopHomeViewMode) -> Unit,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    var picked by remember(initialMode) { mutableStateOf(initialMode) }

    DesktopAnimatedModal(
        visible = visible,
        onDismissRequest = { onConfirmMode(picked) },
        maxWidth = 440.dp,
    ) {
        Text(
            text = desktopString("layout_onboarding_title"),
            style = MaterialTheme.typography.headlineMedium,
            color = colors.textPrimary,
        )
        Spacer(Modifier.height(6.dp))
        Text(
            text = desktopString("layout_onboarding_subtitle"),
            style = MaterialTheme.typography.bodySmall,
            color = colors.textMuted,
        )
        Spacer(Modifier.height(16.dp))

        LayoutOptionCard(
            icon = Icons.Outlined.Public,
            title = desktopString("layout_onboarding_map_title"),
            description = desktopString("layout_onboarding_map_desc"),
            selected = picked == DesktopHomeViewMode.MAP,
            onClick = { picked = DesktopHomeViewMode.MAP },
            testTag = "layout_chooser_map_card",
        )
        Spacer(Modifier.height(10.dp))
        LayoutOptionCard(
            icon = Icons.Filled.PowerSettingsNew,
            title = desktopString("layout_onboarding_simple_title"),
            description = desktopString("layout_onboarding_simple_desc"),
            selected = picked == DesktopHomeViewMode.SIMPLE,
            onClick = { picked = DesktopHomeViewMode.SIMPLE },
            testTag = "layout_chooser_simple_card",
        )

        Spacer(Modifier.height(20.dp))

        DesktopActionButton(
            text = desktopString("layout_onboarding_continue"),
            tier = DesktopButtonTier.HERO_PRIMARY,
            onClick = { onConfirmMode(picked) },
            testTag = "layout_chooser_continue_button",
        )
    }
}

@Composable
private fun LayoutOptionCard(
    icon: ImageVector,
    title: String,
    description: String,
    selected: Boolean,
    onClick: () -> Unit,
    testTag: String,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.large)
            .background(if (selected) colors.selectedRowTint else colors.surfaceLow)
            .border(
                width = if (selected) 1.5.dp else 1.dp,
                color = if (selected) colors.crimsonBright else colors.borderSubtle,
                shape = MaterialTheme.shapes.large,
            )
            .clickable(role = Role.RadioButton, onClick = onClick)
            .padding(14.dp)
            .testTag(testTag),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier
                .size(40.dp)
                .clip(CircleShape)
                .background(if (selected) colors.crimsonContainer else colors.surfaceHigh),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = if (selected) colors.crimsonBright else colors.textSecondary,
                modifier = Modifier.size(20.dp),
            )
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(text = title, style = MaterialTheme.typography.titleMedium, color = colors.textPrimary)
            Spacer(Modifier.height(2.dp))
            Text(text = description, style = MaterialTheme.typography.bodySmall, color = colors.textMuted)
        }
        Spacer(Modifier.width(10.dp))
        DesktopSelectionRadioCircle(
            selected = selected,
            size = 20.dp,
            iconSize = 13.dp,
            unselectedColor = colors.surface,
            unselectedBorderColor = colors.border,
            borderWidth = 1.dp,
        )
    }
}
