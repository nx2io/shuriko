package dev.shuriko.vpn.desktop.feature.home.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.desktop.app.model.DesktopAppUiState
import dev.shuriko.vpn.desktop.app.model.DesktopConnectionPhase
import dev.shuriko.vpn.desktop.app.model.DesktopServerNode
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.ui.components.DesktopConnectionStatusChip
import dev.shuriko.vpn.desktop.core.ui.components.DesktopCurrentServerCard
import dev.shuriko.vpn.desktop.core.ui.components.DesktopHomeTopBar
import dev.shuriko.vpn.desktop.core.ui.components.DesktopMonthlyQuotaPill
import dev.shuriko.vpn.desktop.core.ui.components.DesktopStatusWarningBanner
import dev.shuriko.vpn.desktop.core.ui.components.DesktopTelemetryStrip
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopWagaraMask
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopWagaraPattern
import dev.shuriko.vpn.desktop.core.ui.craft.desktopWagaraBackground
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens
import dev.shuriko.vpn.format.formatDurationHms

/**
 * Simple Dial Home Mode — exact visual and functional parity with Android's SimpleHomeContent:
 * Asanoha radial backdrop, centered Enso calligraphy Connect Dial, live session timer,
 * real WireGuard TelemetryStrip, monthly quota pill, and CurrentServerCard opening the server sheet.
 */
@Composable
fun DesktopSimpleHomeContent(
    uiState: DesktopAppUiState,
    selectedServer: DesktopServerNode?,
    onConnectOrDisconnect: () -> Unit,
    onOpenLocations: () -> Unit,
    onOpenPro: () -> Unit,
    onOpenSettings: () -> Unit,
    showServerCard: Boolean = true,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    val dimens = ShurikoDesktopThemeTokens.dimens
    val isPaid = uiState.plan == "paid"
    val isConnected = uiState.connectionPhase == DesktopConnectionPhase.ACTIVE
    val hasActiveTokenWindow = (uiState.tokenExpiresAtMs ?: 0L) > System.currentTimeMillis()

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(colors.canvas)
            .desktopWagaraBackground(
                pattern = DesktopWagaraPattern.ASANOHA,
                strokeColor = colors.wagaraStroke,
                mask = DesktopWagaraMask.RADIAL_CENTER,
                maxAlpha = if (colors.isDark) 0.045f else 0.055f,
                tileSize = 48.dp,
                centerYFraction = 0.44f,
            ),
    ) {
        DesktopHomeTopBar(
            isPaid = isPaid,
            onOpenPro = onOpenPro,
            onOpenSettings = onOpenSettings,
            glassBackdrop = false,
        )

        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = dimens.screenPaddingHorizontal),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Column(
                modifier = Modifier
                    .widthIn(max = 520.dp)
                    .fillMaxWidth(),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Spacer(Modifier.height(4.dp))
                DesktopConnectionStatusChip(phase = uiState.connectionPhase)

                if (isConnected) {
                    Text(
                        text = formatDurationHms(uiState.telemetry.durationSec),
                        style = MaterialTheme.typography.displayMedium,
                        color = colors.textPrimary,
                    )
                }

                Spacer(Modifier.height(6.dp))

                DesktopConnectButton(
                    phase = uiState.connectionPhase,
                    failureReason = uiState.failureReason,
                    hasActiveTokenWindow = hasActiveTokenWindow,
                    onClick = onConnectOrDisconnect,
                )

                if (uiState.warnSoon && isConnected) {
                    DesktopStatusWarningBanner(message = desktopString("home_warn_soon_banner"))
                } else if (uiState.connectionPhase == DesktopConnectionPhase.ERROR && uiState.statusMessage.isNotBlank()) {
                    DesktopStatusWarningBanner(message = uiState.statusMessage, isError = true)
                }

                Spacer(Modifier.height(4.dp))

                DesktopTelemetryStrip(
                    telemetry = uiState.telemetry,
                    active = isConnected,
                )

                if (!isPaid) {
                    DesktopMonthlyQuotaPill(
                        quota = uiState.quota,
                        onClick = onOpenPro,
                    )
                }

                Spacer(Modifier.height(4.dp))
            }
        }

        if (showServerCard) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = dimens.screenPaddingHorizontal, vertical = 14.dp),
                contentAlignment = Alignment.Center,
            ) {
                DesktopCurrentServerCard(
                    server = selectedServer,
                    autoSelected = uiState.autoSelectServer,
                    onClick = onOpenLocations,
                    modifier = Modifier.widthIn(max = 520.dp),
                )
            }
        }
    }
}
