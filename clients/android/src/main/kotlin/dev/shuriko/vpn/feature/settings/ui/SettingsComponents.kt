package dev.shuriko.vpn.feature.settings.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.outlined.BatterySaver
import androidx.compose.material.icons.outlined.WorkspacePremium
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme

/**
 * Full-bleed row padding applied after [clickable], matching the desktop settings rows.
 * The ripple then covers the card width. Content stays inset by the card padding.
 */
internal fun Modifier.settingsRowPadding(): Modifier = composed {
    val dimens = ShurikoTheme.dimens
    padding(horizontal = dimens.cardPadding, vertical = dimens.xl)
}

/** Inset for controls that are not themselves the ripple target (segmented selectors, badges). */
internal fun Modifier.settingsHorizontalInset(): Modifier = composed {
    val dimens = ShurikoTheme.dimens
    padding(horizontal = dimens.cardPadding)
}

internal enum class ActiveSettingsPicker {
    NONE,
    LANGUAGE,
    PROTOCOL,
    LOCAL_NETWORK,
    DNS_SERVERS,
    SPLIT_TUNNELING,
}

@Composable
internal fun SettingsSection(
    title: String? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    Column(Modifier.fillMaxWidth()) {
        if (title != null) {
            Text(
                text = title,
                style = MaterialTheme.typography.labelMedium,
                color = colors.textMuted,
                modifier = Modifier.padding(bottom = dimens.sm, start = dimens.xs),
            )
        }
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(MaterialTheme.shapes.large)
                .background(colors.surface)
                .border(
                    width = dimens.hairlineBorder,
                    color = colors.cardHighlight,
                    shape = MaterialTheme.shapes.large,
                ),
            content = content,
        )
    }
}

@Composable
internal fun SettingsOptionRow(
    icon: ImageVector,
    title: String,
    selectedValue: String,
    description: String,
    testTag: String,
    onClick: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = dimens.settingsRowMinHeight)
            .clickable(
                role = Role.Button,
                onClickLabel = title,
                onClick = onClick,
            )
            .settingsRowPadding()
            .testTag(testTag),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        SettingsIconBadge(
            icon = icon,
            tint = colors.textSecondary,
            containerColor = colors.surfaceHigh,
        )
        Spacer(Modifier.width(dimens.lg))
        Column(Modifier.weight(1f)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleMedium,
                    color = colors.textPrimary,
                    modifier = Modifier.weight(1f, fill = false),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(Modifier.width(dimens.md))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    if (selectedValue.isNotEmpty()) {
                        Text(
                            text = selectedValue,
                            style = MaterialTheme.typography.labelLarge,
                            color = colors.crimsonBright,
                            maxLines = 1,
                            softWrap = false,
                        )
                        Spacer(Modifier.width(dimens.xxs))
                    }
                    Icon(
                        imageVector = Icons.AutoMirrored.Filled.KeyboardArrowRight,
                        contentDescription = null,
                        tint = colors.textFaint,
                        modifier = Modifier.size(dimens.inlineIconMedium),
                    )
                }
            }
            Spacer(Modifier.height(dimens.xxs))
            Text(
                text = description,
                style = MaterialTheme.typography.bodySmall,
                color = colors.textMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
internal fun SettingsIconBadge(
    icon: ImageVector,
    tint: Color,
    containerColor: Color,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    Box(
        modifier = Modifier
            .size(dimens.settingsIconBadgeSize)
            .clip(MaterialTheme.shapes.small)
            .background(containerColor)
            .border(
                width = dimens.hairlineBorder,
                color = colors.borderSubtle,
                shape = MaterialTheme.shapes.small,
            ),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = tint,
            modifier = Modifier.size(dimens.inlineIconMedium),
        )
    }
}

@Composable
internal fun SettingsBatteryWarningBanner(
    onFixClick: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val title = stringResource(R.string.settings_battery_warning_title)

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.large)
            .background(colors.amberContainer)
            .border(
                width = dimens.hairlineBorder,
                color = colors.amber.copy(alpha = 0.42f),
                shape = MaterialTheme.shapes.large,
            )
            .clickable(
                role = Role.Button,
                onClickLabel = title,
                onClick = onFixClick,
            )
            .padding(horizontal = dimens.cardPadding, vertical = dimens.xl)
            .testTag("settings_battery_optimization_row"),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        SettingsIconBadge(
            icon = Icons.Outlined.BatterySaver,
            tint = colors.amber,
            containerColor = colors.amber.copy(alpha = 0.14f),
        )
        Spacer(Modifier.width(dimens.lg))
        Column(Modifier.weight(1f)) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium,
                color = colors.textPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(Modifier.height(dimens.xxs))
            Text(
                text = stringResource(R.string.settings_battery_warning_desc),
                style = MaterialTheme.typography.bodySmall,
                color = colors.textSecondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Spacer(Modifier.width(dimens.md))
        Box(
            modifier = Modifier
                .clip(MaterialTheme.shapes.small)
                .background(colors.amber)
                .padding(horizontal = dimens.xl, vertical = dimens.sm)
                .testTag("settings_battery_optimization_badge"),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = stringResource(R.string.settings_battery_warning_action),
                style = MaterialTheme.typography.labelLarge,
                color = if (colors.isDark) colors.canvas else Color.White,
                maxLines = 1,
                softWrap = false,
            )
        }
    }
}

@Composable
internal fun SettingsPlanCard(
    isPaid: Boolean,
    onClick: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val title = if (isPaid) {
        stringResource(R.string.settings_plan_pro_title)
    } else {
        stringResource(R.string.settings_plan_free_title)
    }
    val subtitle = if (isPaid) {
        stringResource(R.string.settings_plan_pro_subtitle)
    } else {
        stringResource(R.string.settings_plan_free_subtitle)
    }
    val accentBorder = if (isPaid) {
        colors.emerald.copy(alpha = 0.36f)
    } else {
        colors.crimson.copy(alpha = 0.42f)
    }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.large)
            .background(colors.surface)
            .border(
                width = dimens.hairlineBorder,
                color = accentBorder,
                shape = MaterialTheme.shapes.large,
            )
            .clickable(
                role = Role.Button,
                onClickLabel = title,
                onClick = onClick,
            )
            .padding(horizontal = dimens.cardPadding, vertical = dimens.xxl)
            .testTag("settings_pro_plan_row"),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        SettingsIconBadge(
            icon = Icons.Outlined.WorkspacePremium,
            tint = if (isPaid) colors.emerald else colors.crimsonBright,
            containerColor = if (isPaid) colors.emeraldContainer else colors.crimsonContainer,
        )
        Spacer(Modifier.width(dimens.lg))
        Column(Modifier.weight(1f)) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium,
                color = colors.textPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(Modifier.height(dimens.xxs))
            Text(
                text = subtitle,
                style = MaterialTheme.typography.bodySmall,
                color = colors.textMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Spacer(Modifier.width(dimens.md))
        if (isPaid) {
            Icon(
                imageVector = Icons.AutoMirrored.Filled.KeyboardArrowRight,
                contentDescription = null,
                tint = colors.textFaint,
                modifier = Modifier.size(dimens.inlineIconMedium),
            )
        } else {
            Box(
                modifier = Modifier
                    .clip(MaterialTheme.shapes.small)
                    .background(colors.crimson)
                    .padding(horizontal = dimens.xl, vertical = dimens.sm),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = stringResource(R.string.settings_plan_upgrade_cta),
                    style = MaterialTheme.typography.labelLarge,
                    color = Color.White,
                    maxLines = 1,
                    softWrap = false,
                )
            }
        }
    }
}

@Composable
internal fun SettingsCategoryRow(
    icon: ImageVector,
    iconTint: Color,
    iconContainerColor: Color,
    title: String,
    description: String,
    testTag: String,
    onClick: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = dimens.settingsRowMinHeight)
            .clickable(
                role = Role.Button,
                onClickLabel = title,
                onClick = onClick,
            )
            .settingsRowPadding()
            .testTag(testTag),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        SettingsIconBadge(
            icon = icon,
            tint = iconTint,
            containerColor = iconContainerColor,
        )
        Spacer(Modifier.width(dimens.lg))
        Column(Modifier.weight(1f)) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium,
                color = colors.textPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(Modifier.height(dimens.xxs))
            Text(
                text = description,
                style = MaterialTheme.typography.bodySmall,
                color = colors.textMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Spacer(Modifier.width(dimens.md))
        Icon(
            imageVector = Icons.AutoMirrored.Filled.KeyboardArrowRight,
            contentDescription = null,
            tint = colors.textFaint,
            modifier = Modifier.size(dimens.inlineIconMedium),
        )
    }
}

@Composable
internal fun SettingsDivider() {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .settingsHorizontalInset()
            .height(dimens.dividerHeight)
            .background(colors.borderSubtle),
    )
}
