package dev.shuriko.vpn.feature.home.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.stringResource
import dev.shuriko.vpn.R
import dev.shuriko.vpn.connect.FREE_MONTHLY_QUOTA_BYTES
import dev.shuriko.vpn.core.tunnel.AndroidVpnHapticEngine
import dev.shuriko.vpn.core.tunnel.ConnectionFailureReason
import dev.shuriko.vpn.core.tunnel.ConnectionPhase
import dev.shuriko.vpn.core.tunnel.ConnectionState
import dev.shuriko.vpn.core.tunnel.VpnHapticStateTracker
import dev.shuriko.vpn.core.tunnel.VpnTelemetryState
import dev.shuriko.vpn.core.ui.components.ShurikoConfirmModal
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import dev.shuriko.vpn.feature.home.model.HomeServer
import dev.shuriko.vpn.feature.home.model.HomeViewMode
import dev.shuriko.vpn.feature.servers.model.ServerFilter
import dev.shuriko.vpn.feature.servers.model.ServerNode
import dev.shuriko.vpn.feature.servers.model.ServersListState
import dev.shuriko.vpn.feature.servers.ui.SimpleServerBottomSheet
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive

/**
 * Dual-mode Home Screen:
 * - [HomeViewMode.MAP]: Full-bleed MapLibre interactive world map with pan/zoom, clickable
 *   server dots opening a Node Details Popup with direct Connect/Disconnect, and a Quick Connect /
 *   Connected Node bottom card.
 * - [HomeViewMode.SIMPLE]: Clean, distraction-free centered Connect Dial with no map and a
 *   bottom-to-top pull-up server list sheet.
 */
@Composable
fun HomeScreen(
    plan: String,
    connection: ConnectionState,
    server: HomeServer?,
    warnSoon: Boolean,
    killSwitch: Boolean,
    telemetry: VpnTelemetryState = VpnTelemetryState(),
    trafficTotals: () -> Pair<Long, Long>? = { null },
    onKillSwitch: (Boolean) -> Unit,
    onConnect: () -> Unit,
    onDisconnect: () -> Unit,
    onPickServer: () -> Unit,
    onOpenSettings: () -> Unit,
    onOpenPro: () -> Unit,
    statusBanner: String? = null,
    hapticFeedback: Boolean = true,
    isAutoSelectedServer: Boolean = false,
    tokenExpiresAtMs: Long? = null,
    allServers: List<HomeServer> = emptyList(),
    onQuickSelectServer: (String) -> Unit = {},
    homeViewMode: HomeViewMode = HomeViewMode.MAP,
    onHomeViewModeChange: (HomeViewMode) -> Unit = {},
    onConnectToServer: (String) -> Unit = { id ->
        onQuickSelectServer(id)
        onConnect()
    },
    onQuickConnectOptimal: () -> Unit = onConnect,
    serversState: ServersListState = ServersListState.Loading,
    filteredServers: List<ServerNode> = emptyList(),
    optimalServer: ServerNode? = null,
    searchQuery: String = "",
    activeFilter: ServerFilter = ServerFilter.ALL,
    isRefreshingServers: Boolean = false,
    onSearchQueryChange: (String) -> Unit = {},
    onFilterChange: (ServerFilter) -> Unit = {},
    onSelectAutoServerStayHome: () -> Unit = {},
    onRefreshServers: () -> Unit = {},
    quotaUsedBytes: Long = 0L,
    quotaLimitBytes: Long = FREE_MONTHLY_QUOTA_BYTES,
    quotaExceeded: Boolean = false,
    showProButton: Boolean = true,
) {
    val colors = ShurikoTheme.colors
    val view = LocalView.current
    val phase = connection.phase
    val active = phase == ConnectionPhase.ACTIVE
    val busy = connection.busy
    val failed = phase == ConnectionPhase.ERROR

    val hapticTracker = remember {
        VpnHapticStateTracker(initialPhase = phase)
    }

    LaunchedEffect(phase, hapticFeedback) {
        val event = hapticTracker.onPhaseChanged(phase)
        if (event != null && hapticFeedback) {
            AndroidVpnHapticEngine.performViewHaptic(view, event)
        }
    }

    var showDisconnectConfirm by remember { mutableStateOf(false) }
    var showServerBottomSheet by remember { mutableStateOf(false) }
    var focusedServerId by remember { mutableStateOf(server?.id) }
    var mapPopupVisible by remember { mutableStateOf(false) }

    LaunchedEffect(server?.id) {
        if (focusedServerId == null && server?.id != null) {
            focusedServerId = server.id
        }
    }

    LaunchedEffect(active) {
        if (!active) {
            showDisconnectConfirm = false
        }
    }

    val effectiveExpiresAtMs = connection.expiresAtMs ?: tokenExpiresAtMs
    var nowMs by remember(effectiveExpiresAtMs, active) {
        mutableLongStateOf(System.currentTimeMillis())
    }

    LaunchedEffect(effectiveExpiresAtMs, active) {
        nowMs = System.currentTimeMillis()
        if (effectiveExpiresAtMs != null && effectiveExpiresAtMs > nowMs) {
            while (isActive) {
                val current = System.currentTimeMillis()
                nowMs = current
                if (effectiveExpiresAtMs <= current) break
                delay(1000L)
            }
        }
    }

    val countdownSeconds = when {
        effectiveExpiresAtMs != null && effectiveExpiresAtMs > nowMs ->
            ((effectiveExpiresAtMs - nowMs) / 1000L).coerceAtLeast(0L)
        active -> telemetry.remainingSeconds.coerceAtLeast(0L)
        else -> 0L
    }
    val hasRemainingTime = countdownSeconds > 0L

    val troubleshootingText = localizedTroubleshootingGuide(connection)
    val localizedStatusMsg = localizedConnectionMessage(connection)
    val localizedHint = localizedFailureHint(connection)
    val showNetworkSettingsAction = failed &&
        connection.failureReason == ConnectionFailureReason.CONTROL_SERVER_UNREACHABLE

    val focusedServer = remember(allServers, focusedServerId, server) {
        allServers.firstOrNull { it.id == focusedServerId } ?: server ?: allServers.firstOrNull()
    }
    val optimalHomeServer = remember(optimalServer, allServers) {
        optimalServer?.let {
            HomeServer(
                id = it.id,
                region = it.region,
                country = it.country,
                load = it.load,
                pingMs = it.pingMs,
            )
        } ?: allServers.firstOrNull()
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.canvas),
    ) {
        if (homeViewMode == HomeViewMode.MAP) {
            MapHomeContent(
                plan = plan,
                phase = phase,
                active = active,
                busy = busy,
                failed = failed,
                server = server,
                allServers = allServers,
                focusedServer = focusedServer,
                optimalHomeServer = optimalHomeServer,
                mapPopupVisible = mapPopupVisible,
                hapticFeedback = hapticFeedback,
                warnSoon = warnSoon,
                statusBanner = statusBanner,
                troubleshootingText = troubleshootingText,
                localizedStatusMsg = localizedStatusMsg,
                showNetworkSettingsAction = showNetworkSettingsAction,
                countdownSeconds = countdownSeconds,
                hasRemainingTime = hasRemainingTime,
                downMbps = telemetry.downMbps,
                quotaUsedBytes = quotaUsedBytes,
                quotaLimitBytes = quotaLimitBytes,
                quotaExceeded = quotaExceeded,
                showProButton = showProButton,
                onOpenPro = onOpenPro,
                onOpenSettings = onOpenSettings,
                onOpenLocationsSheet = { showServerBottomSheet = true },
                onRequestDisconnectConfirm = { showDisconnectConfirm = true },
                onCancelConnect = onDisconnect,
                onFocusServer = { focusedServerId = it },
                onMapPopupVisibleChange = { mapPopupVisible = it },
                onConnectToServer = onConnectToServer,
                onQuickConnectOptimal = onQuickConnectOptimal,
            )
        } else {
            SimpleHomeContent(
                plan = plan,
                phase = phase,
                active = active,
                busy = busy,
                failed = failed,
                server = server,
                isAutoSelectedServer = isAutoSelectedServer,
                warnSoon = warnSoon,
                statusBanner = statusBanner,
                troubleshootingText = troubleshootingText,
                localizedStatusMsg = localizedStatusMsg,
                localizedHint = localizedHint,
                showNetworkSettingsAction = showNetworkSettingsAction,
                countdownSeconds = countdownSeconds,
                hasRemainingTime = hasRemainingTime,
                downMbps = telemetry.downMbps,
                upMbps = telemetry.upMbps,
                rxTotalBytes = telemetry.rxTotalBytes,
                txTotalBytes = telemetry.txTotalBytes,
                quotaUsedBytes = quotaUsedBytes,
                quotaLimitBytes = quotaLimitBytes,
                quotaExceeded = quotaExceeded,
                showProButton = showProButton,
                onOpenPro = onOpenPro,
                onOpenSettings = onOpenSettings,
                onConnect = onConnect,
                onRequestDisconnectConfirm = { showDisconnectConfirm = true },
                onCancelConnect = onDisconnect,
                onOpenServerSheet = { showServerBottomSheet = true },
            )
        }
    }

    // Bottom-to-top server list sheet (primary picker in Simple Mode + quick search in Map Mode)
    SimpleServerBottomSheet(
        visible = showServerBottomSheet,
        serversState = serversState,
        filteredServers = filteredServers,
        selectedServerId = server?.id,
        autoSelectServer = isAutoSelectedServer,
        optimalServer = optimalServer,
        searchQuery = searchQuery,
        activeFilter = activeFilter,
        isRefreshing = isRefreshingServers,
        onSearchQueryChange = onSearchQueryChange,
        onFilterChange = onFilterChange,
        onSelectAutoServer = {
            onSelectAutoServerStayHome()
            focusedServerId = optimalServer?.id
        },
        onSelectServer = { chosen ->
            onQuickSelectServer(chosen.id)
            focusedServerId = chosen.id
            if (homeViewMode == HomeViewMode.MAP) {
                mapPopupVisible = true
            }
        },
        onRefresh = onRefreshServers,
        onDismiss = { showServerBottomSheet = false },
    )

    // Disconnect Confirmation Modal with "Yes" and "No" buttons aligned on the left in opposite order
    ShurikoConfirmModal(
        visible = showDisconnectConfirm,
        title = stringResource(R.string.home_disconnect_modal_title),
        message = stringResource(R.string.home_disconnect_modal_message),
        confirmText = stringResource(R.string.common_yes),
        dismissText = stringResource(R.string.common_no),
        onConfirm = {
            showDisconnectConfirm = false
            onDisconnect()
        },
        onDismiss = { showDisconnectConfirm = false },
        confirmTestTag = "disconnect_confirm_yes_button",
        dismissTestTag = "disconnect_confirm_no_button",
        actionsOnLeftInOppositeOrder = true,
    )
}
