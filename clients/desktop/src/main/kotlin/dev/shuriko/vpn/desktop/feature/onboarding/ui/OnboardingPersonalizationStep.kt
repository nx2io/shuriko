package dev.shuriko.vpn.desktop.feature.onboarding.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.material.icons.outlined.Flight
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.PlayCircle
import androidx.compose.material.icons.outlined.SportsEsports
import androidx.compose.material.icons.outlined.Wifi
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.desktop.app.model.DesktopVpnUseCase
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.ui.components.DesktopSelectionRadioCircle
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopActionButton
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopButtonTier
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens

@Composable
internal fun OnboardingPersonalizationStep(
    selected: Set<DesktopVpnUseCase>,
    onToggle: (DesktopVpnUseCase) -> Unit,
    onContinue: () -> Unit,
    onSkip: () -> Unit,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    Text(
        text = desktopString("onboarding_goals_title"),
        style = MaterialTheme.typography.headlineLarge,
        color = colors.textPrimary,
        textAlign = TextAlign.Center,
    )
    Spacer(Modifier.height(8.dp))
    Text(
        text = desktopString("onboarding_goals_subtitle"),
        style = MaterialTheme.typography.bodyMedium,
        color = colors.textSecondary,
        textAlign = TextAlign.Center,
    )
    Spacer(Modifier.height(18.dp))

    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        DesktopVpnUseCase.entries.forEach { useCase ->
            val isSelected = useCase in selected
            val icon = when (useCase) {
                DesktopVpnUseCase.STREAMING -> Icons.Outlined.PlayCircle
                DesktopVpnUseCase.TRAVEL -> Icons.Outlined.Flight
                DesktopVpnUseCase.PUBLIC_WIFI -> Icons.Outlined.Wifi
                DesktopVpnUseCase.PRIVACY -> Icons.Outlined.Lock
                DesktopVpnUseCase.GAMING -> Icons.Outlined.SportsEsports
            }
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(MaterialTheme.shapes.large)
                    .background(if (isSelected) colors.selectedRowTint else colors.surface)
                    .border(
                        width = if (isSelected) 1.5.dp else 1.dp,
                        color = if (isSelected) colors.crimsonBright.copy(alpha = 0.75f) else colors.borderSubtle,
                        shape = MaterialTheme.shapes.large,
                    )
                    .clickable(role = Role.Checkbox) { onToggle(useCase) }
                    .padding(horizontal = 14.dp, vertical = 12.dp)
                    .testTag("onboarding_goal_${useCase.id}"),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    modifier = Modifier
                        .size(38.dp)
                        .clip(CircleShape)
                        .background(if (isSelected) colors.crimsonContainer else colors.surfaceHigh),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = icon,
                        contentDescription = null,
                        tint = if (isSelected) colors.crimsonBright else colors.textSecondary,
                        modifier = Modifier.size(20.dp),
                    )
                }
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(
                        text = desktopString(useCase.titleKey),
                        style = MaterialTheme.typography.titleMedium,
                        color = colors.textPrimary,
                    )
                    Text(
                        text = desktopString(useCase.descKey),
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.textMuted,
                    )
                }
                Spacer(Modifier.width(10.dp))
                DesktopSelectionRadioCircle(
                    selected = isSelected,
                    size = 22.dp,
                    iconSize = 14.dp,
                    unselectedColor = colors.surfaceLow,
                    unselectedBorderColor = colors.border,
                    borderWidth = 1.dp,
                )
            }
        }
    }

    Spacer(Modifier.height(22.dp))

    DesktopActionButton(
        text = desktopString("onboarding_continue"),
        tier = DesktopButtonTier.HERO_PRIMARY,
        onClick = onContinue,
        testTag = "onboarding_goals_continue_button",
    )
    Spacer(Modifier.height(6.dp))
    DesktopActionButton(
        text = desktopString("onboarding_skip"),
        tier = DesktopButtonTier.QUIET_TEXT,
        onClick = onSkip,
        testTag = "onboarding_goals_skip_button",
    )
}
