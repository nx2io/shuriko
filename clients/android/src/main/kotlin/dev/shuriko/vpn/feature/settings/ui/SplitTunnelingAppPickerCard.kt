package dev.shuriko.vpn.feature.settings.ui

import android.graphics.Bitmap
import android.graphics.Canvas as AndroidCanvas
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Clear
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.outlined.Android
import androidx.compose.material.icons.outlined.CleaningServices
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import dev.shuriko.vpn.feature.settings.model.InstalledAppInfo
import dev.shuriko.vpn.feature.settings.model.SplitTunnelingMode
import dev.shuriko.vpn.feature.settings.model.filterSplitTunnelApps
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

@Composable
internal fun SplitTunnelAppsCard(
    mode: SplitTunnelingMode,
    selectedPackages: Set<String>,
    showSystemApps: Boolean,
    installedApps: List<InstalledAppInfo>,
    onToggleApp: (String) -> Unit,
    onToggleSystemApps: () -> Unit,
    onClearSelection: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    var appQuery by remember { mutableStateOf("") }
    val visibleApps = remember(installedApps, showSystemApps, selectedPackages, appQuery) {
        filterSplitTunnelApps(
            apps = installedApps,
            showSystemApps = showSystemApps,
            selectedPackages = selectedPackages,
            query = appQuery,
        )
    }
    val listState = rememberLazyListState()
    LaunchedEffect(appQuery) {
        if (appQuery.isNotBlank() && visibleApps.isNotEmpty()) {
            listState.scrollToItem(0)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.large)
            .background(colors.surface)
            .border(
                width = dimens.hairlineBorder,
                color = colors.cardHighlight,
                shape = MaterialTheme.shapes.large,
            )
            .testTag("split_tunnel_apps_card"),
    ) {
        val toggleSysAppsLabel = stringResource(R.string.split_cd_toggle_system)
        val clearAppsLabel = stringResource(R.string.split_cd_clear_apps)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(dimens.cardPadding),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = stringResource(mode.labelResId),
                style = MaterialTheme.typography.titleLarge,
                color = colors.textPrimary,
            )
            Spacer(Modifier.width(dimens.md))
            Box(
                modifier = Modifier
                    .clip(MaterialTheme.shapes.extraSmall)
                    .background(colors.surfaceHigh)
                    .padding(
                        horizontal = dimens.countBadgeHorizontalPadding,
                        vertical = dimens.countBadgeVerticalPadding,
                    ),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = selectedPackages.size.toString(),
                    style = MaterialTheme.typography.labelSmall,
                    color = colors.textSecondary,
                )
            }

            Spacer(Modifier.weight(1f))

            Box(
                modifier = Modifier
                    .minimumInteractiveComponentSize()
                    .size(dimens.headerIconSize)
                    .clip(MaterialTheme.shapes.small)
                    .background(if (showSystemApps) colors.selectedRowTint else colors.surfaceLow)
                    .border(
                        width = dimens.hairlineBorder,
                        color = if (showSystemApps) colors.crimson.copy(alpha = 0.4f) else colors.borderSubtle,
                        shape = MaterialTheme.shapes.small,
                    )
                    .clickable(
                        role = Role.Switch,
                        onClickLabel = toggleSysAppsLabel,
                        onClick = onToggleSystemApps,
                    )
                    .testTag("split_tunnel_system_apps_toggle"),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Outlined.Android,
                    contentDescription = toggleSysAppsLabel,
                    tint = if (showSystemApps) colors.crimsonBright else colors.textMuted,
                    modifier = Modifier.size(dimens.headerIconGlyph),
                )
            }

            Spacer(Modifier.width(dimens.xs))

            Box(
                modifier = Modifier
                    .minimumInteractiveComponentSize()
                    .size(dimens.headerIconSize)
                    .clip(MaterialTheme.shapes.small)
                    .background(colors.surfaceLow)
                    .border(
                        width = dimens.hairlineBorder,
                        color = colors.borderSubtle,
                        shape = MaterialTheme.shapes.small,
                    )
                    .clickable(
                        enabled = selectedPackages.isNotEmpty(),
                        role = Role.Button,
                        onClickLabel = clearAppsLabel,
                        onClick = onClearSelection,
                    )
                    .testTag("split_tunnel_clear_apps_button"),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Outlined.CleaningServices,
                    contentDescription = clearAppsLabel,
                    tint = if (selectedPackages.isNotEmpty()) colors.textPrimary else colors.textFaint,
                    modifier = Modifier.size(dimens.headerIconGlyph),
                )
            }
        }

        Spacer(Modifier.height(dimens.md))

        SplitTunnelAppSearchField(
            query = appQuery,
            onQueryChange = { appQuery = it },
            modifier = Modifier.padding(horizontal = dimens.cardPadding),
        )

        Spacer(Modifier.height(dimens.md))

        if (visibleApps.isEmpty()) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = dimens.cardPadding, vertical = dimens.xl),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = stringResource(
                        if (appQuery.isBlank()) R.string.split_empty_apps else R.string.split_search_empty,
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.textMuted,
                )
            }
        } else {
            LazyColumn(
                state = listState,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = dimens.splitAppListMaxHeight),
            ) {
                items(
                    items = visibleApps,
                    key = { it.packageName },
                ) { app ->
                    val checked = app.packageName in selectedPackages
                    SplitTunnelAppRow(
                        app = app,
                        checked = checked,
                        onToggle = { onToggleApp(app.packageName) },
                    )
                }
            }
        }
    }
}

@Composable
private fun SplitTunnelAppSearchField(
    query: String,
    onQueryChange: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val focusManager = LocalFocusManager.current
    val placeholder = stringResource(R.string.split_search_placeholder)
    val clearSearchLabel = stringResource(R.string.split_cd_clear_search)
    var searchFocused by remember { mutableStateOf(false) }

    BasicTextField(
        value = query,
        onValueChange = onQueryChange,
        singleLine = true,
        textStyle = MaterialTheme.typography.bodyMedium.copy(color = colors.textPrimary),
        cursorBrush = SolidColor(colors.crimson),
        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
        keyboardActions = KeyboardActions(onSearch = { focusManager.clearFocus() }),
        modifier = modifier
            .fillMaxWidth()
            .height(dimens.searchBarHeight)
            .clip(MaterialTheme.shapes.medium)
            .background(colors.surfaceLow)
            .border(
                width = if (searchFocused) dimens.activeBorder else dimens.hairlineBorder,
                color = if (searchFocused) colors.crimson else colors.borderSubtle,
                shape = MaterialTheme.shapes.medium,
            )
            .onFocusChanged { searchFocused = it.isFocused }
            .semantics { contentDescription = placeholder }
            .padding(
                horizontal = dimens.lg,
                vertical = dimens.searchBarVerticalPadding,
            )
            .testTag("split_tunnel_app_search"),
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
                    if (query.isEmpty()) {
                        Text(
                            text = placeholder,
                            style = MaterialTheme.typography.bodyMedium,
                            color = colors.textMuted,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    innerTextField()
                }
                if (query.isNotEmpty()) {
                    Spacer(Modifier.width(dimens.xs))
                    Box(
                        modifier = Modifier
                            .size(dimens.searchBarClearButtonSize)
                            .clip(MaterialTheme.shapes.extraSmall)
                            .clickable(
                                role = Role.Button,
                                onClickLabel = clearSearchLabel,
                                onClick = { onQueryChange("") },
                            )
                            .testTag("split_tunnel_app_search_clear"),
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
}

@Composable
private fun SplitTunnelAppRow(
    app: InstalledAppInfo,
    checked: Boolean,
    onToggle: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val context = LocalContext.current

    val iconBitmap by produceState<ImageBitmap?>(initialValue = null, key1 = app.packageName) {
        value = withContext(Dispatchers.IO) {
            runCatching {
                val drawable = context.packageManager.getApplicationIcon(app.packageName)
                drawableToImageBitmap(drawable)
            }.getOrNull()
        }
    }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = dimens.settingsRowMinHeight)
            .background(if (checked) colors.selectedRowTint else Color.Transparent)
            .clickable(
                role = Role.Checkbox,
                onClick = onToggle,
            )
            .padding(
                horizontal = dimens.cardPadding,
                vertical = dimens.sm,
            )
            .testTag("split_app_${app.packageName}"),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        val bitmap = iconBitmap
        if (bitmap != null) {
            Image(
                bitmap = bitmap,
                contentDescription = null,
                modifier = Modifier
                    .size(dimens.appIconSize)
                    .clip(MaterialTheme.shapes.small),
            )
        } else {
            Box(
                modifier = Modifier
                    .size(dimens.appIconSize)
                    .clip(MaterialTheme.shapes.small)
                    .background(colors.surfaceHigh),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Outlined.Android,
                    contentDescription = null,
                    tint = colors.textMuted,
                    modifier = Modifier.size(dimens.inlineIconLarge),
                )
            }
        }

        Spacer(Modifier.width(dimens.lg))

        Column(Modifier.weight(1f)) {
            Text(
                text = app.label,
                style = MaterialTheme.typography.titleMedium,
                color = colors.textPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                text = app.packageName,
                style = MaterialTheme.typography.bodySmall,
                color = colors.textMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }

        Spacer(Modifier.width(dimens.md))

        Box(
            modifier = Modifier
                .size(dimens.checkboxSize)
                .clip(MaterialTheme.shapes.extraSmall)
                .background(if (checked) colors.crimson else Color.Transparent)
                .border(
                    width = dimens.hairlineBorder,
                    color = if (checked) colors.crimson else colors.border,
                    shape = MaterialTheme.shapes.extraSmall,
                ),
            contentAlignment = Alignment.Center,
        ) {
            if (checked) {
                Icon(
                    imageVector = Icons.Filled.Check,
                    contentDescription = null,
                    tint = Color.White,
                    modifier = Modifier.size(dimens.inlineIconSmall),
                )
            }
        }
    }
}

private fun drawableToImageBitmap(drawable: Drawable): ImageBitmap {
    if (drawable is BitmapDrawable && drawable.bitmap != null) {
        return drawable.bitmap.asImageBitmap()
    }
    val width = drawable.intrinsicWidth.coerceAtLeast(1)
    val height = drawable.intrinsicHeight.coerceAtLeast(1)
    val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val canvas = AndroidCanvas(bitmap)
    drawable.setBounds(0, 0, canvas.width, canvas.height)
    drawable.draw(canvas)
    return bitmap.asImageBitmap()
}
