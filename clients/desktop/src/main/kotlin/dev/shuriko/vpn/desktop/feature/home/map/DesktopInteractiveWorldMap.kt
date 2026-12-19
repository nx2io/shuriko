package dev.shuriko.vpn.desktop.feature.home.map

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.MyLocation
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.onPointerEvent
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.desktop.app.model.DesktopServerNode
import dev.shuriko.vpn.desktop.core.i18n.LocalDesktopLocale
import dev.shuriko.vpn.desktop.core.i18n.desktopRegionLabel
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.ui.components.DesktopCircleIconButton
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens
import dev.shuriko.vpn.geo.GeoPoint
import dev.shuriko.vpn.geo.GeoServerDescriptor
import dev.shuriko.vpn.geo.ServerGeoCoordinates
import kotlinx.coroutines.delay
import kotlin.math.hypot
import kotlin.math.max

/**
 * Interactive offline vector world map rendered on Compose Canvas from Natural Earth GeoJSON.
 * Supports mouse drag panning, scroll-wheel & button zoom, hover tooltips, animated focus fly-to,
 * server dot selection, and country polygon tap fallback.
 */
@OptIn(ExperimentalComposeUiApi::class)
@Composable
fun DesktopInteractiveWorldMap(
    servers: List<DesktopServerNode>,
    selectedServerId: String?,
    focusedServerId: String?,
    connected: Boolean,
    connecting: Boolean,
    onServerClick: (DesktopServerNode) -> Unit,
    onMapEmptyClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    val activeLocale = LocalDesktopLocale.current
    val localRelayText = desktopString("home_local_relay")

    val countries = remember { DesktopWorldGeoJson.countries() }
    val coordsById: Map<String, GeoPoint> = remember(servers) {
        ServerGeoCoordinates.resolveAll(
            servers.map { GeoServerDescriptor(id = it.id, country = it.country, region = it.region) },
        )
    }

    // Camera state in normalized world space (centerX in [0..1], centerY in [0..1], zoom >= 1.15f)
    var centerX by remember { mutableFloatStateOf(0.52f) }
    var centerY by remember { mutableFloatStateOf(0.42f) }
    var targetZoom by remember { mutableFloatStateOf(1.65f) }
    val zoom by animateFloatAsState(
        targetValue = targetZoom,
        animationSpec = tween(durationMillis = 180, easing = FastOutSlowInEasing),
        label = "map_zoom",
    )
    var canvasSize by remember { mutableStateOf(IntSize.Zero) }
    var hoveredServerId by remember { mutableStateOf<String?>(null) }
    var hoverPos by remember { mutableStateOf<Offset?>(null) }

    val focusTargetId = focusedServerId ?: selectedServerId
    LaunchedEffect(focusTargetId, coordsById) {
        val pt = focusTargetId?.let { coordsById[it] } ?: return@LaunchedEffect
        val targetX = DesktopWorldGeoJson.projectLng(pt.lng)
        val targetY = DesktopWorldGeoJson.projectLat(pt.lat)
        targetZoom = max(targetZoom, 2.35f).coerceAtMost(5.5f)
        val startX = centerX
        val startY = centerY
        val steps = 16
        for (i in 1..steps) {
            val t = FastOutSlowInEasing.transform(i / steps.toFloat())
            centerX = startX + (targetX - startX) * t
            centerY = startY + (targetY - startY) * t
            delay(14L)
        }
    }

    val pulseTransition = rememberInfiniteTransition(label = "map_pulse")
    val pulseProgress by pulseTransition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 1900),
            repeatMode = RepeatMode.Restart,
        ),
        label = "pulse_ring",
    )

    fun findHitServer(pos: Offset): DesktopServerNode? {
        if (canvasSize.width <= 0 || canvasSize.height <= 0) return null
        var best: DesktopServerNode? = null
        var bestDist = 24f
        for (server in servers) {
            val pt = coordsById[server.id] ?: continue
            val screen = mapNormToScreen(
                nx = DesktopWorldGeoJson.projectLng(pt.lng),
                ny = DesktopWorldGeoJson.projectLat(pt.lat),
                size = canvasSize,
                centerX = centerX,
                centerY = centerY,
                zoom = zoom,
            )
            val d = hypot(pos.x - screen.x, pos.y - screen.y)
            if (d < bestDist) {
                bestDist = d
                best = server
            }
        }
        return best
    }

    val activeIso = remember(selectedServerId, focusedServerId, servers) {
        val targetId = focusedServerId ?: selectedServerId
        servers.firstOrNull { it.id == targetId }?.country?.uppercase()
    }
    val serverIsoSet = remember(servers) { servers.map { it.country.uppercase() }.toSet() }

    Box(
        modifier = modifier
            .background(colors.mapOcean)
            .onSizeChanged { canvasSize = it }
            .onPointerEvent(PointerEventType.Scroll) { event ->
                val deltaY = event.changes.firstOrNull()?.scrollDelta?.y ?: 0f
                if (deltaY != 0f) {
                    val factor = if (deltaY < 0f) 1.18f else 0.85f
                    targetZoom = (targetZoom * factor).coerceIn(1.1f, 8.0f)
                }
            }
            .onPointerEvent(PointerEventType.Move) { event ->
                val pos = event.changes.firstOrNull()?.position
                hoverPos = pos
                hoveredServerId = pos?.let { findHitServer(it)?.id }
            }
            .onPointerEvent(PointerEventType.Exit) {
                hoveredServerId = null
                hoverPos = null
            }
            .pointerInput(servers, coordsById, canvasSize) {
                detectDragGestures { change, dragAmount ->
                    change.consume()
                    val scale = mapWorldScale(canvasSize, zoom).coerceAtLeast(1f)
                    centerX = ((centerX - dragAmount.x / scale) % 1f + 1f) % 1f
                    centerY = (centerY - dragAmount.y / (scale * 0.62f)).coerceIn(0.14f, 0.86f)
                }
            }
            .pointerInput(servers, coordsById, canvasSize, countries) {
                detectTapGestures { tapOffset ->
                    val hitServer = findHitServer(tapOffset)
                    if (hitServer != null) {
                        onServerClick(hitServer)
                        return@detectTapGestures
                    }
                    val (nx, ny) = mapScreenToNorm(tapOffset, canvasSize, centerX, centerY, zoom)
                    val iso = DesktopWorldGeoJson.findCountryAt(nx, ny, countries)
                    if (iso != null) {
                        val countryNode = servers
                            .filter { it.country.equals(iso, ignoreCase = true) }
                            .minByOrNull { it.autoScore }
                        if (countryNode != null) {
                            onServerClick(countryNode)
                            return@detectTapGestures
                        }
                    }
                    onMapEmptyClick()
                }
            }
            .testTag("interactive_world_map"),
    ) {
        DesktopWorldMapCanvas(
            countries = countries,
            servers = servers,
            coordsById = coordsById,
            activeIso = activeIso,
            serverIsoSet = serverIsoSet,
            selectedServerId = selectedServerId,
            focusedServerId = focusedServerId,
            hoveredServerId = hoveredServerId,
            connected = connected,
            connecting = connecting,
            centerX = centerX,
            centerY = centerY,
            zoom = zoom,
            pulseProgress = pulseProgress,
            modifier = Modifier.matchParentSize(),
        )

        // Hover tooltip for desktop pointer UX
        val hoveredNode = hoveredServerId?.let { id -> servers.firstOrNull { it.id == id } }
        val hPos = hoverPos
        if (hoveredNode != null && hPos != null) {
            val countryName = hoveredNode.localizedCountryName(activeLocale, localRelayText)
            Box(
                modifier = Modifier
                    .align(Alignment.TopStart)
                    .padding(top = 112.dp, start = 16.dp)
                    .clip(MaterialTheme.shapes.small)
                    .background(colors.glassSurface)
                    .border(1.dp, colors.border, MaterialTheme.shapes.small)
                    .padding(horizontal = 10.dp, vertical = 6.dp),
            ) {
                val pingPart = hoveredNode.pingMs?.let { " · ${it} ms" }.orEmpty()
                Text(
                    text = "$countryName · ${desktopRegionLabel(hoveredNode.region, hoveredNode.displayName)}$pingPart",
                    style = MaterialTheme.typography.labelLarge,
                    color = colors.textPrimary,
                    maxLines = 1,
                )
            }
        }

        // Floating desktop zoom & recenter controls (center-end)
        Column(
            modifier = Modifier
                .align(Alignment.CenterEnd)
                .padding(end = 14.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            DesktopCircleIconButton(
                icon = Icons.Filled.Add,
                contentDescription = desktopString("map_cd_zoom_in"),
                onClick = { targetZoom = (targetZoom * 1.30f).coerceAtMost(8.0f) },
                size = 38.dp,
                iconSize = 18.dp,
                containerColor = colors.glassSurface,
                borderColor = colors.cardHighlight,
                shape = MaterialTheme.shapes.small,
                testTag = "map_zoom_in_button",
            )
            DesktopCircleIconButton(
                icon = Icons.Filled.Remove,
                contentDescription = desktopString("map_cd_zoom_out"),
                onClick = { targetZoom = (targetZoom / 1.30f).coerceAtLeast(1.1f) },
                size = 38.dp,
                iconSize = 18.dp,
                containerColor = colors.glassSurface,
                borderColor = colors.cardHighlight,
                shape = MaterialTheme.shapes.small,
                testTag = "map_zoom_out_button",
            )
            DesktopCircleIconButton(
                icon = Icons.Filled.MyLocation,
                contentDescription = desktopString("map_cd_recenter"),
                onClick = {
                    val pt = (focusedServerId ?: selectedServerId)?.let { coordsById[it] }
                    if (pt != null) {
                        centerX = DesktopWorldGeoJson.projectLng(pt.lng)
                        centerY = DesktopWorldGeoJson.projectLat(pt.lat)
                        targetZoom = 2.4f
                    } else {
                        centerX = 0.52f
                        centerY = 0.42f
                        targetZoom = 1.65f
                    }
                },
                size = 38.dp,
                iconSize = 18.dp,
                containerColor = colors.glassSurface,
                borderColor = colors.cardHighlight,
                shape = MaterialTheme.shapes.small,
                testTag = "map_recenter_button",
            )
        }
    }
}
