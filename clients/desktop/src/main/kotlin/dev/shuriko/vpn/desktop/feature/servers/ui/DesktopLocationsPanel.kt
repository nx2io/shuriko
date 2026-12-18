package dev.shuriko.vpn.desktop.feature.servers.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.desktop.app.model.DesktopServerFilter
import dev.shuriko.vpn.desktop.app.model.DesktopServerNode
import dev.shuriko.vpn.desktop.app.model.DesktopServersListState
import dev.shuriko.vpn.desktop.core.i18n.LocalDesktopLocale
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.i18n.desktopStringOrLiteral
import dev.shuriko.vpn.desktop.core.ui.components.DesktopCircleIconButton
import dev.shuriko.vpn.desktop.core.ui.components.DesktopTextField
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens

/**
 * Exit Locations Panel — shared between the slide-up Server Overlay Sheet (compact windows)
 * and the persistent side pane (expanded windows >= 840dp).
 */
@Composable
fun DesktopLocationsPanel(
    serversState: DesktopServersListState,
    servers: List<DesktopServerNode>,
    optimalServer: DesktopServerNode?,
    selectedServerId: String?,
    autoSelectServer: Boolean,
    searchQuery: String,
    filter: DesktopServerFilter,
    userPlan: String,
    onSearchChange: (String) -> Unit,
    onFilterChange: (DesktopServerFilter) -> Unit,
    onRefresh: () -> Unit,
    onSelectAuto: () -> Unit,
    onSelectServer: (DesktopServerNode) -> Unit,
    onClose: (() -> Unit)? = null,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    val dimens = ShurikoDesktopThemeTokens.dimens
    val activeLocale = LocalDesktopLocale.current
    val localRelayText = desktopString("home_local_relay")

    val isPaidUser = userPlan == "paid"

    val filteredServers = remember(servers, searchQuery, filter, activeLocale, isPaidUser) {
        val q = searchQuery.trim().lowercase()
        servers
            .filter { node ->
                val matchesFilter = when (filter) {
                    DesktopServerFilter.ALL -> true
                    DesktopServerFilter.FREE -> node.freeTier
                    DesktopServerFilter.LOW_LOAD -> node.load <= 65
                }
                val matchesQuery = q.isEmpty() ||
                    node.displayName.lowercase().contains(q) ||
                    node.id.lowercase().contains(q) ||
                    node.region.lowercase().contains(q) ||
                    node.country.lowercase().contains(q) ||
                    node.localizedCountryName(activeLocale, localRelayText).lowercase().contains(q)
                matchesFilter && matchesQuery
            }
            .sortedWith(
                compareBy<DesktopServerNode> { it.localizedCountryName(activeLocale, localRelayText) }
                    .thenBy { it.locationDetail },
            )
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(colors.canvas),
    ) {
        // Header row
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 18.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = desktopString("servers_title"),
                style = MaterialTheme.typography.headlineMedium,
                color = colors.textPrimary,
                modifier = Modifier.weight(1f),
            )
            DesktopCircleIconButton(
                icon = Icons.Filled.Refresh,
                contentDescription = desktopString("servers_cd_refresh"),
                onClick = onRefresh,
                size = 32.dp,
                iconSize = 16.dp,
                shape = MaterialTheme.shapes.small,
                testTag = "servers_refresh_button",
            )
            if (onClose != null) {
                Spacer(Modifier.width(8.dp))
                DesktopCircleIconButton(
                    icon = Icons.Filled.Close,
                    contentDescription = desktopString("servers_cd_close"),
                    onClick = onClose,
                    size = 32.dp,
                    iconSize = 16.dp,
                    shape = MaterialTheme.shapes.small,
                    testTag = "servers_close_button",
                )
            }
        }

        // Search input
        DesktopTextField(
            value = searchQuery,
            onValueChange = onSearchChange,
            placeholder = desktopString("servers_search_placeholder"),
            leadingIcon = {
                Icon(
                    imageVector = Icons.Filled.Search,
                    contentDescription = null,
                    tint = colors.textMuted,
                    modifier = Modifier.size(16.dp),
                )
            },
            trailingIcon = if (searchQuery.isNotEmpty()) {
                {
                    IconButton(
                        onClick = { onSearchChange("") },
                        modifier = Modifier.size(26.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Filled.Close,
                            contentDescription = desktopString("servers_cd_clear_search"),
                            tint = colors.textMuted,
                            modifier = Modifier.size(15.dp),
                        )
                    }
                }
            } else {
                null
            },
            containerColor = colors.surface,
            unfocusedBorderColor = colors.borderSubtle,
            inputTestTag = "servers_search_input",
            modifier = Modifier.padding(horizontal = 18.dp),
        )

        Spacer(Modifier.height(10.dp))

        // Filter chips
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 18.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            DesktopServerFilter.entries.forEach { option ->
                val active = filter == option
                Box(
                    modifier = Modifier
                        .clip(MaterialTheme.shapes.small)
                        .background(if (active) colors.crimsonContainer else colors.surface)
                        .border(
                            width = 1.dp,
                            color = if (active) colors.crimson else colors.borderSubtle,
                            shape = MaterialTheme.shapes.small,
                        )
                        .clickable(role = Role.Tab) { onFilterChange(option) }
                        .padding(horizontal = 12.dp, vertical = 5.dp)
                        .testTag("server_filter_${option.name.lowercase()}"),
                ) {
                    Text(
                        text = desktopString(option.labelKey),
                        style = MaterialTheme.typography.labelMedium,
                        color = if (active) colors.onCrimsonContainer else colors.textSecondary,
                    )
                }
            }
        }

        Spacer(Modifier.height(12.dp))

        // Content state
        when (serversState) {
            DesktopServersListState.Loading -> {
                Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        CircularProgressIndicator(color = colors.crimson, strokeWidth = 2.5.dp)
                        Spacer(Modifier.height(12.dp))
                        Text(
                            text = desktopString("map_loading_nodes"),
                            style = MaterialTheme.typography.bodyMedium,
                            color = colors.textMuted,
                        )
                    }
                }
            }
            is DesktopServersListState.Error -> {
                EmptyOrErrorServerState(
                    title = desktopString("servers_error_title"),
                    message = desktopStringOrLiteral(serversState.message),
                    actionLabel = desktopString("servers_error_action"),
                    onAction = onRefresh,
                    modifier = Modifier.weight(1f),
                )
            }
            DesktopServersListState.Empty -> {
                EmptyOrErrorServerState(
                    title = desktopString("servers_empty_title"),
                    message = desktopString("servers_empty_message"),
                    actionLabel = desktopString("servers_empty_action"),
                    onAction = onRefresh,
                    modifier = Modifier.weight(1f),
                )
            }
            is DesktopServersListState.Success -> {
                if (filteredServers.isEmpty()) {
                    EmptyOrErrorServerState(
                        title = desktopString("servers_no_match_title"),
                        message = desktopString("servers_no_match_message"),
                        actionLabel = desktopString("servers_no_match_action"),
                        onAction = {
                            onSearchChange("")
                            onFilterChange(DesktopServerFilter.ALL)
                        },
                        modifier = Modifier.weight(1f),
                    )
                } else {
                    val groupRadius = 18.dp
                    LazyColumn(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxWidth()
                            .testTag("servers_list"),
                        contentPadding = PaddingValues(horizontal = 18.dp, vertical = 6.dp),
                    ) {
                        if (searchQuery.isBlank()) {
                            item(key = "optimal_section") {
                                Column(Modifier.fillMaxWidth()) {
                                    Text(
                                        text = desktopString("section_optimal_server"),
                                        style = MaterialTheme.typography.labelMedium,
                                        color = colors.textMuted,
                                        modifier = Modifier.padding(start = 4.dp, bottom = 8.dp),
                                    )
                                    DesktopOptimalServerCard(
                                        optimalServer = optimalServer,
                                        selected = autoSelectServer,
                                        onClick = onSelectAuto,
                                    )
                                    Spacer(Modifier.height(16.dp))
                                }
                            }
                        }

                        item(key = "all_locations_header") {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 4.dp, vertical = 8.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = desktopString("section_all_locations"),
                                    style = MaterialTheme.typography.labelMedium,
                                    color = colors.textMuted,
                                )
                                Text(
                                    text = "${filteredServers.size}",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = colors.textMuted,
                                )
                            }
                        }

                        itemsIndexed(
                            items = filteredServers,
                            key = { _, s -> s.id },
                        ) { index, server ->
                            val isFirst = index == 0
                            val isLast = index == filteredServers.lastIndex
                            val shape = when {
                                isFirst && isLast -> RoundedCornerShape(groupRadius)
                                isFirst -> RoundedCornerShape(topStart = groupRadius, topEnd = groupRadius)
                                isLast -> RoundedCornerShape(bottomStart = groupRadius, bottomEnd = groupRadius)
                                else -> RectangleShape
                            }
                            val locked = !server.freeTier && !isPaidUser
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(shape)
                                    .background(colors.surface),
                            ) {
                                DesktopServerListRow(
                                    server = server,
                                    selected = !autoSelectServer && server.id == selectedServerId,
                                    locked = locked,
                                    onClick = { if (!locked) onSelectServer(server) },
                                )
                                if (!isLast) {
                                    Box(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(start = 68.dp, end = 16.dp)
                                            .height(dimens.dividerHeight)
                                            .background(colors.borderSubtle),
                                    )
                                }
                            }
                        }
                        item(key = "bottom_pad") { Spacer(Modifier.height(16.dp)) }
                    }
                }
            }
        }
    }
}
