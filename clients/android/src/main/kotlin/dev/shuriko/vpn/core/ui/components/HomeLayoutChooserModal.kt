package dev.shuriko.vpn.core.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.outlined.Public
import androidx.compose.material.icons.outlined.RadioButtonChecked
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import dev.shuriko.vpn.feature.home.model.HomeViewMode

/**
 * One-time first-entry modal prompting the user to select their preferred Home Layout
 * (Interactive Map or Simple Dial). Choice is persisted and can always be changed later in Settings.
 */
@Composable
fun HomeLayoutChooserModal(
    visible: Boolean,
    initialMode: HomeViewMode,
    onConfirmSelection: (HomeViewMode) -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    var selectedMode by rememberSaveable(visible) { mutableStateOf(initialMode) }

    ShurikoAnimatedModal(
        visible = visible,
        onDismissRequest = { onConfirmSelection(selectedMode) },
        dismissOnBackPress = false,
        dismissOnClickOutside = false,
        title = stringResource(R.string.layout_onboarding_title),
        actionsArrangement = Arrangement.Center,
        content = {
            Text(
                text = stringResource(R.string.layout_onboarding_subtitle),
                style = MaterialTheme.typography.bodySmall,
                color = colors.textSecondary,
            )

            Spacer(Modifier.height(dimens.lg))

            Column(
                modifier = Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(dimens.md),
            ) {
                LayoutChoiceCard(
                    icon = Icons.Outlined.Public,
                    title = stringResource(R.string.layout_onboarding_map_title),
                    description = stringResource(R.string.layout_onboarding_map_desc),
                    selected = selectedMode == HomeViewMode.MAP,
                    onClick = { selectedMode = HomeViewMode.MAP },
                    testTagName = "layout_onboarding_option_map",
                )

                LayoutChoiceCard(
                    icon = Icons.Outlined.RadioButtonChecked,
                    title = stringResource(R.string.layout_onboarding_simple_title),
                    description = stringResource(R.string.layout_onboarding_simple_desc),
                    selected = selectedMode == HomeViewMode.SIMPLE,
                    onClick = { selectedMode = HomeViewMode.SIMPLE },
                    testTagName = "layout_onboarding_option_simple",
                )
            }
        },
        actions = {
            ShurikoActionButton(
                text = stringResource(R.string.layout_onboarding_continue),
                onClick = { onConfirmSelection(selectedMode) },
                style = ShurikoButtonStyle.PRIMARY,
                modifier = Modifier.testTag("layout_onboarding_continue_button"),
            )
        },
    )
}

@Composable
private fun LayoutChoiceCard(
    icon: ImageVector,
    title: String,
    description: String,
    selected: Boolean,
    onClick: () -> Unit,
    testTagName: String,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = 68.dp)
            .clip(MaterialTheme.shapes.medium)
            .background(if (selected) colors.crimsonContainer.copy(alpha = 0.55f) else colors.surfaceLow)
            .border(
                width = if (selected) dimens.activeBorder else dimens.hairlineBorder,
                color = if (selected) colors.crimsonBright else colors.borderSubtle,
                shape = MaterialTheme.shapes.medium,
            )
            .clickable(
                role = Role.RadioButton,
                onClick = onClick,
            )
            .padding(dimens.cardPaddingCompact)
            .testTag(testTagName),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier
                .size(40.dp)
                .clip(MaterialTheme.shapes.small)
                .background(if (selected) colors.crimson else colors.surfaceHigh)
                .border(
                    width = dimens.hairlineBorder,
                    color = if (selected) colors.crimson else colors.borderSubtle,
                    shape = MaterialTheme.shapes.small,
                ),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = if (selected) Color.White else colors.textSecondary,
                modifier = Modifier.size(20.dp),
            )
        }

        Spacer(Modifier.width(dimens.md))

        Column(Modifier.weight(1f)) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleSmall,
                color = colors.textPrimary,
            )
            Spacer(Modifier.height(2.dp))
            Text(
                text = description,
                style = MaterialTheme.typography.bodySmall,
                color = colors.textSecondary,
            )
        }

        Spacer(Modifier.width(dimens.sm))

        Box(
            modifier = Modifier
                .size(22.dp)
                .clip(MaterialTheme.shapes.extraSmall)
                .background(if (selected) colors.crimson else Color.Transparent)
                .border(
                    width = if (selected) 0.dp else dimens.hairlineBorder,
                    color = if (selected) Color.Transparent else colors.border,
                    shape = MaterialTheme.shapes.extraSmall,
                ),
            contentAlignment = Alignment.Center,
        ) {
            if (selected) {
                Icon(
                    imageVector = Icons.Filled.Check,
                    contentDescription = null,
                    tint = Color.White,
                    modifier = Modifier.size(14.dp),
                )
            }
        }
    }
}
