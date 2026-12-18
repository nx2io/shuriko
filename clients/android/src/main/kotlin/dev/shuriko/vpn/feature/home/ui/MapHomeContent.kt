package dev.shuriko.vpn.feature.home.ui

import android.animation.ValueAnimator
import android.provider.Settings
import android.view.HapticFeedbackConstants
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.snap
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
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.FormatListBulleted
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.platform.AndroidNetworkSettingsHelper
import dev.shuriko.vpn.core.tunnel.ConnectionPhase
import dev.shuriko.vpn.core.ui.components.ConnectionStatusChip
import dev.shuriko.vpn.core.ui.components.HomeTopBar
import dev.shuriko.vpn.core.ui.components.MonthlyQuotaPill
import dev.shuriko.vpn.core.ui.theme.ShurikoTextStyles
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import dev.shuriko.vpn.feature.home.model.HomeServer
import java.util.Locale

@Composable
internal fun MapHomeContent(
    plan: String,
    phase: ConnectionPhase,
    active: Boolean,
    busy: Boolean,
    failed: Boolean,
    server: HomeServer?,
    allServers: List<HomeServer>,
    focusedServer: HomeServer?,
    optimalHomeServer: HomeServer?,
    isAutoSelectedServer: Boolean,
    mapPopupVisible: Boolean,
    hapticFeedback: Boolean,
    warnSoon: Boolean,
    statusBanner: String?,
    troubleshootingText: String?,
    localizedStatusMsg: String,
    showNetworkSettingsAction: Boolean,
    downMbps: Double,
    quotaUsedBytes: Long,
    quotaLimitBytes: Long,
    quotaExceeded: Boolean,
    showProButton: Boolean = true,
    onOpenPro: () -> Unit,
    onOpenSettings: () -> Unit,
    onOpenLocationsSheet: () -> Unit,
    onRequestDisconnectConfirm: () -> Unit,
    onCancelConnect: () -> Unit,
    onFocusServer: (String) -> Unit,
    onMapPopupVisibleChange: (Boolean) -> Unit,
    onConnectToServer: (String) -> Unit,
    onQuickConnectOptimal: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val context = LocalContext.current
    val view = LocalView.current

    Box(modifier = Modifier.fillMaxSize()) {
        // 1. Real full-bleed MapLibre interactive world map (pan left/right/up/down & zoom)
        InteractiveWorldMap(
            servers = allServers,
            selectedServerId = server?.id,
            focusedServerId = focusedServer?.id,
            phase = phase,
            onServerDotClick = { tappedServerId ->
                if (hapticFeedback) {
                    view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                }
                onFocusServer(tappedServerId)
                onMapPopupVisibleChange(true)
            },
            onMapBackgroundClick = {
                onMapPopupVisibleChange(false)
            },
            modifier = Modifier.fillMaxSize(),
        )

        // Subtle top readability gradient so top controls remain crisp over any map tile
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(156.dp)
                .align(Alignment.TopCenter)
                .background(
                    Brush.verticalGradient(
                        colors = listOf(
                            colors.canvas.copy(alpha = if (colors.isDark) 0.88f else 0.90f),
                            colors.canvas.copy(alpha = if (colors.isDark) 0.42f else 0.45f),
                            Color.Transparent,
                        ),
                    ),
                ),
        )

        // Floating Map Overlay Chrome (Top bar + status strip + Node Popup + Bottom Card)
        Box(
            modifier = Modifier
                .fillMaxSize()
                .windowInsetsPadding(WindowInsets.safeDrawing),
            contentAlignment = Alignment.TopCenter,
        ) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .widthIn(max = dimens.maxContentWidth),
            ) {
                HomeTopBar(
                    isPaid = plan == "paid",
                    showProButton = showProButton,
                    onOpenPro = onOpenPro,
                    onOpenSettings = onOpenSettings,
                )

                StatusWarningBanner(
                    visible = !statusBanner.isNullOrBlank() || !troubleshootingText.isNullOrBlank() || warnSoon,
                    bannerText = troubleshootingText
                        ?: statusBanner
                        ?: stringResource(R.string.home_warn_soon_banner),
                    showNetworkSettingsAction = showNetworkSettingsAction,
                    onOpenNetworkSettings = { AndroidNetworkSettingsHelper.openNetworkSettings(context) },
                )

                // Compact floating status & speed bar over map
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(
                            horizontal = dimens.screenHorizontal,
                            vertical = dimens.xs,
                        ),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(dimens.sm),
                ) {
                    ConnectionStatusChip(
                        phase = phase,
                        modifier = Modifier.clickable(
                            enabled = active || busy,
                            role = Role.Button,
                            onClick = {
                                if (active) onRequestDisconnectConfirm()
                                else if (busy) onCancelConnect()
                            },
                        ),
                    )

                    if (active) {
                        Row(
                            modifier = Modifier
                                .clip(MaterialTheme.shapes.small)
                                .background(colors.glassSurface)
                                .border(
                                    width = dimens.hairlineBorder,
                                    color = colors.cardHighlight,
                                    shape = MaterialTheme.shapes.small,
                                )
                                .padding(horizontal = dimens.md, vertical = dimens.sm),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(dimens.sm),
                        ) {
                            Text(
                                text = String.format(Locale.US, "↓%.1f", downMbps),
                                style = ShurikoTextStyles.metricBadge,
                                color = colors.emerald,
                                maxLines = 1,
                                softWrap = false,
                            )
                        }
                    }

                    Spacer(Modifier.weight(1f))

                    val locationsCd = stringResource(R.string.map_cd_open_locations)
                    Box(
                        modifier = Modifier
                            .minimumInteractiveComponentSize()
                            .size(dimens.headerIconSize)
                            .clip(MaterialTheme.shapes.small)
                            .background(colors.glassSurface)
                            .border(
                                width = dimens.hairlineBorder,
                                color = colors.cardHighlight,
                                shape = MaterialTheme.shapes.small,
                            )
                            .clickable(
                                role = Role.Button,
                                onClickLabel = locationsCd,
                                onClick = onOpenLocationsSheet,
                            )
                            .testTag("map_open_locations_sheet_button"),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Outlined.FormatListBulleted,
                            contentDescription = locationsCd,
                            tint = colors.textPrimary,
                            modifier = Modifier.size(dimens.headerIconGlyph),
                        )
                    }
                }

                // Transient status feedback pill when connecting or error in Map Mode
                AnimatedVisibility(
                    visible = (busy || failed) && localizedStatusMsg.isNotBlank(),
                    enter = fadeIn(),
                    exit = fadeOut(),
                ) {
                    Box(
                        modifier = Modifier
                            .padding(horizontal = dimens.screenHorizontal, vertical = dimens.xxs)
                            .clip(MaterialTheme.shapes.small)
                            .background(colors.surface.copy(alpha = 0.94f))
                            .border(
                                width = dimens.hairlineBorder,
                                color = if (failed) colors.crimsonBright.copy(alpha = 0.5f) else colors.cardHighlight,
                                shape = MaterialTheme.shapes.small,
                            )
                            .padding(horizontal = dimens.cardPaddingCompact, vertical = dimens.sm),
                    ) {
                        Text(
                            text = localizedStatusMsg,
                            style = MaterialTheme.typography.bodySmall,
                            color = if (failed) colors.crimsonBright else colors.textSecondary,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.testTag("hero_status_message_text"),
                        )
                    }
                }

                // Open map interaction space — touches pass straight through to MapLibre
                Spacer(Modifier.weight(1f))

                val popupServerCache = remember { HashMap<String, HomeServer>() }
                val activePopupServer = focusedServer?.takeIf { mapPopupVisible }
                activePopupServer?.let { popupServerCache[it.id] = it }
                val reduceMotion = remember(context) {
                    val scale = runCatching {
                        Settings.Global.getFloat(
                            context.contentResolver,
                            Settings.Global.ANIMATOR_DURATION_SCALE,
                            1f,
                        )
                    }.getOrDefault(1f)
                    scale == 0f || !ValueAnimator.areAnimatorsEnabled()
                }
                val popupEnterMs = if (reduceMotion) 0 else 240
                val popupExitMs = if (reduceMotion) 0 else 180

                AnimatedContent(
                    targetState = activePopupServer?.id,
                    transitionSpec = {
                        (
                            fadeIn(tween(popupEnterMs, easing = FastOutSlowInEasing)) +
                                slideInVertically(tween(popupEnterMs, easing = FastOutSlowInEasing)) { it / 3 }
                            ) togetherWith (
                            fadeOut(tween(popupExitMs, easing = FastOutSlowInEasing)) +
                                slideOutVertically(tween(popupExitMs, easing = FastOutSlowInEasing)) { -it / 3 }
                            ) using SizeTransform(clip = false) { _, _ -> snap() }
                    },
                    contentAlignment = Alignment.BottomCenter,
                    label = "map-node-popup",
                    modifier = Modifier.fillMaxWidth(),
                ) { popupServerId ->
                    val popupServer = popupServerId?.let { popupServerCache[it] }
                    if (popupServer != null) {
                        MapNodeDetailPopup(
                            server = popupServer,
                            visible = true,
                            connectedServerId = server?.id,
                            phase = phase,
                            onConnectServer = { target ->
                                onMapPopupVisibleChange(false)
                                onConnectToServer(target.id)
                            },
                            onDisconnect = {
                                onMapPopupVisibleChange(false)
                                onRequestDisconnectConfirm()
                            },
                            onDismiss = { onMapPopupVisibleChange(false) },
                            modifier = Modifier.padding(
                                horizontal = dimens.screenHorizontal,
                                vertical = dimens.sm,
                            ),
                        )
                    } else {
                        MapModeBottomCard(
                            phase = phase,
                            connectedServer = server,
                            optimalServer = optimalHomeServer,
                            isAutoSelectedServer = isAutoSelectedServer,
                            statusMessage = localizedStatusMsg,
                            onQuickConnect = {
                                onMapPopupVisibleChange(false)
                                onQuickConnectOptimal()
                            },
                            onDisconnect = onRequestDisconnectConfirm,
                            onCancelConnect = onCancelConnect,
                            onConnectedCardClick = {
                                server?.id?.let { connectedId ->
                                    if (hapticFeedback) {
                                        view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                                    }
                                    onFocusServer(connectedId)
                                }
                            },
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = dimens.screenHorizontal),
                        )
                    }
                }

                if (plan != "paid") {
                    Spacer(Modifier.height(dimens.cardGapCompact))
                    MonthlyQuotaPill(
                        usedBytes = quotaUsedBytes,
                        limitBytes = quotaLimitBytes,
                        exceeded = quotaExceeded,
                        onUpgradeClick = onOpenPro,
                        modifier = Modifier.padding(horizontal = dimens.screenHorizontal),
                    )
                }

                Spacer(Modifier.height(dimens.md))
            }
        }
    }
}
