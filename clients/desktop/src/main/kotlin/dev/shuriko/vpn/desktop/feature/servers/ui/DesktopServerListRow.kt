package dev.shuriko.vpn.desktop.feature.servers.ui

import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Public
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.desktop.app.model.DesktopServerNode
import dev.shuriko.vpn.desktop.core.i18n.LocalDesktopLocale
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.ui.components.DesktopCountryFlagBadge
import dev.shuriko.vpn.desktop.core.ui.components.DesktopLoadIndicator
import dev.shuriko.vpn.desktop.core.ui.components.DesktopSelectionRadioCircle
import dev.shuriko.vpn.desktop.core.ui.components.DesktopSignalBarsIcon
import dev.shuriko.vpn.desktop.core.ui.components.pingQualityFor
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopActionButton
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopButtonTier
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens

@Composable
internal fun DesktopServerListRow(
    server: DesktopServerNode,
    selected: Boolean,
    onClick: () -> Unit,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    val dimens = ShurikoDesktopThemeTokens.dimens
    val activeLocale = LocalDesktopLocale.current
    val localRelayText = desktopString("home_local_relay")
    val displayCountryName = server.localizedCountryName(activeLocale, localRelayText)

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = dimens.serverRowMinHeight)
            .background(if (selected) colors.selectedRowTint else Color.Transparent)
            .clickable(role = Role.RadioButton, onClick = onClick)
            .padding(horizontal = dimens.cardPadding, vertical = dimens.cardPaddingCompact)
            .testTag("server_row_${server.id}"),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        DesktopCountryFlagBadge(
            countryCode = server.country,
            contentDescription = desktopString("cd_country_flag", displayCountryName),
            size = dimens.flagSizeLarge,
        )
        Spacer(Modifier.width(dimens.lg))
        Column(Modifier.weight(1f)) {
            Text(
                text = displayCountryName,
                style = MaterialTheme.typography.titleMedium,
                color = colors.textPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(Modifier.height(2.dp))
            Text(
                text = "${server.regionLabel} · ${server.id}",
                style = MaterialTheme.typography.bodySmall,
                color = colors.textMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Spacer(Modifier.width(10.dp))
        Column(horizontalAlignment = Alignment.End) {
            DesktopLoadIndicator(loadPercent = server.load)
            if (server.pingMs != null) {
                Spacer(Modifier.height(2.dp))
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    val quality = pingQualityFor(server.pingMs, colors)
                    DesktopSignalBarsIcon(
                        color = quality.color,
                        activeBars = quality.activeBars,
                        modifier = Modifier.size(12.dp),
                    )
                    Text(
                        text = "${server.pingMs} ms",
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.textMuted,
                        maxLines = 1,
                    )
                }
            }
        }
        Spacer(Modifier.width(14.dp))
        DesktopSelectionRadioCircle(
            selected = selected,
            size = dimens.checkCircleSize,
            iconSize = dimens.checkIconSize,
            unselectedColor = colors.surfaceLow,
            unselectedBorderColor = colors.border,
            borderWidth = dimens.hairlineBorder,
            selectedContentDescription = "Selected",
        )
    }
}

@Composable
internal fun EmptyOrErrorServerState(
    title: String,
    message: String,
    actionLabel: String,
    onAction: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    Box(
        modifier = modifier
            .fillMaxWidth()
            .padding(24.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(10.dp),
            modifier = Modifier.widthIn(max = 320.dp),
        ) {
            Icon(
                imageVector = Icons.Outlined.Public,
                contentDescription = null,
                tint = colors.textMuted,
                modifier = Modifier.size(38.dp),
            )
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium,
                color = colors.textPrimary,
                textAlign = TextAlign.Center,
            )
            Text(
                text = message,
                style = MaterialTheme.typography.bodySmall,
                color = colors.textMuted,
                textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(4.dp))
            DesktopActionButton(
                text = actionLabel,
                tier = DesktopButtonTier.SECONDARY_OUTLINED,
                onClick = onAction,
                fillWidth = false,
                testTag = "servers_empty_action_button",
            )
        }
    }
}
