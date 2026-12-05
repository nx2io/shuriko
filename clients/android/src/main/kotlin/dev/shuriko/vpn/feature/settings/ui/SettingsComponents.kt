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
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme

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
    title: String,
    content: @Composable ColumnScope.() -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    Column(Modifier.fillMaxWidth()) {
        Text(
            text = title,
            style = MaterialTheme.typography.labelMedium,
            color = colors.textMuted,
            modifier = Modifier.padding(bottom = dimens.sm, start = dimens.xs),
        )
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(MaterialTheme.shapes.large)
                .background(colors.surface)
                .border(
                    width = dimens.hairlineBorder,
                    color = colors.cardHighlight,
                    shape = MaterialTheme.shapes.large,
                )
                .padding(dimens.cardPadding),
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
            .clip(MaterialTheme.shapes.small)
            .clickable(
                role = Role.Button,
                onClickLabel = title,
                onClick = onClick,
            )
            .padding(vertical = dimens.xxs)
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
                    Text(
                        text = selectedValue,
                        style = MaterialTheme.typography.labelLarge,
                        color = colors.crimsonBright,
                        maxLines = 1,
                        softWrap = false,
                    )
                    Spacer(Modifier.width(dimens.xxs))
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
internal fun SettingsDivider() {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = dimens.lg)
            .height(dimens.dividerHeight)
            .background(colors.borderSubtle),
    )
}
