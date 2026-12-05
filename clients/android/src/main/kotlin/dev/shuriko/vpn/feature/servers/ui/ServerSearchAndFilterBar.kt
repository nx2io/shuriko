package dev.shuriko.vpn.feature.servers.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Clear
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import dev.shuriko.vpn.feature.servers.model.ServerFilter

/**
 * Shared compact search bar + horizontal filter chip strip used by both
 * [ServerPickerScreen] and [SimpleServerBottomSheet].
 */
@Composable
internal fun ServerSearchAndFilterBar(
    searchQuery: String,
    activeFilter: ServerFilter,
    onSearchQueryChange: (String) -> Unit,
    onFilterChange: (ServerFilter) -> Unit,
    searchTestTag: String,
    chipTestTagPrefix: String,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    var searchFocused by remember { mutableStateOf(false) }

    Column(modifier = modifier.fillMaxWidth()) {
        BasicTextField(
            value = searchQuery,
            onValueChange = onSearchQueryChange,
            singleLine = true,
            textStyle = MaterialTheme.typography.bodyMedium.copy(
                color = colors.textPrimary,
            ),
            cursorBrush = SolidColor(colors.crimson),
            modifier = Modifier
                .fillMaxWidth()
                .height(dimens.searchBarHeight)
                .clip(MaterialTheme.shapes.medium)
                .background(colors.surface)
                .border(
                    width = if (searchFocused) dimens.activeBorder else dimens.hairlineBorder,
                    color = if (searchFocused) colors.crimson else colors.cardHighlight,
                    shape = MaterialTheme.shapes.medium,
                )
                .onFocusChanged { searchFocused = it.isFocused }
                .padding(
                    horizontal = dimens.lg,
                    vertical = dimens.searchBarVerticalPadding,
                )
                .testTag(searchTestTag),
            decorationBox = { innerTextField ->
                Row(
                    modifier = Modifier.fillMaxSize(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(
                        imageVector = Icons.Filled.Search,
                        contentDescription = null,
                        tint = if (searchFocused) colors.crimson else colors.textMuted,
                        modifier = Modifier.size(dimens.searchBarIconSize),
                    )
                    Spacer(Modifier.width(dimens.searchBarIconGap))
                    Box(
                        modifier = Modifier.weight(1f),
                        contentAlignment = Alignment.CenterStart,
                    ) {
                        if (searchQuery.isEmpty()) {
                            Text(
                                text = stringResource(R.string.servers_search_placeholder),
                                style = MaterialTheme.typography.bodyMedium,
                                color = colors.textMuted,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        innerTextField()
                    }
                    if (searchQuery.isNotEmpty()) {
                        val clearSearchLabel = stringResource(R.string.servers_cd_clear_search)
                        Spacer(Modifier.width(dimens.xs))
                        Box(
                            modifier = Modifier
                                .size(dimens.searchBarClearButtonSize)
                                .clip(MaterialTheme.shapes.extraSmall)
                                .clickable(
                                    role = Role.Button,
                                    onClickLabel = clearSearchLabel,
                                    onClick = { onSearchQueryChange("") },
                                ),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = Icons.Filled.Clear,
                                contentDescription = clearSearchLabel,
                                tint = colors.textMuted,
                                modifier = Modifier.size(dimens.searchBarClearIconSize),
                            )
                        }
                    }
                }
            },
        )

        Spacer(Modifier.height(dimens.md))

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(dimens.md),
        ) {
            ServerFilter.entries.forEach { filter ->
                val selected = activeFilter == filter
                Box(
                    modifier = Modifier
                        .defaultMinSize(minHeight = dimens.filterChipMinHeight)
                        .clip(MaterialTheme.shapes.small)
                        .background(if (selected) colors.crimson else colors.surface)
                        .border(
                            width = dimens.hairlineBorder,
                            color = if (selected) colors.crimson else colors.cardHighlight,
                            shape = MaterialTheme.shapes.small,
                        )
                        .clickable(
                            role = Role.RadioButton,
                            onClick = { onFilterChange(filter) },
                        )
                        .padding(
                            horizontal = dimens.filterChipHorizontalPadding,
                            vertical = dimens.filterChipVerticalPadding,
                        )
                        .testTag("${chipTestTagPrefix}${filter.name.lowercase()}"),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = stringResource(filter.labelResId),
                        style = MaterialTheme.typography.labelLarge,
                        color = if (selected) Color.White else colors.textSecondary,
                        maxLines = 1,
                        softWrap = false,
                    )
                }
            }
        }
    }
}
