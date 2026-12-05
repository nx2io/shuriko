package dev.shuriko.vpn.feature.home.ui

import android.content.Context
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * In-memory cache for the bundled offline Natural Earth world countries GeoJSON asset.
 * Preloaded during [dev.shuriko.vpn.VpnApplication.onCreate] so MapLibre renders the full
 * interactive globe on its very first frame with zero network latency.
 */
object WorldGeoJsonCache {
    private const val ASSET_NAME = "world_countries.geojson"

    @Volatile
    private var cachedGeoJson: String? = null

    private val preloadScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    fun preload(context: Context) {
        if (cachedGeoJson != null) return
        val appContext = context.applicationContext
        preloadScope.launch {
            getOrLoad(appContext)
        }
    }

    fun getOrLoad(context: Context): String {
        cachedGeoJson?.let { return it }
        return synchronized(this) {
            cachedGeoJson?.let { return it }
            val loaded = runCatching {
                context.applicationContext.assets.open(ASSET_NAME)
                    .bufferedReader(Charsets.UTF_8)
                    .use { it.readText() }
            }.getOrDefault("""{"type":"FeatureCollection","features":[]}""")
            cachedGeoJson = loaded
            loaded
        }
    }
}
