package dev.shuriko.vpn.feature.home.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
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
import androidx.compose.material.icons.filled.Bolt
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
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
import dev.shuriko.vpn.core.tunnel.ConnectionPhase
import dev.shuriko.vpn.core.ui.components.LatencyBadge
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import dev.shuriko.vpn.feature.home.model.HomeServer
import java.util.Locale

private enum class MapBottomCardMode {
    QUICK_CONNECT,
    CONNECTING,
    CONNECTED,
}

/**
 * Full-width bottom action card docked at the base of Map Mode (with crisp mobile screen margin):
 * - Disconnected / Error: Shows **Quick Connect** with optimal server preview + full-width non-rounded CTA.
 * - Connecting / Busy: Shows live progress indicator, status message, and crisp Cancel action.
 * - Connected (`ACTIVE`): Smoothly transitions to the **Connected Node** details card (flag, country,
 *   region/ID/load, latency, emerald highlight) with a direct Disconnect button.
 */
@Composable
fun MapModeBottomCard(
    phase: ConnectionPhase,
    connectedServer: HomeServer?,
    optimalServer: HomeServer?,
    isAutoSelectedServer: Boolean = true,
    statusMessage: String,
    onQuickConnect: () -> Unit,
    onDisconnect: () -> Unit,
    onCancelConnect: () -> Unit,
    onConnectedCardClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val config = LocalConfiguration.current
    val activeLocale = config.locales.takeIf { !it.isEmpty }?.get(0) ?: Locale.getDefault()
    val localRelayText = stringResource(R.string.home_local_relay)

    val isBusy = phase in setOf(
        ConnectionPhase.PERMISSION,
        ConnectionPhase.PREPARING,
        ConnectionPhase.STARTING,
        ConnectionPhase.STOPPING,
    )
    val cardMode = when {
        phase == ConnectionPhase.ACTIVE && connectedServer != null -> MapBottomCardMode.CONNECTED
        isBusy -> MapBottomCardMode.CONNECTING
        else -> MapBottomCardMode.QUICK_CONNECT
    }

    AnimatedContent(
        targetState = cardMode,
        transitionSpec = {
            (fadeIn(tween(220)) + slideInVertically(tween(220)) { it / 8 }) togetherWith
                (fadeOut(tween(170)) + slideOutVertically(tween(170)) { -it / 10 })
        },
        label = "map-bottom-card-state",
        modifier = modifier.fillMaxWidth(),
    ) { mode ->
        when (mode) {
            MapBottomCardMode.QUICK_CONNECT -> MapQuickConnectCard(
                selectedServer = connectedServer,
                optimalServer = optimalServer,
                isAutoSelectedServer = isAutoSelectedServer,
                activeLocale = activeLocale,
                localRelayText = localRelayText,
                onQuickConnect = onQuickConnect,
            )

            MapBottomCardMode.CONNECTING -> MapConnectingCard(
                connectedServer = connectedServer,
                optimalServer = optimalServer,
                statusMessage = statusMessage,
                activeLocale = activeLocale,
                localRelayText = localRelayText,
                onCancelConnect = onCancelConnect,
            )

            MapBottomCardMode.CONNECTED -> {
                val node = connectedServer ?: return@AnimatedContent
                MapConnectedNodeCard(
                    node = node,
                    activeLocale = activeLocale,
                    localRelayText = localRelayText,
                    onDisconnect = onDisconnect,
                    onConnectedCardClick = onConnectedCardClick,
                )
            }
        }
    }
}

@Composable
private fun MapQuickConnectCard(
    selectedServer: HomeServer?,
    optimalServer: HomeServer?,
    isAutoSelectedServer: Boolean,
    activeLocale: Locale,
    localRelayText: String,
    onQuickConnect: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val targetServer = if (!isAutoSelectedServer && selectedServer != null) {
        selectedServer
    } else {
        optimalServer
    }
    val targetCountry = targetServer?.let {
        localizedServerCountry(it, activeLocale, localRelayText)
    }
    val subtitleText = when {
        !isAutoSelectedServer && !targetCountry.isNullOrBlank() -> targetCountry
        !targetCountry.isNullOrBlank() -> stringResource(R.string.map_quick_connect_subtitle_node, targetCountry)
        else -> stringResource(R.string.map_quick_connect_subtitle_auto)
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.large)
            .background(colors.surface.copy(alpha = if (colors.isDark) 0.96f else 0.98f))
            .border(
                width = dimens.hairlineBorder,
                color = colors.cardHighlight,
                shape = MaterialTheme.shapes.large,
            )
            .padding(dimens.cardPaddingCompact)
            .testTag("map_quick_connect_card"),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .size(dimens.flagSize)
                    .clip(MaterialTheme.shapes.small)
                    .background(colors.crimsonContainer)
                    .border(
                        width = dimens.hairlineBorder,
                        color = colors.crimson.copy(alpha = 0.35f),
                        shape = MaterialTheme.shapes.small,
                    ),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Filled.Bolt,
                    contentDescription = null,
                    tint = colors.crimsonBright,
                    modifier = Modifier.size(19.dp),
                )
            }
            Spacer(Modifier.width(dimens.md))
            Column(Modifier.weight(1f)) {
                Text(
                    text = stringResource(R.string.map_quick_connect_title),
                    style = MaterialTheme.typography.titleMedium,
                    color = colors.textPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(Modifier.height(dimens.xxs))
                Text(
                    text = subtitleText,
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.textMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            if (targetServer?.pingMs != null) {
                Spacer(Modifier.width(dimens.sm))
                LatencyBadge(pingMs = targetServer.pingMs)
            }
        }

        Spacer(Modifier.height(dimens.lg))

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(MaterialTheme.shapes.small)
                .background(colors.crimson)
                .clickable(
                    role = Role.Button,
                    onClick = onQuickConnect,
                )
                .padding(horizontal = 12.dp, vertical = 9.dp)
                .testTag("map_quick_connect_button"),
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(
                imageVector = Icons.Filled.Bolt,
                contentDescription = null,
                tint = Color.White,
                modifier = Modifier.size(16.dp),
            )
            Spacer(Modifier.width(dimens.sm))
            Text(
                text = stringResource(R.string.map_quick_connect_button),
                style = MaterialTheme.typography.titleSmall,
                color = Color.White,
                maxLines = 1,
                softWrap = false,
            )
        }
    }
}

@Composable
private fun MapConnectingCard(
    connectedServer: HomeServer?,
    optimalServer: HomeServer?,
    statusMessage: String,
    activeLocale: Locale,
    localRelayText: String,
    onCancelConnect: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val activeLabel = statusMessage.ifBlank {
        stringResource(R.string.map_connecting_action)
    }
    val targetCountry = (connectedServer ?: optimalServer)?.let {
        localizedServerCountry(it, activeLocale, localRelayText)
    }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.large)
            .background(colors.surface.copy(alpha = if (colors.isDark) 0.96f else 0.98f))
            .border(
                width = dimens.activeBorder,
                color = colors.amber.copy(alpha = 0.48f),
                shape = MaterialTheme.shapes.large,
            )
            .padding(dimens.cardPaddingCompact)
            .testTag("map_connecting_card"),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier
                .size(dimens.flagSize)
                .clip(MaterialTheme.shapes.small)
                .background(colors.amberContainer),
            contentAlignment = Alignment.Center,
        ) {
            CircularProgressIndicator(
                color = colors.amber,
                strokeWidth = 2.5.dp,
                modifier = Modifier.size(18.dp),
            )
        }
        Spacer(Modifier.width(dimens.md))
        Column(Modifier.weight(1f)) {
            Text(
                text = targetCountry ?: stringResource(R.string.map_connecting_action),
                style = MaterialTheme.typography.titleMedium,
                color = colors.textPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(Modifier.height(dimens.xxs))
            Text(
                text = activeLabel,
                style = MaterialTheme.typography.bodySmall,
                color = colors.textMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Spacer(Modifier.width(dimens.sm))
        Box(
            modifier = Modifier
                .clip(MaterialTheme.shapes.small)
                .background(colors.surfaceHigh)
                .border(
                    width = dimens.hairlineBorder,
                    color = colors.border,
                    shape = MaterialTheme.shapes.small,
                )
                .clickable(
                    role = Role.Button,
                    onClick = onCancelConnect,
                )
                .padding(horizontal = 12.dp, vertical = 7.dp)
                .testTag("map_cancel_connect_button"),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = stringResource(R.string.map_cancel_connect_button),
                style = MaterialTheme.typography.labelLarge,
                color = colors.textPrimary,
                maxLines = 1,
                softWrap = false,
            )
        }
    }
}
