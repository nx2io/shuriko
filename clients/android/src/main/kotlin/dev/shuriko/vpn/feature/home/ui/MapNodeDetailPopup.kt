package dev.shuriko.vpn.feature.home.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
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
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.PowerSettingsNew
import androidx.compose.material.icons.outlined.SwapHoriz
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.platform.CountryLocaleFormatter
import dev.shuriko.vpn.core.tunnel.ConnectionPhase
import dev.shuriko.vpn.core.ui.components.LatencyBadge
import dev.shuriko.vpn.core.ui.components.LoadIndicator
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import dev.shuriko.vpn.feature.home.model.HomeServer
import dev.shuriko.vpn.feature.servers.ui.CountryFlagBadge
import java.util.Locale

/**
 * Floating Node Details Popup card shown over the interactive world map whenever a user
 * taps a country/server dot on the map.
 */
@Composable
fun MapNodeDetailPopup(
    server: HomeServer?,
    visible: Boolean,
    connectedServerId: String?,
    phase: ConnectionPhase,
    onConnectServer: (HomeServer) -> Unit,
    onDisconnect: () -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val config = LocalConfiguration.current
    val activeLocale = config.locales.takeIf { !it.isEmpty }?.get(0) ?: Locale.getDefault()
    val localRelayText = stringResource(R.string.home_local_relay)

    AnimatedVisibility(
        visible = visible && server != null,
        enter = fadeIn() + slideInVertically(initialOffsetY = { it / 3 }),
        exit = fadeOut() + slideOutVertically(targetOffsetY = { it / 3 }),
        modifier = modifier,
    ) {
        val node = server ?: return@AnimatedVisibility
        val countryName = localizedServerCountry(node, activeLocale, localRelayText)
        val isActive = phase == ConnectionPhase.ACTIVE
        val isBusy = phase in setOf(
            ConnectionPhase.PERMISSION,
            ConnectionPhase.PREPARING,
            ConnectionPhase.STARTING,
            ConnectionPhase.STOPPING,
        )
        val isThisNodeConnected = isActive && connectedServerId == node.id

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(MaterialTheme.shapes.large)
                .background(colors.surface.copy(alpha = if (colors.isDark) 0.96f else 0.98f))
                .border(
                    width = dimens.activeBorder,
                    color = if (isThisNodeConnected) colors.emerald.copy(alpha = 0.6f) else colors.cardHighlight,
                    shape = MaterialTheme.shapes.large,
                )
                .padding(dimens.cardPaddingCompact)
                .testTag("map_node_detail_popup"),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                CountryFlagBadge(
                    countryCode = node.country,
                    contentDescription = stringResource(R.string.cd_country_flag, countryName),
                    size = dimens.flagSizeLarge,
                )
                Spacer(Modifier.width(dimens.lg))
                Column(Modifier.weight(1f)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(dimens.sm),
                    ) {
                        Text(
                            text = countryName,
                            style = MaterialTheme.typography.titleLarge,
                            color = colors.textPrimary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f, fill = false),
                        )
                        Box(
                            modifier = Modifier
                                .clip(MaterialTheme.shapes.extraSmall)
                                .background(
                                    if (isThisNodeConnected) colors.emeraldContainer else colors.surfaceHigh,
                                )
                                .padding(horizontal = 6.dp, vertical = 2.dp),
                        ) {
                            Text(
                                text = stringResource(
                                    if (isThisNodeConnected) R.string.map_connected_badge else R.string.map_ready_badge,
                                ),
                                style = MaterialTheme.typography.labelSmall,
                                color = if (isThisNodeConnected) colors.emerald else colors.textSecondary,
                                maxLines = 1,
                                softWrap = false,
                            )
                        }
                    }
                    Spacer(Modifier.height(dimens.xxs))
                    Text(
                        text = "${node.region.ifBlank { countryName }} · ${node.id}",
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.textMuted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                val closeLabel = stringResource(R.string.map_cd_close_popup)
                Box(
                    modifier = Modifier
                        .minimumInteractiveComponentSize()
                        .size(36.dp)
                        .clip(MaterialTheme.shapes.small)
                        .background(colors.surfaceHigh)
                        .border(
                            width = dimens.hairlineBorder,
                            color = colors.borderSubtle,
                            shape = MaterialTheme.shapes.small,
                        )
                        .clickable(
                            role = Role.Button,
                            onClickLabel = closeLabel,
                            onClick = onDismiss,
                        )
                        .testTag("map_popup_close_button"),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Filled.Close,
                        contentDescription = closeLabel,
                        tint = colors.textSecondary,
                        modifier = Modifier.size(16.dp),
                    )
                }
            }

            Spacer(Modifier.height(dimens.md))

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(MaterialTheme.shapes.small)
                    .background(colors.surfaceLow)
                    .border(
                        width = dimens.hairlineBorder,
                        color = colors.borderSubtle,
                        shape = MaterialTheme.shapes.small,
                    )
                    .padding(horizontal = dimens.cardPaddingCompact, vertical = dimens.sm),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                LoadIndicator(loadPercent = node.load)
                LatencyBadge(pingMs = node.pingMs)
            }

            Spacer(Modifier.height(dimens.md))

            val ctaContainerColor = if (isThisNodeConnected) colors.surfaceHigh else colors.crimson
            val ctaContentColor = if (isThisNodeConnected) colors.crimsonBright else Color.White

            val effectiveContainerColor = if (isBusy) colors.surfaceHigh else ctaContainerColor
            val effectiveContentColor = if (isBusy) colors.textMuted else ctaContentColor

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(MaterialTheme.shapes.small)
                    .background(effectiveContainerColor)
                    .then(
                        if (isThisNodeConnected) {
                            Modifier.border(
                                width = dimens.hairlineBorder,
                                color = colors.crimsonBright.copy(alpha = 0.55f),
                                shape = MaterialTheme.shapes.small,
                            )
                        } else {
                            Modifier
                        },
                    )
                    .clickable(
                        enabled = !isBusy,
                        role = Role.Button,
                        onClick = {
                            when {
                                isThisNodeConnected -> onDisconnect()
                                !isBusy -> onConnectServer(node)
                            }
                        },
                    )
                    .padding(horizontal = 12.dp, vertical = 9.dp)
                    .testTag("map_popup_connect_button"),
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                when {
                    isBusy -> {
                        CircularProgressIndicator(
                            color = colors.crimson,
                            strokeWidth = dimens.activeBorder,
                            modifier = Modifier.size(dimens.inlineIconSmall),
                        )
                        Spacer(Modifier.width(dimens.sm))
                        Text(
                            text = stringResource(R.string.map_connecting_action),
                            style = MaterialTheme.typography.titleSmall,
                            color = effectiveContentColor,
                        )
                    }

                    isThisNodeConnected -> {
                        Icon(
                            imageVector = Icons.Filled.PowerSettingsNew,
                            contentDescription = null,
                            tint = effectiveContentColor,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(Modifier.width(dimens.sm))
                        Text(
                            text = stringResource(R.string.map_disconnect_action),
                            style = MaterialTheme.typography.titleSmall,
                            color = effectiveContentColor,
                        )
                    }

                    isActive -> {
                        Icon(
                            imageVector = Icons.Outlined.SwapHoriz,
                            contentDescription = null,
                            tint = effectiveContentColor,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(Modifier.width(dimens.sm))
                        Text(
                            text = stringResource(R.string.map_switch_to_server, countryName),
                            style = MaterialTheme.typography.titleSmall,
                            color = effectiveContentColor,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }

                    else -> {
                        Icon(
                            imageVector = Icons.Filled.PowerSettingsNew,
                            contentDescription = null,
                            tint = effectiveContentColor,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(Modifier.width(dimens.sm))
                        Text(
                            text = stringResource(R.string.map_connect_to_server, countryName),
                            style = MaterialTheme.typography.titleSmall,
                            color = effectiveContentColor,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
        }
    }
}

internal fun localizedServerCountry(
    server: HomeServer,
    locale: Locale,
    localRelayText: String,
): String {
    val upper = server.country.uppercase(Locale.US)
    if (upper == "ZZ" || upper.isBlank()) {
        return server.region.ifBlank { localRelayText }
    }
    val resolved = CountryLocaleFormatter.resolveCountryName(
        countryCode = upper,
        locale = locale,
        localRelayLabel = localRelayText,
    )
    return if (resolved != upper) resolved else server.region.ifBlank { upper }
}
