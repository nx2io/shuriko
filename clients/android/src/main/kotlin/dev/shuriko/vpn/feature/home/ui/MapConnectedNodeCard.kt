package dev.shuriko.vpn.feature.home.ui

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
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PowerSettingsNew
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.ui.components.LatencyBadge
import dev.shuriko.vpn.core.ui.components.localizedLocationDetail
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import dev.shuriko.vpn.feature.home.model.HomeServer
import dev.shuriko.vpn.feature.servers.ui.CountryFlagBadge
import java.util.Locale

@Composable
internal fun MapConnectedNodeCard(
    node: HomeServer,
    activeLocale: Locale,
    localRelayText: String,
    onDisconnect: () -> Unit,
    onConnectedCardClick: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val countryName = localizedServerCountry(node, activeLocale, localRelayText)

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.large)
            .background(colors.surface.copy(alpha = if (colors.isDark) 0.96f else 0.98f))
            .border(
                width = dimens.activeBorder,
                color = colors.emerald.copy(alpha = 0.62f),
                shape = MaterialTheme.shapes.large,
            )
            .clickable(
                role = Role.Button,
                onClick = onConnectedCardClick,
            )
            .padding(dimens.cardPaddingCompact)
            .testTag("map_connected_node_card"),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            CountryFlagBadge(
                countryCode = node.country,
                contentDescription = stringResource(R.string.cd_country_flag, countryName),
                size = dimens.flagSize,
            )
            Spacer(Modifier.width(dimens.md))
            Column(Modifier.weight(1f)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(dimens.sm),
                ) {
                    Text(
                        text = countryName,
                        style = MaterialTheme.typography.titleMedium,
                        color = colors.textPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    Box(
                        modifier = Modifier
                            .clip(MaterialTheme.shapes.extraSmall)
                            .background(colors.emeraldContainer)
                            .padding(horizontal = 6.dp, vertical = 2.dp),
                    ) {
                        Text(
                            text = stringResource(R.string.map_connected_badge),
                            style = MaterialTheme.typography.labelSmall,
                            color = colors.emerald,
                            maxLines = 1,
                            softWrap = false,
                        )
                    }
                }
                Spacer(Modifier.height(dimens.xxs))
                Text(
                    text = "${localizedLocationDetail(node.region, node.displayName)} · ${node.load}%",
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.textMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Spacer(Modifier.width(dimens.sm))
            LatencyBadge(pingMs = node.pingMs)
        }

        Spacer(Modifier.height(dimens.lg))

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(MaterialTheme.shapes.small)
                .background(colors.surfaceHigh)
                .border(
                    width = dimens.hairlineBorder,
                    color = colors.crimsonBright.copy(alpha = 0.55f),
                    shape = MaterialTheme.shapes.small,
                )
                .clickable(
                    role = Role.Button,
                    onClick = onDisconnect,
                )
                .padding(horizontal = 12.dp, vertical = 9.dp)
                .testTag("map_connected_disconnect_button"),
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(
                imageVector = Icons.Filled.PowerSettingsNew,
                contentDescription = null,
                tint = colors.crimsonBright,
                modifier = Modifier.size(16.dp),
            )
            Spacer(Modifier.width(dimens.sm))
            Text(
                text = stringResource(R.string.map_disconnect_action),
                style = MaterialTheme.typography.titleSmall,
                color = colors.crimsonBright,
                maxLines = 1,
                softWrap = false,
            )
        }
    }
}
