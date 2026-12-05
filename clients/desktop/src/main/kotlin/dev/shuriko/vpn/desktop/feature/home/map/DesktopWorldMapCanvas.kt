package dev.shuriko.vpn.desktop.feature.home.map

import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Fill
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.IntSize
import dev.shuriko.vpn.desktop.app.model.DesktopServerNode
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens
import dev.shuriko.vpn.geo.GeoPoint
import kotlin.math.max

internal fun mapWorldScale(size: IntSize, zoom: Float): Float {
    if (size.width <= 0 || size.height <= 0) return 1f
    val base = max(size.width.toFloat(), size.height.toFloat() * 1.65f)
    return base * zoom
}

internal fun mapNormToScreen(
    nx: Float,
    ny: Float,
    size: IntSize,
    centerX: Float,
    centerY: Float,
    zoom: Float,
): Offset {
    val scale = mapWorldScale(size, zoom)
    var dx = nx - centerX
    if (dx > 0.5f) dx -= 1f
    if (dx < -0.5f) dx += 1f
    val sx = size.width * 0.5f + dx * scale
    val sy = size.height * 0.5f + (ny - centerY) * scale * 0.62f
    return Offset(sx, sy)
}

internal fun mapScreenToNorm(
    offset: Offset,
    size: IntSize,
    centerX: Float,
    centerY: Float,
    zoom: Float,
): Pair<Float, Float> {
    val scale = mapWorldScale(size, zoom).coerceAtLeast(1f)
    val nx = (centerX + (offset.x - size.width * 0.5f) / scale + 1f) % 1f
    val ny = (centerY + (offset.y - size.height * 0.5f) / (scale * 0.62f)).coerceIn(0f, 1f)
    return nx to ny
}

@Composable
internal fun DesktopWorldMapCanvas(
    countries: List<MapCountryGeometry>,
    servers: List<DesktopServerNode>,
    coordsById: Map<String, GeoPoint>,
    activeIso: String?,
    serverIsoSet: Set<String>,
    selectedServerId: String?,
    focusedServerId: String?,
    hoveredServerId: String?,
    connected: Boolean,
    connecting: Boolean,
    centerX: Float,
    centerY: Float,
    zoom: Float,
    pulseProgress: Float,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        if (w <= 0f || h <= 0f) return@Canvas
        val scale = max(w, h * 1.65f) * zoom
        val yScale = scale * 0.62f

        // Subtle graticule lines for cartographic depth
        val gridColor = colors.mapLandBorder.copy(alpha = if (colors.isDark) 0.16f else 0.25f)
        for (lat in listOf(-30.0, 0.0, 30.0, 60.0)) {
            val ny = DesktopWorldGeoJson.projectLat(lat)
            val sy = h * 0.5f + (ny - centerY) * yScale
            if (sy in 0f..h) {
                drawLine(gridColor, Offset(0f, sy), Offset(w, sy), strokeWidth = 0.75f)
            }
        }

        // Draw world countries (with horizontal wrap offsets -1, 0, +1)
        val path = Path()
        for (wrap in -1..1) {
            for (country in countries) {
                val isSelectedCountry = country.iso == activeIso
                val hasNode = country.iso in serverIsoSet
                val fillColor = when {
                    isSelectedCountry && connected -> colors.emerald.copy(alpha = if (colors.isDark) 0.28f else 0.22f)
                    isSelectedCountry -> colors.crimson.copy(alpha = if (colors.isDark) 0.30f else 0.22f)
                    hasNode -> colors.mapLand.copy(alpha = 1f)
                    else -> colors.mapLand.copy(alpha = if (colors.isDark) 0.88f else 0.94f)
                }
                val strokeColor = when {
                    isSelectedCountry && connected -> colors.emerald.copy(alpha = 0.75f)
                    isSelectedCountry -> colors.crimsonBright.copy(alpha = 0.72f)
                    else -> colors.mapLandBorder
                }
                val strokeW = if (isSelectedCountry) 1.35f else 0.85f

                for (ring in country.rings) {
                    val minSx = w * 0.5f + (ring.minX + wrap - centerX) * scale
                    val maxSx = w * 0.5f + (ring.maxX + wrap - centerX) * scale
                    if (maxSx < -40f || minSx > w + 40f) continue
                    val minSy = h * 0.5f + (ring.minY - centerY) * yScale
                    val maxSy = h * 0.5f + (ring.maxY - centerY) * yScale
                    if (maxSy < -40f || minSy > h + 40f) continue

                    path.reset()
                    for (i in ring.xs.indices) {
                        val sx = w * 0.5f + (ring.xs[i] + wrap - centerX) * scale
                        val sy = h * 0.5f + (ring.ys[i] - centerY) * yScale
                        if (i == 0) path.moveTo(sx, sy) else path.lineTo(sx, sy)
                    }
                    path.close()
                    drawPath(path = path, color = fillColor, style = Fill)
                    drawPath(path = path, color = strokeColor, style = Stroke(width = strokeW))
                }
            }
        }

        // Draw server dots
        for (server in servers) {
            val pt = coordsById[server.id] ?: continue
            val nx = DesktopWorldGeoJson.projectLng(pt.lng)
            val ny = DesktopWorldGeoJson.projectLat(pt.lat)
            val isSelected = server.id == selectedServerId
            val isFocused = server.id == focusedServerId
            val isHovered = server.id == hoveredServerId
            val isActive = isSelected && (connected || connecting)

            val dotColor = when {
                isSelected && connected -> colors.emerald
                isSelected && connecting -> colors.amber
                isFocused || isSelected -> colors.crimsonBright
                isHovered -> colors.crimson
                else -> colors.mapDotDefault
            }

            for (wrap in -1..1) {
                val sx = w * 0.5f + (nx + wrap - centerX) * scale
                val sy = h * 0.5f + (ny - centerY) * yScale
                if (sx < -32f || sx > w + 32f || sy < -32f || sy > h + 32f) continue
                val center = Offset(sx, sy)

                if (isActive || isFocused) {
                    val pulseRadius = 10f + pulseProgress * 22f
                    val pulseAlpha = (1f - pulseProgress) * 0.50f
                    drawCircle(
                        color = dotColor.copy(alpha = pulseAlpha),
                        radius = pulseRadius,
                        center = center,
                    )
                }

                val radius = when {
                    isSelected || isFocused -> 7.5f
                    isHovered -> 7.0f
                    else -> 5.2f
                }
                drawCircle(color = colors.mapDotStroke, radius = radius + 2.2f, center = center)
                drawCircle(color = dotColor, radius = radius, center = center)
            }
        }
    }
}
