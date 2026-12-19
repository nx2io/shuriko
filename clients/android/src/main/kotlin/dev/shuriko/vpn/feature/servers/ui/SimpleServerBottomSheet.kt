package dev.shuriko.vpn.feature.servers.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.ui.theme.LocalShurikoLocale
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import dev.shuriko.vpn.feature.servers.model.ServerFilter
import dev.shuriko.vpn.feature.servers.model.ServerNode
import dev.shuriko.vpn.feature.servers.model.ServersListState

/**
 * Bottom-to-top pull-up server list sheet for Simple Mode (and quick search from Map Mode).
 * Uses crisp non-rounded controls and restored ShurikoShapes corner geometry.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SimpleServerBottomSheet(
    visible: Boolean,
    serversState: ServersListState,
    filteredServers: List<ServerNode>,
    selectedServerId: String?,
    autoSelectServer: Boolean,
    optimalServer: ServerNode?,
    searchQuery: String,
    activeFilter: ServerFilter,
    isRefreshing: Boolean,
    isPaid: Boolean = false,
    onSearchQueryChange: (String) -> Unit,
    onFilterChange: (ServerFilter) -> Unit,
    onSelectAutoServer: () -> Unit,
    onSelectServer: (ServerNode) -> Unit,
    onRefresh: () -> Unit,
    onDismiss: () -> Unit,
) {
    if (!visible) return

    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val context = LocalContext.current
    val configuration = LocalConfiguration.current
    val layoutDirection = LocalLayoutDirection.current
    val shurikoLocale = LocalShurikoLocale.current
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = false)

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        shape = RoundedCornerShape(topStart = 18.dp, topEnd = 18.dp),
        containerColor = colors.canvas,
        contentColor = colors.textPrimary,
        scrimColor = Color.Black.copy(alpha = if (colors.isDark) 0.62f else 0.36f),
        modifier = Modifier.testTag("simple_server_bottom_sheet"),
    ) {
        CompositionLocalProvider(
            LocalContext provides context,
            LocalConfiguration provides configuration,
            LocalLayoutDirection provides layoutDirection,
            LocalShurikoLocale provides shurikoLocale,
        ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .fillMaxHeight(0.82f)
                .padding(horizontal = dimens.screenHorizontal),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = stringResource(R.string.servers_title),
                    style = MaterialTheme.typography.headlineSmall,
                    color = colors.textPrimary,
                    modifier = Modifier.weight(1f),
                )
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
                        .testTag("sheet_servers_refresh_button"),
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
            }

            Spacer(Modifier.height(dimens.md))

            ServerSearchAndFilterBar(
                searchQuery = searchQuery,
                activeFilter = activeFilter,
                onSearchQueryChange = onSearchQueryChange,
                onFilterChange = onFilterChange,
                searchTestTag = "sheet_server_search_input",
                chipTestTagPrefix = "sheet_filter_chip_",
            )

            Spacer(Modifier.height(dimens.lg))

            when (serversState) {
                is ServersListState.Loading -> {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .weight(1f),
                        contentAlignment = Alignment.Center,
                    ) {
                        CircularProgressIndicator(color = colors.crimson)
                    }
                }

                is ServersListState.Error -> {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .weight(1f),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = serversState.message,
                            style = MaterialTheme.typography.bodyMedium,
                            color = colors.textMuted,
                        )
                    }
                }

                is ServersListState.Empty -> {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .weight(1f),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = stringResource(R.string.servers_empty_message),
                            style = MaterialTheme.typography.bodyMedium,
                            color = colors.textMuted,
                        )
                    }
                }

                is ServersListState.Success -> {
                    GroupedServerList(
                        filteredServers = filteredServers,
                        selectedServerId = selectedServerId,
                        autoSelectServer = autoSelectServer,
                        optimalServer = optimalServer,
                        searchQuery = searchQuery,
                        groupRadius = 18.dp,
                        listTestTag = "sheet_servers_lazy_list",
                        optimalSectionKey = "sheet_optimal_server",
                        allHeaderKey = "sheet_all_header",
                        contentPadding = PaddingValues(bottom = dimens.listBottomPadding),
                        isPaid = isPaid,
                        onSelectAutoServer = {
                            onSelectAutoServer()
                            onDismiss()
                        },
                        onSelectServer = { node ->
                            onSelectServer(node)
                            onDismiss()
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .weight(1f),
                    )
                }
            }
        }
        }
    }
}
