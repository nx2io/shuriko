package dev.shuriko.vpn.feature.home.ui

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.platform.AndroidNetworkSettingsHelper
import dev.shuriko.vpn.core.tunnel.ConnectionPhase
import dev.shuriko.vpn.core.ui.components.ConnectionStatusChip
import dev.shuriko.vpn.core.ui.components.HomeTopBar
import dev.shuriko.vpn.core.ui.components.MonthlyQuotaPill
import dev.shuriko.vpn.core.ui.components.WagaraMask
import dev.shuriko.vpn.core.ui.components.WagaraPattern
import dev.shuriko.vpn.core.ui.components.wagaraBackground
import dev.shuriko.vpn.core.ui.theme.ShurikoTextStyles
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import dev.shuriko.vpn.feature.home.model.HomeServer
import dev.shuriko.vpn.feature.servers.ui.CurrentServerCard
import dev.shuriko.vpn.format.formatDurationHms

@Composable
internal fun SimpleHomeContent(
    plan: String,
    phase: ConnectionPhase,
    active: Boolean,
    busy: Boolean,
    failed: Boolean,
    server: HomeServer?,
    isAutoSelectedServer: Boolean,
    warnSoon: Boolean,
    statusBanner: String?,
    troubleshootingText: String?,
    localizedStatusMsg: String,
    localizedHint: String?,
    showNetworkSettingsAction: Boolean,
    countdownSeconds: Long,
    hasRemainingTime: Boolean,
    downMbps: Double,
    upMbps: Double,
    rxTotalBytes: Long,
    txTotalBytes: Long,
    quotaUsedBytes: Long,
    quotaLimitBytes: Long,
    quotaExceeded: Boolean,
    showProButton: Boolean = true,
    onOpenPro: () -> Unit,
    onOpenSettings: () -> Unit,
    onConnect: () -> Unit,
    onRequestDisconnectConfirm: () -> Unit,
    onCancelConnect: () -> Unit,
    onOpenServerSheet: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val context = LocalContext.current

    BoxWithConstraints(
        modifier = Modifier
            .fillMaxSize()
            .windowInsetsPadding(WindowInsets.safeDrawing),
        contentAlignment = Alignment.TopCenter,
    ) {
        val compactHeight = maxHeight < dimens.compactHeightThreshold
        val quotaAllowance = if (plan != "paid") 48.dp else 0.dp
        val dialSize = (maxHeight - dimens.dialViewportAllowance - quotaAllowance)
            .coerceIn(dimens.dialMinSize, dimens.dialMaxSize)

        Column(
            modifier = Modifier
                .fillMaxSize()
                .widthIn(max = dimens.maxContentWidth),
            horizontalAlignment = Alignment.CenterHorizontally,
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

            // Centered Connect Dial hero
            Column(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .wagaraBackground(
                        pattern = WagaraPattern.ASANOHA,
                        strokeColor = colors.wagaraStroke,
                        mask = WagaraMask.RADIAL_CENTER,
                        maxAlpha = if (colors.isDark) 0.046f else 0.055f,
                        tileSize = 42.dp,
                    )
                    .padding(horizontal = dimens.screenHorizontal),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
            ) {
                ConnectionStatusChip(phase = phase)

                Spacer(Modifier.height(if (compactHeight) dimens.xs else dimens.md))

                Text(
                    text = formatDurationHms(countdownSeconds),
                    style = ShurikoTextStyles.heroTimer,
                    color = if (active || hasRemainingTime) colors.textPrimary else colors.textMuted,
                    modifier = Modifier.testTag("session_timer_text"),
                    maxLines = 1,
                    softWrap = false,
                )

                val showTransientStatus = (busy || failed) && localizedStatusMsg.isNotBlank()
                var lastStatusMessage by remember { mutableStateOf("") }
                if (showTransientStatus) {
                    lastStatusMessage = localizedStatusMsg
                }
                val statusTextAlpha by animateFloatAsState(
                    targetValue = if (showTransientStatus) 1f else 0f,
                    label = "hero-status-message-alpha",
                )

                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .defaultMinSize(minHeight = dimens.statusMessageMinHeight)
                        .padding(vertical = dimens.xxs),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = if (showTransientStatus) localizedStatusMsg else lastStatusMessage,
                        style = MaterialTheme.typography.bodySmall,
                        color = if (failed) colors.crimsonBright else colors.textMuted,
                        textAlign = TextAlign.Center,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier
                            .alpha(statusTextAlpha)
                            .testTag("hero_status_message_text"),
                    )
                }

                EnsoConnectButton(
                    phase = phase,
                    size = dialSize,
                    onConnect = onConnect,
                    onDisconnect = onRequestDisconnectConfirm,
                    onCancelConnect = onCancelConnect,
                    hasRemainingTime = hasRemainingTime,
                    failureHint = localizedHint,
                )
            }

            // Bottom Control Deck: Telemetry Strip + Bottom-to-Top Server Sheet Handle
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = dimens.screenHorizontal),
                verticalArrangement = Arrangement.spacedBy(
                    if (compactHeight) dimens.cardGapCompact else dimens.cardGap,
                ),
            ) {
                TelemetryStrip(
                    downMbps = downMbps,
                    upMbps = upMbps,
                    rxTotalBytes = rxTotalBytes,
                    txTotalBytes = txTotalBytes,
                    active = active,
                )

                CurrentServerCard(
                    server = server,
                    onClick = onOpenServerSheet,
                    isAutoSelected = isAutoSelectedServer,
                    trailingIcon = Icons.Filled.KeyboardArrowUp,
                    showTopHandle = true,
                    modifier = Modifier.pointerInput(Unit) {
                        detectVerticalDragGestures { _, dragAmount ->
                            if (dragAmount < -14f) {
                                onOpenServerSheet()
                            }
                        }
                    },
                )
            }

            if (plan != "paid") {
                Spacer(Modifier.height(if (compactHeight) dimens.cardGapCompact else dimens.cardGap))
                MonthlyQuotaPill(
                    usedBytes = quotaUsedBytes,
                    limitBytes = quotaLimitBytes,
                    exceeded = quotaExceeded,
                    onUpgradeClick = onOpenPro,
                    modifier = Modifier.padding(horizontal = dimens.screenHorizontal),
                )
            }

            Spacer(Modifier.height(if (compactHeight) dimens.sm else dimens.xl))
        }
    }
}
