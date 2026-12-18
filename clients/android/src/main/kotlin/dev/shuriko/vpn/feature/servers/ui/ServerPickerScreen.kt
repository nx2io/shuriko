package dev.shuriko.vpn.feature.servers.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.Dns
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.ui.components.ScreenTopBar
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import dev.shuriko.vpn.feature.servers.model.ServerFilter
import dev.shuriko.vpn.feature.servers.model.ServerNode
import dev.shuriko.vpn.feature.servers.model.ServersListState

@Composable
fun ServerPickerScreen(
    serversState: ServersListState,
    filteredServers: List<ServerNode>,
    selectedServerId: String?,
    searchQuery: String,
    activeFilter: ServerFilter,
    isRefreshing: Boolean,
    onSearchQueryChange: (String) -> Unit,
    onFilterChange: (ServerFilter) -> Unit,
    onSelectServer: (ServerNode) -> Unit,
    onRefresh: () -> Unit,
    onBack: () -> Unit,
    autoSelectServer: Boolean = false,
    optimalServer: ServerNode? = null,
    onSelectAutoServer: () -> Unit = {},
    plan: String = "free",
    onOpenPro: () -> Unit = {},
) {
    BackHandler(onBack = onBack)

    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.canvas)
            .windowInsetsPadding(WindowInsets.safeDrawing),
        contentAlignment = Alignment.TopCenter,
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .widthIn(max = dimens.maxContentWidth),
        ) {
            ScreenTopBar(
                title = stringResource(R.string.servers_title),
                onBack = onBack,
                navigationIcon = Icons.Filled.KeyboardArrowDown,
                navigationContentDescription = stringResource(R.string.servers_cd_close),
                actions = {
                    val refreshLabel = stringResource(R.string.servers_cd_refresh)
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
                                enabled = !isRefreshing,
                                role = Role.Button,
                                onClickLabel = refreshLabel,
                                onClick = onRefresh,
                            )
                            .testTag("servers_refresh_button"),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (isRefreshing) {
                            CircularProgressIndicator(
                                color = colors.crimson,
                                strokeWidth = dimens.activeBorder,
                                modifier = Modifier.size(dimens.inlineIconMedium),
                            )
                        } else {
                            Icon(
                                imageVector = Icons.Filled.Refresh,
                                contentDescription = refreshLabel,
                                tint = colors.textPrimary,
                                modifier = Modifier.size(dimens.headerIconGlyph),
                            )
                        }
                    }
                },
            )

            ServerSearchAndFilterBar(
                searchQuery = searchQuery,
                activeFilter = activeFilter,
                onSearchQueryChange = onSearchQueryChange,
                onFilterChange = onFilterChange,
                searchTestTag = "server_search_input",
                chipTestTagPrefix = "filter_chip_",
                modifier = Modifier.padding(horizontal = dimens.screenHorizontal),
            )

            Spacer(Modifier.height(dimens.lg))

            Box(modifier = Modifier.weight(1f)) {
                when (serversState) {
                    is ServersListState.Loading -> {
                        ServersLoadingSkeleton(
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(horizontal = dimens.screenHorizontal),
                        )
                    }

                    is ServersListState.Error -> {
                        ServersStateFeedback(
                            icon = Icons.Outlined.CloudOff,
                            title = stringResource(R.string.servers_error_title),
                            message = serversState.message,
                            actionLabel = stringResource(R.string.servers_error_action),
                            onAction = onRefresh,
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(dimens.screenHorizontal),
                        )
                    }

                    is ServersListState.Empty -> {
                        ServersStateFeedback(
                            icon = Icons.Outlined.Dns,
                            title = stringResource(R.string.servers_empty_title),
                            message = stringResource(R.string.servers_empty_message),
                            actionLabel = stringResource(R.string.servers_empty_action),
                            onAction = onRefresh,
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(dimens.screenHorizontal),
                        )
                    }

                    is ServersListState.Success -> {
                        if (filteredServers.isEmpty()) {
                            ServersStateFeedback(
                                icon = Icons.Outlined.Dns,
                                title = stringResource(R.string.servers_no_match_title),
                                message = stringResource(R.string.servers_no_match_message),
                                actionLabel = stringResource(R.string.servers_no_match_action),
                                onAction = {
                                    onSearchQueryChange("")
                                    onFilterChange(ServerFilter.ALL)
                                },
                                modifier = Modifier
                                    .fillMaxSize()
                                    .padding(dimens.screenHorizontal),
                            )
                        } else {
                            GroupedServerList(
                                filteredServers = filteredServers,
                                selectedServerId = selectedServerId,
                                autoSelectServer = autoSelectServer,
                                optimalServer = optimalServer,
                                searchQuery = searchQuery,
                                groupRadius = 20.dp,
                                listTestTag = "servers_lazy_list",
                                optimalSectionKey = "optimal_server_section",
                                allHeaderKey = "all_locations_section_header",
                                contentPadding = PaddingValues(
                                    start = dimens.screenHorizontal,
                                    end = dimens.screenHorizontal,
                                    top = dimens.xxs,
                                    bottom = dimens.listBottomPadding,
                                ),
                                onSelectAutoServer = onSelectAutoServer,
                                onSelectServer = onSelectServer,
                                isPaid = plan == "paid",
                                showSectionHeaderTestTags = true,
                                allHeaderTopPadding = dimens.xxs,
                                modifier = Modifier.fillMaxSize(),
                            )
                        }
                    }
                }
            }
        }
    }
}
