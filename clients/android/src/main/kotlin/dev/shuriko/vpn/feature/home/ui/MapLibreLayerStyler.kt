package dev.shuriko.vpn.feature.home.ui

import android.content.Context
import dev.shuriko.vpn.core.tunnel.ConnectionPhase
import dev.shuriko.vpn.feature.home.model.HomeServer
import dev.shuriko.vpn.geo.GeoPoint
import dev.shuriko.vpn.geo.ServerGeoCoordinates
import org.maplibre.android.maps.Style
import org.maplibre.android.style.expressions.Expression
import org.maplibre.android.style.layers.BackgroundLayer
import org.maplibre.android.style.layers.CircleLayer
import org.maplibre.android.style.layers.FillLayer
import org.maplibre.android.style.layers.LineLayer
import org.maplibre.android.style.layers.PropertyFactory.backgroundColor
import org.maplibre.android.style.layers.PropertyFactory.circleColor
import org.maplibre.android.style.layers.PropertyFactory.circleOpacity
import org.maplibre.android.style.layers.PropertyFactory.circleRadius
import org.maplibre.android.style.layers.PropertyFactory.circleStrokeColor
import org.maplibre.android.style.layers.PropertyFactory.circleStrokeWidth
import org.maplibre.android.style.layers.PropertyFactory.fillColor
import org.maplibre.android.style.layers.PropertyFactory.fillOpacity
import org.maplibre.android.style.layers.PropertyFactory.lineColor
import org.maplibre.android.style.layers.PropertyFactory.lineOpacity
import org.maplibre.android.style.layers.PropertyFactory.lineWidth
import org.maplibre.android.style.sources.GeoJsonSource
import org.maplibre.geojson.Feature
import org.maplibre.geojson.FeatureCollection
import org.maplibre.geojson.Point
import java.util.Locale

internal const val OCEAN_LAYER_ID = "shuriko-ocean-bg"
internal const val WORLD_SOURCE_ID = "shuriko-world-countries-source"
internal const val WORLD_FILL_LAYER_ID = "shuriko-world-land-fill"
internal const val WORLD_BORDER_LAYER_ID = "shuriko-world-country-borders"

internal const val SERVERS_SOURCE_ID = "shuriko-servers-source"
internal const val SERVERS_HALO_LAYER_ID = "shuriko-servers-halo-layer"
internal const val SERVERS_DOT_LAYER_ID = "shuriko-servers-dot-layer"
internal const val SERVERS_CORE_LAYER_ID = "shuriko-servers-core-layer"

internal const val PROP_COUNTRY_ISO = "iso"
internal const val PROP_SERVER_ID = "server_id"
internal const val PROP_NODE_STATE = "node_state"

internal const val STATE_CONNECTED = "connected"
internal const val STATE_FOCUSED = "focused"
internal const val STATE_SELECTED = "selected"
internal const val STATE_AVAILABLE = "available"

internal data class MapPaletteHex(
    val ocean: String,
    val land: String,
    val border: String,
    val defaultDot: String,
    val dotStroke: String,
    val emerald: String,
    val crimson: String,
    val crimsonFill: String,
)

internal object MapLibreLayerStyler {
    fun buildServerFeatureCollection(
        servers: List<HomeServer>,
        coords: Map<String, GeoPoint>,
        selectedServerId: String?,
        focusedServerId: String?,
        phase: ConnectionPhase,
    ): FeatureCollection {
        val activeConnectedId = if (phase == ConnectionPhase.ACTIVE) selectedServerId else null

        val features = servers.map { server ->
            val point = coords[server.id]
                ?: ServerGeoCoordinates.resolveSingle(server.country, server.region, server.id)
            val nodeState = when {
                server.id == activeConnectedId -> STATE_CONNECTED
                server.id == focusedServerId -> STATE_FOCUSED
                server.id == selectedServerId -> STATE_SELECTED
                else -> STATE_AVAILABLE
            }
            Feature.fromGeometry(Point.fromLngLat(point.lng, point.lat)).apply {
                addStringProperty(PROP_SERVER_ID, server.id)
                addStringProperty(PROP_NODE_STATE, nodeState)
            }
        }
        return FeatureCollection.fromFeatures(features)
    }

    private fun nodeColorExpression(palette: MapPaletteHex): Expression = Expression.match(
        Expression.get(PROP_NODE_STATE),
        Expression.literal(palette.defaultDot),
        Expression.stop(STATE_CONNECTED, palette.emerald),
        Expression.stop(STATE_FOCUSED, palette.crimson),
        Expression.stop(STATE_SELECTED, palette.crimson),
    )

    fun installWorldAndServerLayers(
        context: Context,
        style: Style,
        palette: MapPaletteHex,
        serverCollection: FeatureCollection,
    ) {
        // 1. Offline bundled world countries GeoJSON source & fill/border layers
        if (style.getSource(WORLD_SOURCE_ID) == null) {
            val worldJson = WorldGeoJsonCache.getOrLoad(context)
            style.addSource(GeoJsonSource(WORLD_SOURCE_ID, worldJson))
        }
        if (style.getLayer(WORLD_FILL_LAYER_ID) == null) {
            style.addLayer(
                FillLayer(WORLD_FILL_LAYER_ID, WORLD_SOURCE_ID).withProperties(
                    fillColor(palette.land),
                    fillOpacity(1.0f),
                ),
            )
        }
        if (style.getLayer(WORLD_BORDER_LAYER_ID) == null) {
            style.addLayer(
                LineLayer(WORLD_BORDER_LAYER_ID, WORLD_SOURCE_ID).withProperties(
                    lineColor(palette.border),
                    lineWidth(0.95f),
                    lineOpacity(0.92f),
                ),
            )
        }

        // 2. Server nodes GeoJSON source & halo/dot/core layers (always on top of landmass)
        val existingServersSource = style.getSourceAs<GeoJsonSource>(SERVERS_SOURCE_ID)
        if (existingServersSource != null) {
            existingServersSource.setGeoJson(serverCollection)
        } else {
            style.addSource(GeoJsonSource(SERVERS_SOURCE_ID, serverCollection))
        }

        if (style.getLayer(SERVERS_HALO_LAYER_ID) == null) {
            style.addLayer(
                CircleLayer(SERVERS_HALO_LAYER_ID, SERVERS_SOURCE_ID).withProperties(
                    circleRadius(
                        Expression.match(
                            Expression.get(PROP_NODE_STATE),
                            Expression.literal(13f),
                            Expression.stop(STATE_CONNECTED, 21f),
                            Expression.stop(STATE_FOCUSED, 19f),
                            Expression.stop(STATE_SELECTED, 16f),
                        ),
                    ),
                    circleColor(nodeColorExpression(palette)),
                    circleOpacity(
                        Expression.match(
                            Expression.get(PROP_NODE_STATE),
                            Expression.literal(0.16f),
                            Expression.stop(STATE_CONNECTED, 0.34f),
                            Expression.stop(STATE_FOCUSED, 0.30f),
                            Expression.stop(STATE_SELECTED, 0.24f),
                        ),
                    ),
                ),
            )
        }

        if (style.getLayer(SERVERS_DOT_LAYER_ID) == null) {
            style.addLayer(
                CircleLayer(SERVERS_DOT_LAYER_ID, SERVERS_SOURCE_ID).withProperties(
                    circleRadius(
                        Expression.match(
                            Expression.get(PROP_NODE_STATE),
                            Expression.literal(6.8f),
                            Expression.stop(STATE_CONNECTED, 9.8f),
                            Expression.stop(STATE_FOCUSED, 9.2f),
                            Expression.stop(STATE_SELECTED, 8.2f),
                        ),
                    ),
                    circleColor(nodeColorExpression(palette)),
                    circleStrokeWidth(2.2f),
                    circleStrokeColor(palette.dotStroke),
                ),
            )
        }

        if (style.getLayer(SERVERS_CORE_LAYER_ID) == null) {
            style.addLayer(
                CircleLayer(SERVERS_CORE_LAYER_ID, SERVERS_SOURCE_ID).withProperties(
                    circleRadius(
                        Expression.match(
                            Expression.get(PROP_NODE_STATE),
                            Expression.literal(0f),
                            Expression.stop(STATE_CONNECTED, 3.2f),
                            Expression.stop(STATE_FOCUSED, 2.8f),
                        ),
                    ),
                    circleColor("#FFFFFF"),
                ),
            )
        }
    }

    fun applyThemePaletteInPlace(style: Style, palette: MapPaletteHex) {
        style.getLayerAs<BackgroundLayer>(OCEAN_LAYER_ID)?.setProperties(
            backgroundColor(palette.ocean),
        )
        style.getLayerAs<FillLayer>(WORLD_FILL_LAYER_ID)?.setProperties(
            fillColor(palette.land),
        )
        style.getLayerAs<LineLayer>(WORLD_BORDER_LAYER_ID)?.setProperties(
            lineColor(palette.border),
            lineWidth(0.95f),
            lineOpacity(0.92f),
        )
        style.getLayerAs<CircleLayer>(SERVERS_HALO_LAYER_ID)?.setProperties(
            circleColor(nodeColorExpression(palette)),
        )
        style.getLayerAs<CircleLayer>(SERVERS_DOT_LAYER_ID)?.setProperties(
            circleColor(nodeColorExpression(palette)),
            circleStrokeColor(palette.dotStroke),
        )
    }

    /**
     * Paints the active country the way the desktop canvas does: translucent crimson while idle,
     * translucent emerald while the tunnel is up. Every other country stays on the land palette.
     * A blank ISO matches nothing, so the highlight clears.
     */
    fun applyCountryHighlight(
        style: Style,
        activeIso: String?,
        vpnConnected: Boolean,
        isDark: Boolean,
        palette: MapPaletteHex,
    ) {
        val iso = activeIso?.trim()?.uppercase(Locale.US).orEmpty().ifBlank { "__none__" }
        val fillAlpha = when {
            vpnConnected && isDark -> 0.28f
            vpnConnected -> 0.22f
            isDark -> 0.30f
            else -> 0.22f
        }
        val fillHex = if (vpnConnected) palette.emerald else palette.crimsonFill
        val strokeHex = if (vpnConnected) palette.emerald else palette.crimson
        val strokeAlpha = if (vpnConnected) 0.75f else 0.72f

        style.getLayerAs<FillLayer>(WORLD_FILL_LAYER_ID)?.setProperties(
            fillColor(
                Expression.match(
                    Expression.get(PROP_COUNTRY_ISO),
                    Expression.literal(palette.land),
                    Expression.stop(iso, rgba(fillHex, fillAlpha)),
                ),
            ),
            fillOpacity(1f),
        )
        style.getLayerAs<LineLayer>(WORLD_BORDER_LAYER_ID)?.setProperties(
            lineColor(
                Expression.match(
                    Expression.get(PROP_COUNTRY_ISO),
                    Expression.literal(palette.border),
                    Expression.stop(iso, rgba(strokeHex, strokeAlpha)),
                ),
            ),
            lineWidth(
                Expression.match(
                    Expression.get(PROP_COUNTRY_ISO),
                    Expression.literal(0.95f),
                    Expression.stop(iso, 1.35f),
                ),
            ),
            lineOpacity(1f),
        )
    }

    private fun rgba(hex: String, alpha: Float): String {
        val clean = hex.removePrefix("#")
        val r = clean.substring(0, 2).toInt(16)
        val g = clean.substring(2, 4).toInt(16)
        val b = clean.substring(4, 6).toInt(16)
        return "rgba($r, $g, $b, $alpha)"
    }

    fun buildOfflineStyleJson(oceanHex: String): String =
        """{"version":8,"name":"shuriko-offline-world","sources":{},"layers":[{"id":"$OCEAN_LAYER_ID","type":"background","paint":{"background-color":"$oceanHex"}}]}"""

    fun colorToHex(argb: Int): String = String.format("#%06X", 0xFFFFFF and argb)
}
