package dev.shuriko.vpn.feature.servers.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import dev.shuriko.vpn.feature.servers.model.ServerNode

/**
 * Shared grouped server LazyColumn with an optional Optimal Server card header
 * followed by the hairline-divided "All Locations" server list.
 */
@Composable
internal fun GroupedServerList(
    filteredServers: List<ServerNode>,
    selectedServerId: String?,
    autoSelectServer: Boolean,
    optimalServer: ServerNode?,
    searchQuery: String,
    groupRadius: Dp,
    listTestTag: String,
    optimalSectionKey: String,
    allHeaderKey: String,
    contentPadding: PaddingValues,
    onSelectAutoServer: () -> Unit,
    onSelectServer: (ServerNode) -> Unit,
    modifier: Modifier = Modifier,
    isPaid: Boolean = true,
    showSectionHeaderTestTags: Boolean = false,
    allHeaderTopPadding: Dp = 0.dp,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens

    LazyColumn(
        modifier = modifier.testTag(listTestTag),
        contentPadding = contentPadding,
        verticalArrangement = Arrangement.spacedBy(0.dp),
    ) {
        if (searchQuery.isBlank()) {
            item(key = optimalSectionKey) {
                Column(modifier = Modifier.fillMaxWidth()) {
                    val optimalHeaderModifier = Modifier
                        .padding(start = dimens.xs, bottom = dimens.sm)
                        .then(
                            if (showSectionHeaderTestTags) {
                                Modifier.testTag("section_header_optimal_server")
                            } else {
                                Modifier
                            },
                        )
                    Text(
                        text = stringResource(R.string.section_optimal_server),
                        style = MaterialTheme.typography.labelMedium,
                        color = colors.textMuted,
                        modifier = optimalHeaderModifier,
                    )
                    OptimalServerCard(
                        optimalServer = optimalServer,
                        selected = autoSelectServer,
                        onClick = onSelectAutoServer,
                    )
                    Spacer(Modifier.height(dimens.lg))
                }
            }
        }
        item(key = allHeaderKey) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(
                        start = dimens.xs,
                        end = dimens.xs,
                        top = allHeaderTopPadding,
                        bottom = dimens.sm,
                    ),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = stringResource(R.string.section_all_locations),
                    style = MaterialTheme.typography.labelMedium,
                    color = colors.textMuted,
                    modifier = if (showSectionHeaderTestTags) {
                        Modifier.testTag("section_header_all_locations")
                    } else {
                        Modifier
                    },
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
            key = { _, server -> server.id },
        ) { index, server ->
            val isFirst = index == 0
            val isLast = index == filteredServers.lastIndex
            val itemShape = when {
                isFirst && isLast -> RoundedCornerShape(groupRadius)
                isFirst -> RoundedCornerShape(topStart = groupRadius, topEnd = groupRadius)
                isLast -> RoundedCornerShape(bottomStart = groupRadius, bottomEnd = groupRadius)
                else -> RectangleShape
            }
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(itemShape)
                    .background(colors.surface),
            ) {
                ServerListRow(
                    server = server,
                    selected = !autoSelectServer && server.id == selectedServerId,
                    locked = !server.freeTier && !isPaid,
                    onClick = { if (server.freeTier || isPaid) onSelectServer(server) },
                    grouped = true,
                )
                if (!isLast) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(
                                start = dimens.cardPadding + dimens.flagSizeLarge + dimens.lg,
                                end = dimens.cardPadding,
                            )
                            .height(dimens.dividerHeight)
                            .background(colors.borderSubtle),
                    )
                }
            }
        }
    }
}
