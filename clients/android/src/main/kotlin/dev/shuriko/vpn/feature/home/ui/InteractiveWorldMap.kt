package dev.shuriko.vpn.feature.home.ui

import android.content.ComponentCallbacks2
import android.content.res.Configuration
import android.graphics.RectF
import android.view.ViewGroup
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import dev.shuriko.vpn.core.tunnel.ConnectionPhase
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import dev.shuriko.vpn.feature.home.model.HomeServer
import dev.shuriko.vpn.geo.GeoPoint
import dev.shuriko.vpn.geo.GeoServerDescriptor
import dev.shuriko.vpn.geo.ServerGeoCoordinates
import org.maplibre.android.MapLibre
import org.maplibre.android.camera.CameraPosition
import org.maplibre.android.camera.CameraUpdateFactory
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.maps.MapLibreMap
import org.maplibre.android.maps.MapView
import org.maplibre.android.maps.Style
import org.maplibre.android.style.sources.GeoJsonSource

/**
 * Instant-loading, 100% offline interactive world map powered by MapLibre Native Android (OpenGL ES)
 * backed by the pre-bundled Natural Earth countries GeoJSON ([WorldGeoJsonCache]).
 *
 * - Zero remote style/tile network fetches: renders on the first frame like an already-downloaded map.
 * - Theme changes (Dark <-> Light) mutate layer paint properties in-place with zero style reloads,
 *   keeping every server node continuously visible with 0ms lag.
 * - Users can pan/zoom freely and tap either a server dot OR a country landmass to inspect & connect.
 */
@Composable
fun InteractiveWorldMap(
    servers: List<HomeServer>,
    selectedServerId: String?,
    focusedServerId: String?,
    phase: ConnectionPhase,
    onServerDotClick: (String) -> Unit,
    onMapBackgroundClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoTheme.colors
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val density = LocalDensity.current.density

    val serverCoords = remember(servers) {
        ServerGeoCoordinates.resolveAll(
            servers.map { GeoServerDescriptor(id = it.id, country = it.country, region = it.region) },
        )
    }
    val isDark = colors.isDark

    val palette = remember(isDark, colors.emerald, colors.crimsonBright) {
        MapPaletteHex(
            ocean = if (isDark) "#0E0D0C" else "#E8E2D8",
            land = if (isDark) "#1E1C1A" else "#FAF7F2",
            border = if (isDark) "#393532" else "#CBC3B6",
            defaultDot = if (isDark) "#EAE4DC" else "#232120",
            dotStroke = if (isDark) "#11100F" else "#FAF8F5",
            emerald = MapLibreLayerStyler.colorToHex(colors.emerald.toArgb()),
            crimson = MapLibreLayerStyler.colorToHex(colors.crimsonBright.toArgb()),
            crimsonFill = MapLibreLayerStyler.colorToHex(colors.crimson.toArgb()),
        )
    }

    val latestOnServerDotClick by rememberUpdatedState(onServerDotClick)
    val latestOnMapBackgroundClick by rememberUpdatedState(onMapBackgroundClick)
    val latestServers by rememberUpdatedState(servers)
    val latestServerCoords by rememberUpdatedState(serverCoords)
    val latestSelectedServerId by rememberUpdatedState(selectedServerId)
    val latestFocusedServerId by rememberUpdatedState(focusedServerId)
    val latestPhase by rememberUpdatedState(phase)
    val latestPalette by rememberUpdatedState(palette)
    val latestIsDark by rememberUpdatedState(isDark)

    fun pushCountryHighlight(style: Style) {
        val activeId = latestFocusedServerId ?: latestSelectedServerId
        val iso = latestServers.firstOrNull { it.id == activeId }?.country
        MapLibreLayerStyler.applyCountryHighlight(
            style = style,
            activeIso = iso,
            vpnConnected = latestPhase == ConnectionPhase.ACTIVE,
            isDark = latestIsDark,
            palette = latestPalette,
        )
    }

    val mapView = remember(context) {
        MapLibre.getInstance(context.applicationContext)
        MapView(context).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
            onCreate(null)
        }
    }

    var mapInstance by remember { mutableStateOf<MapLibreMap?>(null) }
    var styleReady by remember { mutableStateOf(false) }
    var styleLoadInitiated by remember { mutableStateOf(false) }
    var hasInitialCameraPositioned by remember { mutableStateOf(false) }

    DisposableEffect(lifecycleOwner, mapView) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_START -> mapView.onStart()
                Lifecycle.Event.ON_RESUME -> mapView.onResume()
                Lifecycle.Event.ON_PAUSE -> mapView.onPause()
                Lifecycle.Event.ON_STOP -> mapView.onStop()
                Lifecycle.Event.ON_DESTROY -> mapView.onDestroy()
                else -> Unit
            }
        }
        val memoryCallback = object : ComponentCallbacks2 {
            override fun onConfigurationChanged(newConfig: Configuration) = Unit

            @Deprecated("Deprecated in Java")
            override fun onLowMemory() {
                mapView.onLowMemory()
            }

            override fun onTrimMemory(level: Int) {
                if (level >= ComponentCallbacks2.TRIM_MEMORY_BACKGROUND) {
                    mapView.onLowMemory()
                }
            }
        }

        lifecycleOwner.lifecycle.addObserver(observer)
        context.registerComponentCallbacks(memoryCallback)
        if (lifecycleOwner.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) {
            mapView.onStart()
        }
        if (lifecycleOwner.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) {
            mapView.onResume()
        }

        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
            runCatching { context.unregisterComponentCallbacks(memoryCallback) }
            runCatching { mapView.onPause() }
            runCatching { mapView.onStop() }
            runCatching { mapView.onDestroy() }
        }
    }

    fun currentServerCollection() = MapLibreLayerStyler.buildServerFeatureCollection(
        servers = latestServers,
        coords = latestServerCoords,
        selectedServerId = latestSelectedServerId,
        focusedServerId = latestFocusedServerId,
        phase = latestPhase,
    )

    // Load the local inline JSON style ONCE per MapView — 0ms offline load, never torn down on theme toggle
    LaunchedEffect(mapInstance) {
        val map = mapInstance ?: return@LaunchedEffect
        if (styleLoadInitiated) return@LaunchedEffect
        styleLoadInitiated = true
        val inlineStyleJson = MapLibreLayerStyler.buildOfflineStyleJson(latestPalette.ocean)
        map.setStyle(Style.Builder().fromJson(inlineStyleJson)) { style ->
            MapLibreLayerStyler.installWorldAndServerLayers(
                context = context,
                style = style,
                palette = latestPalette,
                serverCollection = currentServerCollection(),
            )
            MapLibreLayerStyler.applyThemePaletteInPlace(style, latestPalette)
            pushCountryHighlight(style)
            styleReady = true
        }
    }

    // Instant in-place Dark/Light theme mutation without reloading style or losing server dots
    LaunchedEffect(mapInstance, styleReady, palette) {
        val map = mapInstance ?: return@LaunchedEffect
        if (!styleReady) return@LaunchedEffect
        map.style?.let { style ->
            MapLibreLayerStyler.installWorldAndServerLayers(
                context = context,
                style = style,
                palette = palette,
                serverCollection = currentServerCollection(),
            )
            MapLibreLayerStyler.applyThemePaletteInPlace(style, palette)
            pushCountryHighlight(style)
        }
    }

    // Keep server dot GeoJSON source reactive whenever server list, selection, focus, or VPN phase changes
    LaunchedEffect(mapInstance, styleReady, servers, selectedServerId, focusedServerId, phase) {
        val map = mapInstance ?: return@LaunchedEffect
        if (!styleReady) return@LaunchedEffect
        map.style?.let { style ->
            val existingSource = style.getSourceAs<GeoJsonSource>(SERVERS_SOURCE_ID)
            if (existingSource != null) {
                existingSource.setGeoJson(currentServerCollection())
            } else {
                MapLibreLayerStyler.installWorldAndServerLayers(
                    context = context,
                    style = style,
                    palette = latestPalette,
                    serverCollection = currentServerCollection(),
                )
            }
            pushCountryHighlight(style)
        }
    }

    // Smoothly fly the camera to the focused (or active/selected) server dot
    val cameraTargetId = focusedServerId ?: selectedServerId ?: servers.firstOrNull()?.id
    LaunchedEffect(mapInstance, styleReady, cameraTargetId) {
        val map = mapInstance ?: return@LaunchedEffect
        if (!styleReady) return@LaunchedEffect
        val targetServer = servers.firstOrNull { it.id == cameraTargetId }
        val targetPoint = if (targetServer != null) {
            serverCoords[targetServer.id]
                ?: ServerGeoCoordinates.resolveSingle(targetServer.country, targetServer.region, targetServer.id)
        } else {
            GeoPoint(lat = 28.0, lng = 15.0)
        }
        // Offset latitude slightly south so the focused dot sits comfortably above the bottom card
        val visualLat = (targetPoint.lat - 3.0).coerceIn(-68.0, 74.0)
        val currentZoom = map.cameraPosition.zoom
        val targetZoom = if (!hasInitialCameraPositioned) {
            2.2
        } else {
            currentZoom.coerceIn(2.4, 5.2)
        }
        val position = CameraPosition.Builder()
            .target(LatLng(visualLat, targetPoint.lng))
            .zoom(targetZoom)
            .build()
        if (!hasInitialCameraPositioned) {
            map.moveCamera(CameraUpdateFactory.newCameraPosition(position))
            hasInitialCameraPositioned = true
        } else {
            map.animateCamera(CameraUpdateFactory.newCameraPosition(position), 480)
        }
    }

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(colors.canvas)
            .testTag("interactive_world_map"),
    ) {
        AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = {
                mapView.getMapAsync { map ->
                    map.uiSettings.apply {
                        isScrollGesturesEnabled = true
                        isZoomGesturesEnabled = true
                        isDoubleTapGesturesEnabled = true
                        isQuickZoomGesturesEnabled = true
                        isRotateGesturesEnabled = false
                        isTiltGesturesEnabled = false
                        isCompassEnabled = false
                        isAttributionEnabled = false
                        isLogoEnabled = false
                    }
                    map.setMinZoomPreference(1.0)
                    map.setMaxZoomPreference(7.5)

                    map.addOnMapClickListener { latLng ->
                        val screenPt = map.projection.toScreenLocation(latLng)
                        val hitRadiusPx = 28f * density
                        val touchRect = RectF(
                            screenPt.x - hitRadiusPx,
                            screenPt.y - hitRadiusPx,
                            screenPt.x + hitRadiusPx,
                            screenPt.y + hitRadiusPx,
                        )

                        // 1. Direct server dot / halo hit test (highest priority)
                        val dotHits = map.queryRenderedFeatures(
                            touchRect,
                            SERVERS_DOT_LAYER_ID,
                            SERVERS_HALO_LAYER_ID,
                        )
                        val hitServerId = dotHits.firstOrNull()
                            ?.takeIf { it.hasProperty(PROP_SERVER_ID) }
                            ?.getStringProperty(PROP_SERVER_ID)
                        if (!hitServerId.isNullOrBlank()) {
                            latestOnServerDotClick(hitServerId)
                            return@addOnMapClickListener true
                        }

                        // 2. Fallback: country polygon tap matches best server in that country
                        val countryHits = map.queryRenderedFeatures(screenPt, WORLD_FILL_LAYER_ID)
                        val tappedIso = countryHits.firstOrNull()
                            ?.takeIf { it.hasProperty(PROP_COUNTRY_ISO) }
                            ?.getStringProperty(PROP_COUNTRY_ISO)
                        if (!tappedIso.isNullOrBlank()) {
                            val matchingServers = latestServers.filter {
                                it.country.equals(tappedIso, ignoreCase = true)
                            }
                            val bestMatch = matchingServers.firstOrNull { it.id == latestSelectedServerId }
                                ?: matchingServers.minByOrNull { it.pingMs ?: (1000 + it.load) }
                            if (bestMatch != null) {
                                latestOnServerDotClick(bestMatch.id)
                                return@addOnMapClickListener true
                            }
                        }

                        latestOnMapBackgroundClick()
                        false
                    }

                    mapInstance = map
                }
                mapView
            },
        )
    }
}
